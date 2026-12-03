import { countDesignNodes, parseDesignText } from "../shared/schema";
import { isMultiScreenInput, parseMultiScreenText } from "../shared/multi-screen-schema";
import {
  UIToPluginSchema,
  NativeRenderGeometryFindingSchema,
  type PluginToUIMessage,
  type UIToPluginMessage,
} from "../shared/messages";
import { designProgramNativeRootRef, fingerprintDesignProgram } from "../shared/design-program";
import { pr1NativeSmokeFixtureDigest, pr1NativeSmokeProgramMatchesFixture, pr1NativeSmokeRequiresFontReadiness } from "../shared/pr1-native-smoke-fixtures";
import { FigmaToolStateDiagnosticSchema } from "../shared/figma-tools";
import type { DesignSpec } from "../shared/schema";
import type { MultiScreenSpec } from "../shared/multi-screen-schema";
import { renderDesign, renderMultiScreenDesign } from "./renderer";
import { collectFontRequirements, unavailableFontWarnings } from "./font-preflight";
import { createGenerationController } from "./generation-controller";
import { createFigmaToolExecutor } from "./figma-tool-executor";
import { renderDesignProgramLocal } from "./design-program-spike";
import { PROGRAM_FINGERPRINT_KEY, PROGRAM_TASK_KEY } from "./design-program-geometry";
import { handleChatTaskStorage } from "./chat-task-storage";
import { checkpointHash, decodeChatTaskStorageMessage, traceCheckpoint } from "../shared/chat-checkpoint-wire";
import { FW7_BUILD_ID, PR1_NATIVE_SMOKE_ENABLED } from "../shared/fw7-feature";
import { PERSIAN_FONT_FAMILIES } from "../shared/program-text";
import { handleChatHistoryStorage } from "./chat-history-storage";
import { handleModelPreferenceStorage } from "./model-preference-storage";
import { handleDesignEnginePreferenceStorage } from "./design-engine-preference-storage";
import { handleBrandKitStorage, PinnedBrandAssetResolutionError, resolvePinnedBrandVisualAssets } from "./brand-kit-storage";
import { handleDesignSkillStorage } from "./design-skill-storage";
import { FW2_ENABLED } from "../shared/design-context-feature";
import { createDesignContextController } from "./design-context-controller";
import { prepareContextReuse } from "./design-context-reuse";
import { FW5_VISUAL_QA_ENABLED } from "../shared/fw5-visual-qa-feature";
import { fw7Telemetry } from "./fw7-runtime";
import { fw7CorrelationHash, nativeRenderReceiptId } from "../shared/fw7-observability";

figma.showUI(__html__, { width: 440, height: 720, themeColors: true });
const COMPANION_RESTORE_TICKET_KEY = "companion-restore-ticket-v1";
let checkpointRuntimeCompatible = false;
type RenderAckHeartbeat = {
  taskId: string; taskGeneration?: string; screenId: string; pageId: string;
  rootNodeId?: string; parentNodeId?: string; receiptId?: string; startedAtMs: number; stop(): void;
};
const renderAckHeartbeats = new Map<string, RenderAckHeartbeat>();

function send(message: PluginToUIMessage, taskId?: string): void {
  figma.ui.postMessage(message);
  const typed = message as PluginToUIMessage & { requestId?: string; taskId?: string; nativeRootNodeId?: string; success?: boolean; revision?: { hash: string; bytes: number } };
  const id = taskId ?? typed.taskId;
  const runId = id ?? typed.requestId ?? "plugin-unscoped";
  if (["pr1-native-smoke-preflight-result", "design-program-render-result", "task-native-inspection-result", "task-native-visual-capture-result", "task-native-visual-repair-result", "chat-task-result"].includes(message.type)) {
    const preflight = message.type === "pr1-native-smoke-preflight-result";
    fw7Telemetry.record({ runId, ...(id ? { taskId: id } : {}), requestIdHash: fw7CorrelationHash(typed.requestId), rootNodeHash: fw7CorrelationHash(typed.nativeRootNodeId), boundary: "ui-plugin", kind: "bridge_response_sent", stage: preflight ? "smoke_preflight" : message.type === "chat-task-result" ? "checkpoint" : "native", operation: message.type, result: typed.success === false ? "failed" : "received", ...(message.type === "chat-task-result" ? { checkpointRevisionHash: typed.revision?.hash, checkpointBytes: typed.revision?.bytes, counter: "checkpointAcksSent" as const } : { counter: "pluginResponsesSent" as const }) });
    if (message.type === "chat-task-result")
      fw7Telemetry.record({ runId, ...(id ? { taskId: id } : {}), requestIdHash: fw7CorrelationHash(typed.requestId), checkpointRevisionHash: typed.revision?.hash, checkpointBytes: typed.revision?.bytes, boundary: "checkpoint-owner", kind: "checkpoint_ack", stage: "checkpoint", operation: "chat-task-result", result: typed.success === false ? "failed" : "succeeded" });
  }
}

function toolRequestId(raw: unknown): string | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const message = raw as Record<string, unknown>;
  const value = typeof message.requestId === "string" ? message.requestId : message.batchId;
  return typeof value === "string" && /^[A-Za-z0-9_-]{8,100}$/u.test(value) ? value : undefined;
}

function reportToolExecutorFailure(
  message: Extract<UIToPluginMessage, { type: "tool-execute" | "tool-delete-consent" }>,
  error: unknown,
): void {
  const details = (
    error instanceof Error ? error.message : "The plugin executor failed unexpectedly."
  ).slice(0, 400);
  const diagnostic =
    error && typeof error === "object" && "diagnostic" in error
      ? FigmaToolStateDiagnosticSchema.safeParse(error.diagnostic)
      : undefined;
  const toolStateDiagnostic = diagnostic?.success ? diagnostic.data : undefined;
  if (message.type === "tool-delete-consent") {
    send({
      type: "tool-delete-consent-result",
      protocolVersion: 1,
      requestId: message.requestId,
      success: false,
      message: details.slice(0, 300),
      ...(toolStateDiagnostic ? { toolStateDiagnostic } : {}),
    });
    return;
  }
  send({
    type: "tool-result",
    protocolVersion: 1,
    batchId: message.batchId,
    success: false,
    cancelled: false,
    committedOperationIds: [],
    partialOperationIds:
      message.operations[0] &&
      [
        "create_frame",
        "create_text",
        "create_rectangle",
        "set_auto_layout",
        "set_properties",
        "append_child",
        "reparent_node",
        "delete_node",
      ].includes(message.operations[0].action.tool)
        ? [message.operations[0].operationId]
        : [],
    results: message.operations.map((operation, index) => ({
      operationId: operation.operationId,
      success: false,
      replayed: false,
      acknowledgementStatus:
        index === 0 &&
        [
          "create_frame",
          "create_text",
          "create_rectangle",
          "set_auto_layout",
          "set_properties",
          "append_child",
          "reparent_node",
          "delete_node",
        ].includes(operation.action.tool)
          ? "ambiguous"
          : "not_attempted",
      error: index === 0 ? details : "Not attempted after the plugin executor stopped.",
      ...(index === 0 && toolStateDiagnostic ? { data: { toolStateDiagnostic } } : {}),
    })),
  });
}

const generationController = createGenerationController(figma, send);
const figmaToolExecutor = createFigmaToolExecutor(figma, send);
function activeDocumentId() {
  const fileId = figma.fileKey ?? figma.root.getPluginData("fad.document-id");
  return fileId ? `${fileId}-${figma.currentPage.id.replaceAll(":", "_")}` : undefined;
}

function isProtectedSmokeDocumentTitle(value: string): boolean {
  const normalized = value.replace(/[–—]/gu, "-").replace(/\s+/gu, " ").trim().toLowerCase();
  return normalized === "test shop - phase 1 storefront";
}
const designContext = createDesignContextController(figma, FW2_ENABLED, activeDocumentId);

async function fontWarnings(input: DesignSpec | MultiScreenSpec): Promise<string[]> {
  try {
    const fonts = await figma.listAvailableFontsAsync();
    return unavailableFontWarnings(
      collectFontRequirements(input),
      fonts.map(({ fontName }) => fontName),
    );
  } catch {
    return [
      "Figma could not list available fonts during validation; generation will still report actual font fallbacks.",
    ];
  }
}

figma.ui.onmessage = async (rawMessage: unknown) => {
  if (rawMessage && typeof rawMessage === "object" && "type" in rawMessage &&
      rawMessage.type === "plugin-runtime-handshake") {
    const handshake = UIToPluginSchema.safeParse(rawMessage);
    if (!handshake.success) {
      checkpointRuntimeCompatible = false;
      send({ type: "protocol-error", requestId: toolRequestId(rawMessage), pluginBuildId: FW7_BUILD_ID, message: "The plugin runtime handshake was invalid. Reload the development plugin." });
      return;
    }
    if (handshake.data.type !== "plugin-runtime-handshake") return;
    const compatible = handshake.data.protocolVersion === 1 && handshake.data.buildId === FW7_BUILD_ID;
    checkpointRuntimeCompatible = compatible;
    send({
      type: "plugin-runtime-handshake-result",
      requestId: handshake.data.requestId,
      protocolVersion: 1,
      uiBuildId: handshake.data.buildId,
      pluginBuildId: FW7_BUILD_ID,
      compatible,
    });
    return;
  }
  if (rawMessage && typeof rawMessage === "object" && "type" in rawMessage &&
      rawMessage.type === "pr1-native-smoke-preflight") {
    const requestId = toolRequestId(rawMessage);
    const runId = requestId ?? `pr1-preflight-${Date.now()}`;
    const raw = rawMessage as Record<string, unknown>;
    const phase = raw.phase === "protocol_probe" || raw.phase === "eligibility" || raw.phase === "font_readiness"
      ? raw.phase : "request";
    const stage = `smoke_preflight_${phase}`;
    const requestStartedAt = Date.now();
    const recordPreflight = (input: Omit<Parameters<typeof fw7Telemetry.record>[0], "runId" | "requestIdHash">) => fw7Telemetry.record({
      ...input, runId, ...(requestId ? { requestIdHash: fw7CorrelationHash(requestId) } : {}),
    });
    recordPreflight({ boundary: "ui-plugin", kind: "bridge_request_received", stage,
      operation: "pr1-native-smoke-preflight", result: "received", counter: "pluginRequestsReceived" });
    const parsed = UIToPluginSchema.safeParse(rawMessage);
    if (!parsed.success || parsed.data.type !== "pr1-native-smoke-preflight") {
      recordPreflight({ boundary: "ui-plugin", kind: "bridge_request_received", stage,
        operation: "pr1-native-smoke-preflight", result: "failed", reasonCode: "invalid_request" });
      try {
        figma.ui.postMessage({ type: "protocol-error", requestId, pluginBuildId: FW7_BUILD_ID,
          message: "The native smoke preflight request was invalid." });
        recordPreflight({ boundary: "ui-plugin", kind: "bridge_response_sent", stage,
          operation: "protocol-error", result: "failed", reasonCode: "invalid_request", counter: "pluginResponsesSent" });
      } catch {
        recordPreflight({ boundary: "ui-plugin", kind: "bridge_response_sent", stage,
          operation: "protocol-error", result: "failed", reasonCode: "error_response_dispatch_failed" });
      }
      return;
    }
    const request = parsed.data;
    const responseStage = `smoke_preflight_${request.phase}`;
    const compatible = request.uiBuildId === FW7_BUILD_ID;
    const sendPreflightResponse = (response: PluginToUIMessage, failedReason?: string) => {
      try {
        figma.ui.postMessage(response);
        recordPreflight({ boundary: "ui-plugin", kind: "bridge_response_sent", stage: responseStage,
          operation: response.type, result: failedReason ? "failed" : "received", reasonCode: failedReason,
          durationMs: Math.max(0, Date.now() - requestStartedAt), counter: "pluginResponsesSent" });
      } catch {
        recordPreflight({ boundary: "ui-plugin", kind: "bridge_response_sent", stage: responseStage,
          operation: response.type, result: "failed", reasonCode: "response_dispatch_failed",
          durationMs: Math.max(0, Date.now() - requestStartedAt) });
      }
    };
    try {
      const responseBase = {
        type: "pr1-native-smoke-preflight-result" as const,
        phase: request.phase,
        requestId: request.requestId,
        uiBuildId: request.uiBuildId,
        pluginBuildId: FW7_BUILD_ID,
        compatible,
        smokeEnabled: PR1_NATIVE_SMOKE_ENABLED,
      };
      if (request.phase === "protocol_probe") {
        const failedReason = !PR1_NATIVE_SMOKE_ENABLED ? "smoke_build_disabled" : !compatible ? "build_identity_mismatch" : undefined;
        sendPreflightResponse(responseBase, failedReason);
        return;
      }
      const documentTitle = String(figma.root.name ?? "").slice(0, 160);
      const documentId = activeDocumentId() ?? "unidentified-document";
      const page = figma.currentPage;
      const pageId = page.id;
      const pageName = String(page.name ?? "").slice(0, 160);
      const protectedDocument = isProtectedSmokeDocumentTitle(documentTitle);
      const pageIsEmpty = page.children.length === 0;
      if (request.phase === "eligibility") {
        const reasonCode = !PR1_NATIVE_SMOKE_ENABLED ? "smoke_disabled"
          : !compatible ? "build_mismatch"
            : documentId === "unidentified-document" ? "document_unidentified"
              : documentId !== request.expectedDocumentId ? "document_scope_mismatch"
                : protectedDocument ? "protected_document"
                  : !pageIsEmpty ? "page_not_blank" : undefined;
        sendPreflightResponse({ ...responseBase, phase: "eligibility", expectedDocumentId: request.expectedDocumentId!,
          documentId, documentTitle, pageId, pageName, protectedDocument, pageIsEmpty, eligible: !reasonCode,
          ...(reasonCode ? { reasonCode } : {}) }, reasonCode);
        return;
      }

      const expectedDocumentId = request.expectedDocumentId!;
      const expectedPageId = request.expectedPageId!;
      const reasonCode = !PR1_NATIVE_SMOKE_ENABLED ? "smoke_disabled"
        : !compatible ? "build_mismatch"
          : documentId !== expectedDocumentId || pageId !== expectedPageId ? "target_changed"
            : protectedDocument ? "protected_document"
              : !pageIsEmpty ? "page_not_blank" : undefined;
      if (reasonCode) {
        sendPreflightResponse({ ...responseBase, phase: "font_readiness", expectedDocumentId, expectedPageId,
          documentId, pageId, fixture: request.fixture!, fontStatus: "unknown", reasonCode }, reasonCode);
        return;
      }
      if (!pr1NativeSmokeRequiresFontReadiness(request.fixture!)) {
        sendPreflightResponse({ ...responseBase, phase: "font_readiness", expectedDocumentId, expectedPageId,
          documentId, pageId, fixture: request.fixture!, fontStatus: "available" });
        return;
      }

      const fontCheckStartedAt = Date.now();
      recordPreflight({ boundary: "figma-api", kind: "native_api_call", stage: "smoke_preflight_font_readiness",
        operation: "list_available_fonts_async", result: "started" });
      let fontStatus: "available" | "unavailable" | "unknown" = "unknown";
      let reason: "font_list_failed" | "persian_font_unavailable" | undefined;
      let persianFontFamily: string | undefined;
      try {
        const available = await figma.listAvailableFontsAsync();
        const families = new Set(available.map(({ fontName }) => fontName.family.toLowerCase()));
        persianFontFamily = PERSIAN_FONT_FAMILIES.find((family) => families.has(family.toLowerCase()));
        fontStatus = persianFontFamily ? "available" : "unavailable";
        reason = persianFontFamily ? undefined : "persian_font_unavailable";
        recordPreflight({ boundary: "figma-api", kind: "native_api_call", stage: "smoke_preflight_font_readiness",
          operation: "list_available_fonts_async", result: "succeeded", durationMs: Math.max(0, Date.now() - fontCheckStartedAt),
          observedCount: available.length, ...(reason ? { reasonCode: reason } : {}) });
      } catch {
        reason = "font_list_failed";
        recordPreflight({ boundary: "figma-api", kind: "native_api_call", stage: "smoke_preflight_font_readiness",
          operation: "list_available_fonts_async", result: "failed", durationMs: Math.max(0, Date.now() - fontCheckStartedAt),
          reasonCode: reason });
      }
      sendPreflightResponse({ ...responseBase, phase: "font_readiness", expectedDocumentId, expectedPageId,
        documentId, pageId, fixture: request.fixture!, fontStatus, ...(reason ? { reasonCode: reason } : {}),
        ...(persianFontFamily ? { persianFontFamily } : {}) }, reason);
    } catch {
      recordPreflight({ boundary: "ui-plugin", kind: "bridge_request_received", stage: responseStage,
        operation: "pr1-native-smoke-preflight", result: "failed", reasonCode: "preflight_handler_failed" });
      try {
        figma.ui.postMessage({ type: "protocol-error", requestId: request.requestId, pluginBuildId: FW7_BUILD_ID,
          message: `Figma could not complete the native smoke ${request.phase} check.` });
        recordPreflight({ boundary: "ui-plugin", kind: "bridge_response_sent", stage: responseStage,
          operation: "protocol-error", result: "failed", reasonCode: "preflight_handler_failed", counter: "pluginResponsesSent" });
      } catch {
        recordPreflight({ boundary: "ui-plugin", kind: "bridge_response_sent", stage: responseStage,
          operation: "protocol-error", result: "failed", reasonCode: "error_response_dispatch_failed" });
      }
    }
    return;
  }
  if (rawMessage && typeof rawMessage === "object" && "type" in rawMessage &&
      (rawMessage.type === "chat-task-save" || rawMessage.type === "chat-task-load")) {
    const request = rawMessage as { requestId?: unknown; documentId?: unknown };
    const requestId = typeof request.requestId === "string" && request.requestId.length <= 100
      ? request.requestId : "";
    const documentId = typeof request.documentId === "string" && request.documentId.length <= 300
      ? request.documentId : "";
    const postResult = (result: Extract<PluginToUIMessage, { type: "chat-task-result" }>, taskId?: string) => {
      try {
        send(result, taskId);
        traceCheckpoint("controller", "ack_posted", requestId, {
          success: result.success, code: result.errorCode, ...result.revision,
        });
      } catch {
        traceCheckpoint("controller", "ack_post_failed", requestId);
      }
    };
    const rejectCheckpoint = (errorCode: string, error: string) => postResult({
      type: "chat-task-result", requestId, documentId, success: false,
      errorCategory: "checkpoint_storage", errorCode, error,
    });
    if (!checkpointRuntimeCompatible) {
      rejectCheckpoint("checkpoint_build_mismatch", "The UI and Figma plugin builds have not completed a compatible checkpoint handshake. Reload the development plugin and reopen it.");
      return;
    }
    const wire = rawMessage.type === "chat-task-load" ? "load" : "taskJson" in rawMessage ? "json" : "object";
    traceCheckpoint("controller", "received", requestId, { operation: rawMessage.type, wire, buildId: FW7_BUILD_ID });
    try {
      const checkpoint = decodeChatTaskStorageMessage(rawMessage);
      if (!checkpoint.success) {
        traceCheckpoint("controller", "rejected", requestId, {
          operation: rawMessage.type, wire, buildId: FW7_BUILD_ID,
          code: checkpoint.code, phase: checkpoint.phase, bytes: checkpoint.bytes, issues: checkpoint.issues,
        });
        rejectCheckpoint(checkpoint.code, checkpoint.code === "checkpoint_size_limit"
          ? "Task checkpoint exceeds its 512 KiB safety budget. Existing canvas changes are retained."
          : checkpoint.code === "checkpoint_revision_mismatch"
            ? "The checkpoint changed during transport. The last saved checkpoint was retained."
            : `Figma rejected the ${rawMessage.type} during ${checkpoint.phase} validation. The last saved checkpoint was retained. Reference ${checkpointHash(requestId)}.${checkpoint.issues ? ` Checks: ${checkpoint.issues}.` : ""}`.slice(0, 500));
        return;
      }
      const taskId = checkpoint.data.type === "chat-task-save" ? checkpoint.data.task?.id : undefined;
      if (taskId)
        traceCheckpoint("controller", "validated", requestId, { taskHash: checkpointHash(taskId), wire });
      fw7Telemetry.record({ runId: taskId ?? checkpoint.data.requestId, ...(taskId ? { taskId } : {}), requestIdHash: fw7CorrelationHash(checkpoint.data.requestId), boundary: "ui-plugin", kind: "bridge_request_received", stage: "checkpoint", operation: checkpoint.data.type, result: "received", counter: "pluginRequestsReceived" });
      postResult(await handleChatTaskStorage(figma, checkpoint.data, { prevalidated: true }), taskId);
    } catch {
      rejectCheckpoint("checkpoint_controller_failed", "Figma could not process the checkpoint request.");
    }
    return;
  }
  const message = UIToPluginSchema.safeParse(rawMessage);
  if (!message.success) {
    send({
      type: "protocol-error",
      ...(toolRequestId(rawMessage) ? { requestId: toolRequestId(rawMessage) } : {}),
      pluginBuildId: FW7_BUILD_ID,
      message: "The plugin received an invalid request. Reload the plugin and try again.",
    });
    return;
  }
  // Handshake handling above replies before schema-based operation dispatch.
  if (message.data.type === "plugin-runtime-handshake") return;
  if (message.data.type === "pr1-native-smoke-preflight") return;
  if (message.data.type === "design-program-render-ack-confirm") {
    const confirmation = message.data;
    const pending = renderAckHeartbeats.get(confirmation.requestId);
    const identityMatches = Boolean(pending && pending.taskId === confirmation.taskId &&
      pending.screenId === confirmation.screenId && (!pending.taskGeneration || pending.taskGeneration === confirmation.taskGeneration) &&
      confirmation.pluginBuildId === FW7_BUILD_ID &&
      (!pending.receiptId || !confirmation.receiptId || pending.receiptId === confirmation.receiptId));
    console.info("[FAD_NATIVE_RENDER_TIMING] " + JSON.stringify({ stage: "plugin", event: identityMatches ? "ui_ack_confirmation_received" : "ui_ack_confirmation_rejected",
      eventAtMs: Date.now(), elapsedMs: pending ? Math.max(0, Date.now() - pending.startedAtMs) : undefined,
      taskId: confirmation.taskId, taskGeneration: confirmation.taskGeneration,
      taskGenerationHash: fw7CorrelationHash(confirmation.taskGeneration), requestId: confirmation.requestId,
      requestIdHash: fw7CorrelationHash(confirmation.requestId), screenId: confirmation.screenId,
      pageId: pending?.pageId, nativeRootNodeId: pending?.rootNodeId, nativeParentNodeId: pending?.parentNodeId,
      receiptId: confirmation.receiptId, accepted: confirmation.accepted, uiBuildId: confirmation.uiBuildId,
      pluginBuildId: FW7_BUILD_ID, rejectionStage: identityMatches ? "none" : "ack_confirmation_identity",
      reason: identityMatches ? "ui_ack_confirmation" : "correlation_mismatch" }));
    if (identityMatches) pending!.stop();
    return;
  }
  if (["design-program-render", "task-native-inspect", "task-native-visual-capture", "task-native-visual-repair"].includes(message.data.type)) {
    const request = message.data as UIToPluginMessage & { requestId?: string; taskId?: string };
    const runId = request.taskId ?? request.requestId ?? "plugin-unscoped";
    fw7Telemetry.record({ runId, ...(request.taskId ? { taskId: request.taskId } : {}), requestIdHash: fw7CorrelationHash(request.requestId), boundary: "ui-plugin", kind: "bridge_request_received", stage: "native", operation: message.data.type, result: "received", counter: "pluginRequestsReceived" });
  }
  if (message.data.type === "design-context-read") {
    const result = await designContext.read(message.data);
    if (FW2_ENABLED) console.info("[FAD_DESIGN_CONTEXT] " + JSON.stringify(result.success ? {
      scope: result.snapshot.scope, coverage: result.snapshot.coverage, digest: result.snapshot.digest,
      nodes: result.snapshot.nodes.length, resources: result.snapshot.resources.length, reasons: result.snapshot.reasons,
    } : { code: result.code }));
    send(result);
    return;
  }
  if (message.data.type === "design-context-cancel") {
    designContext.cancel(message.data);
    return;
  }
  if (message.data.type === "chat-task-load" || message.data.type === "chat-task-save") {
    send(await handleChatTaskStorage(figma, message.data));
    return;
  }
  if (message.data.type === "brand-kit-storage") {
    send(await handleBrandKitStorage(figma.clientStorage, message.data));
    return;
  }
  if (message.data.type === "design-skills-storage") {
    send(await handleDesignSkillStorage(figma.clientStorage, message.data));
    return;
  }
  if (
    message.data.type === "chat-history-load" ||
    message.data.type === "chat-history-upsert" ||
    message.data.type === "chat-history-delete" ||
    message.data.type === "chat-history-delete-all"
  ) {
    send(await handleChatHistoryStorage(figma, message.data));
    return;
  }
  if (message.data.type === "design-program-render") {
    const request = message.data;
    const reconciliationMarker = request.reconcileOnly ? { reconcileOnly: true as const } : {};
    const smokeAuthorization = request.pr1NativeSmokeAuthorization;
    if (smokeAuthorization) {
      const fixtureMatches = smokeAuthorization.fixtureDigest === pr1NativeSmokeFixtureDigest(smokeAuthorization.fixture) &&
        pr1NativeSmokeProgramMatchesFixture(smokeAuthorization.fixture, request.program) &&
        request.program.id === `project-${request.taskId}`;
      const targetPage = figma.currentPage;
      const targetChildren = targetPage.children;
      const receiptKey = `fad.program-root.v1:${request.taskId}:${request.program.screens[0]?.id}`;
      const expectedResumeRoot = request.expectedRootNodeId
        ? targetChildren.find((node) => node.id === request.expectedRootNodeId)
        : undefined;
      const blankOrExactResumeRoot = targetChildren.length === 0 || Boolean(request.expectedRootNodeId && targetChildren.length === 1 &&
        expectedResumeRoot?.type === "FRAME" && expectedResumeRoot.getPluginData(PROGRAM_TASK_KEY) === request.taskId &&
        expectedResumeRoot.getPluginData(PROGRAM_FINGERPRINT_KEY) === fingerprintDesignProgram(request.program) &&
        targetPage.getPluginData(receiptKey) === expectedResumeRoot.id);
      const scopeMatches = PR1_NATIVE_SMOKE_ENABLED && smokeAuthorization.version === "pr1-native-smoke-v1" &&
        smokeAuthorization.disposableFileConfirmed === true && smokeAuthorization.expectedPageId === targetPage.id &&
        request.documentId === activeDocumentId() && !isProtectedSmokeDocumentTitle(String(figma.root.name ?? "")) &&
        blankOrExactResumeRoot;
      if (!scopeMatches || !fixtureMatches) {
        send({
          type: "design-program-render-result", requestId: request.requestId, taskId: request.taskId,
          ...(request.taskGeneration ? { taskGeneration: request.taskGeneration } : {}),
          ...reconciliationMarker,
          success: false, errorCode: !scopeMatches ? "pr1_smoke_scope_rejected" : "pr1_smoke_fixture_rejected",
          uiBuildId: request.uiBuildId ?? "missing", pluginBuildId: FW7_BUILD_ID,
          findings: [{ code: !scopeMatches ? "pr1_smoke_scope_rejected" : "pr1_smoke_fixture_rejected",
            path: !scopeMatches ? "smoke.authorization" : "smoke.fixture",
            message: !scopeMatches
              ? "The authorized document or page changed, the smoke build is disabled, the target is protected, or the page is not blank or the same receipt-owned root could not be verified. No canvas write was started."
              : "The fixture version or stable digest did not match the checked-in PR-1 native fixture. No canvas write was started.",
            severity: "error" }],
        });
        return;
      }
    }
    const page = figma.currentPage;
    const pageId = page.id;
    const screenId = request.program.screens[0]?.id;
    if (request.reconcileOnly && screenId) {
      const unresolvedPriorRequest = [...renderAckHeartbeats.entries()].find(([priorRequestId, entry]) =>
        priorRequestId !== request.requestId && entry.taskId === request.taskId && entry.screenId === screenId &&
        entry.pageId === pageId && !(entry.rootNodeId && entry.parentNodeId && entry.receiptId));
      if (unresolvedPriorRequest) {
        console.info("[FAD_NATIVE_RENDER_ACK] " + JSON.stringify({ stage: "plugin", event: "reconciliation_blocked_busy",
          eventAtMs: Date.now(), taskId: request.taskId, taskGenerationHash: fw7CorrelationHash(request.taskGeneration),
          requestIdHash: fw7CorrelationHash(request.requestId), priorRequestIdHash: fw7CorrelationHash(unresolvedPriorRequest[0]),
          screenId, pageId, uiBuildId: request.uiBuildId ?? "missing", pluginBuildId: FW7_BUILD_ID,
          rejectionStage: "prior_native_operation_unresolved", reason: "no_completed_native_receipt" }));
        send({
          type: "design-program-render-result", requestId: request.requestId, taskId: request.taskId,
          ...(request.taskGeneration ? { taskGeneration: request.taskGeneration } : {}),
          ...reconciliationMarker,
          success: false, errorCode: "native_reconciliation_busy", screenId,
          uiBuildId: request.uiBuildId ?? "missing", pluginBuildId: FW7_BUILD_ID,
          findings: [{ code: "native_reconciliation_busy", path: "recovery.prior_operation",
            message: "An earlier native request on this task and page has not produced a complete receipt. No reconciliation or render was started.", severity: "error" }],
        });
        return;
      }
    }
    const pluginStartedAt = Date.now();
    let progressSequence = 0;
    let nativeOperationCount = 0;
    let activeRenderStage = "request_received";
    let observedRootNodeId: string | undefined;
    let observedParentNodeId: string | undefined;
    let observedNodeCount: number | undefined;
    let activeReceiptId: string | undefined;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    let heartbeatExpiry: ReturnType<typeof setTimeout> | undefined;
    let heartbeatEntry: RenderAckHeartbeat | undefined;
    let awaitingUiAck = false;
    const reportRenderAck = (data: Record<string, unknown>) => console.info("[FAD_NATIVE_RENDER_ACK] " + JSON.stringify({
      stage: "plugin", eventAtMs: Date.now(), elapsedMs: Math.max(0, Date.now() - pluginStartedAt),
      taskId: request.taskId, taskGeneration: request.taskGeneration,
      taskGenerationHash: fw7CorrelationHash(request.taskGeneration), requestId: request.requestId, pageId,
      requestIdHash: fw7CorrelationHash(request.requestId), screenId,
      requestType: request.type, responseType: "design-program-render-result",
      uiBuildId: request.uiBuildId ?? "missing", pluginBuildId: FW7_BUILD_ID,
      operationMode: request.reconcileOnly ? "read_only_reconciliation" : "native_render",
      nativeRootNodeId: observedRootNodeId, nativeParentNodeId: observedParentNodeId,
      nativeNodeCount: observedNodeCount, receiptId: activeReceiptId,
      checkpointState: "pending_ui_checkpoint", ...data,
    }));
    const emitRenderProgress = (stage: string, details: Record<string, unknown> = {}) => {
      activeRenderStage = stage;
      progressSequence++;
      const eventAtMs = Date.now();
      if (typeof details.nativeRootNodeId === "string") observedRootNodeId = details.nativeRootNodeId;
      if (typeof details.nativeParentNodeId === "string") observedParentNodeId = details.nativeParentNodeId;
      if (typeof details.nativeNodeCount === "number" && Number.isInteger(details.nativeNodeCount))
        observedNodeCount = details.nativeNodeCount;
      if (typeof details.operationCount === "number" && Number.isInteger(details.operationCount))
        nativeOperationCount = details.operationCount;
      const progressRootNodeId = typeof details.nativeRootNodeId === "string" ? details.nativeRootNodeId : observedRootNodeId;
      const progressParentNodeId = typeof details.nativeParentNodeId === "string" ? details.nativeParentNodeId : observedParentNodeId;
      const progressNodeCount = typeof details.nativeNodeCount === "number" ? details.nativeNodeCount : observedNodeCount;
      const progressOperationCount = typeof details.operationCount === "number" ? details.operationCount : nativeOperationCount;
      const geometryCoverage: "complete" | "incomplete" | undefined = details.geometryCoverage === "complete" || details.geometryCoverage === "incomplete"
        ? details.geometryCoverage : details.coverage === "complete" || details.coverage === "incomplete" ? details.coverage : undefined;
      const geometryAttemptValue = details.geometryAttempt ?? details.attempt ?? details.attempts;
      const geometryAttempt = typeof geometryAttemptValue === "number" && Number.isInteger(geometryAttemptValue) &&
        geometryAttemptValue >= 1 && geometryAttemptValue <= 20 ? geometryAttemptValue : undefined;
      const geometryDurationValue = details.geometryReadbackDurationMs ?? details.durationMs;
      const geometryReadbackDurationMs = typeof geometryDurationValue === "number" && Number.isInteger(geometryDurationValue) && geometryDurationValue >= 0
        ? Math.min(86_400_000, geometryDurationValue) : undefined;
      const geometryFindingCountValue = details.geometryFindingCount ?? details.findingCount;
      const geometryFindingCount = typeof geometryFindingCountValue === "number" && Number.isInteger(geometryFindingCountValue) &&
        geometryFindingCountValue >= 0 ? Math.min(100, geometryFindingCountValue) : undefined;
      const activeStage = typeof details.heartbeatStage === "string" && /^[a-z][a-z0-9_.-]{0,48}$/u.test(details.heartbeatStage)
        ? details.heartbeatStage : undefined;
      const geometryFindings = Array.isArray(details.geometryFindings)
        ? details.geometryFindings.slice(0, 12).flatMap((finding) => {
          const parsed = NativeRenderGeometryFindingSchema.safeParse(finding);
          return parsed.success ? [parsed.data] : [];
        }) : undefined;
      const diagnosticCodes = Array.isArray(details.findingCodes)
        ? details.findingCodes.filter((code): code is string => typeof code === "string" && /^[a-z0-9_-]{1,80}$/u.test(code)).slice(0, 8)
        : undefined;
      const progress = {
        type: "design-program-render-progress" as const,
        requestId: request.requestId,
        taskId: request.taskId,
        ...(request.taskGeneration ? { taskGeneration: request.taskGeneration } : {}),
        ...reconciliationMarker,
        screenId: screenId!, stage, sequence: progressSequence, eventAtMs,
        ...(activeStage ? { activeStage } : {}),
        elapsedMs: Math.max(0, eventAtMs - pluginStartedAt),
        uiBuildId: request.uiBuildId ?? "missing", pluginBuildId: FW7_BUILD_ID,
        pageId, ...(progressRootNodeId ? { nativeRootNodeId: progressRootNodeId } : {}),
        ...(progressParentNodeId ? { nativeParentNodeId: progressParentNodeId } : {}),
        ...(progressNodeCount !== undefined ? { nativeNodeCount: progressNodeCount } : {}),
        ...(progressOperationCount ? { operationCount: progressOperationCount } : {}),
        ...(activeReceiptId ? { receiptId: activeReceiptId } : {}),
        ...(geometryCoverage ? { geometryCoverage } : {}),
        ...(geometryAttempt ? { geometryAttempt } : {}),
        ...(geometryReadbackDurationMs !== undefined ? { geometryReadbackDurationMs } : {}),
        ...(geometryFindingCount !== undefined ? { geometryFindingCount } : {}),
        ...(geometryFindings?.length ? { geometryFindings } : {}),
        ...(diagnosticCodes?.length ? { diagnosticCodes } : {}),
      };
      reportRenderAck({ event: "render_progress", progressStage: stage, progressSequence, ...details });
      send(progress);
    };
    const clearHeartbeat = () => {
      if (heartbeat !== undefined) clearInterval(heartbeat);
      if (heartbeatExpiry !== undefined) clearTimeout(heartbeatExpiry);
      heartbeat = undefined;
      heartbeatExpiry = undefined;
      if (heartbeatEntry && renderAckHeartbeats.get(request.requestId) === heartbeatEntry)
        renderAckHeartbeats.delete(request.requestId);
      heartbeatEntry = undefined;
    };
    reportRenderAck({ event: "request_received", buildMatch: request.uiBuildId === FW7_BUILD_ID,
      taskGenerationHash: fw7CorrelationHash(request.taskGeneration), dispatchState: "received",
      operationMode: request.reconcileOnly ? "read_only_reconciliation" : "native_render" });
    if (!request.uiBuildId || request.uiBuildId !== FW7_BUILD_ID) {
      const errorCode = "runtime_build_mismatch";
      reportRenderAck({ event: "request_rejected", rejectionStage: "build_identity", reason: errorCode, attached: false, receiptProduced: false, ownershipValidated: false });
      send({
        type: "design-program-render-result", requestId: request.requestId, taskId: request.taskId,
        ...(request.taskGeneration ? { taskGeneration: request.taskGeneration } : {}),
        ...reconciliationMarker,
        success: false, errorCode, uiBuildId: request.uiBuildId ?? "missing", pluginBuildId: FW7_BUILD_ID,
        findings: [{ code: errorCode, path: "runtime.buildId", message: "Reload the UI and Figma plugin so both render runtimes use the same build.", severity: "error" }],
      });
      return;
    }
    if (!screenId) {
      send({ type: "design-program-render-result", requestId: request.requestId, taskId: request.taskId,
        ...(request.taskGeneration ? { taskGeneration: request.taskGeneration } : {}), ...reconciliationMarker, success: false,
        errorCode: "screen_identity_missing", uiBuildId: request.uiBuildId, pluginBuildId: FW7_BUILD_ID,
        findings: [{ code: "screen_identity_missing", path: "program.screens", message: "The render request has no screen identity.", severity: "error" }] });
      return;
    }
    emitRenderProgress("request_received");
    heartbeat = setInterval(() => emitRenderProgress("heartbeat", { heartbeatStage: activeRenderStage }), 10_000);
    heartbeatExpiry = setTimeout(clearHeartbeat, 360_000);
    heartbeatEntry = { taskId: request.taskId, taskGeneration: request.taskGeneration, screenId,
      pageId, startedAtMs: pluginStartedAt, stop: clearHeartbeat };
    renderAckHeartbeats.set(request.requestId, heartbeatEntry);
    const receiptKey = `fad.program-root.v1:${request.taskId}:${request.program.screens[0]?.id}`;
    const assertCurrentScope = () => {
      if (figma.currentPage.id !== pageId || activeDocumentId() !== request.documentId)
        throw new Error("stale_document_scope");
    };
    try {
      assertCurrentScope();
      emitRenderProgress("asset_resolution_started");
      const referencedAssets = new Set<string>();
      const collectAssets = (node: typeof request.program.screens[number]["root"]) => {
        if (node.type === "image" && node.asset.source === "user-approved-brand-kit" && node.asset.assetRef)
          referencedAssets.add(node.asset.assetRef);
        if (node.type === "container") node.children.forEach(collectAssets);
      };
      request.program.screens.forEach(({ root }) => collectAssets(root));
      const assets = await resolvePinnedBrandVisualAssets(figma.clientStorage, request.brandKit, [...referencedAssets]);
      emitRenderProgress("asset_resolution_completed", { assetCount: assets.length });
      const grant = FW2_ENABLED && request.contextTicket
        ? designContext.reuse(request.contextTicket, request.taskId, request.documentId) : undefined;
      const result = await renderDesignProgramLocal(figma, request.program, {
        taskId: request.taskId,
        documentId: request.documentId,
        pageId,
        executor: figmaToolExecutor,
        assets,
        contextReuse: grant ? () => prepareContextReuse(figma, grant.snapshot, grant.current) : undefined,
        assertCurrentScope,
        requestId: request.requestId,
        expectedRootNodeId: request.expectedRootNodeId,
        reconcileOnly: request.reconcileOnly === true,
        onProgress: (stage, details) => emitRenderProgress(stage, details),
        rootReceipt: {
          read: () => page.getPluginData(receiptKey),
          write: (nodeId) => page.setPluginData(receiptKey, nodeId),
        },
        lookupNode: (nodeId) => figma.getNodeByIdAsync(nodeId),
      });
      if (!result.success) {
        const attachedRoot = result.nativeRootNodeId ? page.children.find(({ id }) => id === result.nativeRootNodeId) : undefined;
        const parentId = attachedRoot?.parent?.id;
        observedRootNodeId = attachedRoot?.id ?? result.nativeRootNodeId;
        observedParentNodeId = parentId;
        observedNodeCount = result.attachedNodeCount;
        reportRenderAck({ event: request.reconcileOnly ? "reconciliation_failed" : "render_failed", rejectionStage: result.code, reason: result.code,
          nativeRootNodeId: result.nativeRootNodeId, nativeParentNodeId: parentId,
          attached: Boolean(attachedRoot && parentId === pageId),
          attachedNodeCount: result.attachedNodeCount, receiptProduced: false, receiptValid: false,
          ownershipValidated: false, rendererGeometryReadback: result.code.startsWith("native_geometry") ? "incomplete_or_failed" : "not_completed",
          taskNativeReadback: "pending" });
        awaitingUiAck = true;
        send({
          type: "design-program-render-result",
          requestId: request.requestId,
          taskId: request.taskId,
          ...(request.taskGeneration ? { taskGeneration: request.taskGeneration } : {}),
          ...reconciliationMarker,
          success: false,
          errorCode: result.code,
          uiBuildId: request.uiBuildId,
          pluginBuildId: FW7_BUILD_ID,
          ...(result.screenId && /^screen-(?:0[1-9]|10)$/u.test(result.screenId) ? { screenId: result.screenId } : {}),
          ...(result.nativeRootNodeId ? { nativeRootNodeId: result.nativeRootNodeId } : {}),
          ...(parentId ? { nativeParentNodeId: parentId } : {}),
          ...(result.screenId && result.nativeRootNodeId ? { rootRef: designProgramNativeRootRef(request.program.id, result.screenId) } : {}),
          ...(result.nativeBatchId ? { nativeBatchId: result.nativeBatchId } : {}),
          ...(result.programFingerprint ? { programFingerprint: result.programFingerprint } : {}),
          ...(result.attachedNodeCount ? { attachedNodeCount: result.attachedNodeCount } : {}),
          findings: result.findings.slice(0, 20),
        });
        clearHeartbeat();
        return;
      }
      const root = result.roots.find(({ screenId }) => screenId === request.program.screens[0]?.id);
      if (!root) throw new Error("rendered_root_missing");
      const nativeRoot = page.children.find(({ id }) => id === root.nodeId);
      assertCurrentScope();
      if (!nativeRoot || nativeRoot.type !== "FRAME" || nativeRoot.parent?.id !== pageId)
        throw new Error("rendered_root_attachment_unverified");
      const receiptValid = result.operationIds.length === result.registeredRefs && result.registeredRefs > 0;
      if (!receiptValid) throw new Error("native_adoption_receipt_incomplete");
      observedRootNodeId = root.nodeId;
      observedParentNodeId = nativeRoot.parent.id;
      observedNodeCount = result.registeredRefs;
      activeReceiptId = nativeRenderReceiptId({ requestId: request.requestId, taskId: request.taskId,
        screenId: root.screenId, rootNodeId: root.nodeId, operationIds: result.operationIds });
      emitRenderProgress(request.reconcileOnly ? "reconciliation_response_dispatching" : "ack_dispatching", { receiptId: activeReceiptId, nativeRootNodeId: root.nodeId,
        nativeParentNodeId: nativeRoot.parent.id, nativeNodeCount: result.registeredRefs });
      if (heartbeatEntry) {
        heartbeatEntry.rootNodeId = root.nodeId;
        heartbeatEntry.parentNodeId = nativeRoot.parent.id;
        heartbeatEntry.receiptId = activeReceiptId;
      }
      reportRenderAck({ event: request.reconcileOnly ? "reconciliation_succeeded" : "render_succeeded", nativeRootNodeId: root.nodeId,
        nativeParentNodeId: nativeRoot.parent.id, receiptId: activeReceiptId, pageId, attached: true, receiptProduced: true,
        receiptValid, ownershipValidated: true, nativeNodeCount: result.registeredRefs,
        adoptionOperationCount: result.operationIds.length, rendererGeometryReadback: "complete",
        taskNativeReadback: "pending" });
      awaitingUiAck = true;
      send({
        type: "design-program-render-result",
        requestId: request.requestId,
        taskId: request.taskId,
        ...(request.taskGeneration ? { taskGeneration: request.taskGeneration } : {}),
        ...reconciliationMarker,
        success: true,
        screenId: root.screenId,
        nativeRootNodeId: root.nodeId,
        nativeParentNodeId: nativeRoot.parent.id,
        rootRef: root.ref,
        nativeBatchId: result.batchId,
        adoptionOperationIds: result.operationIds,
        programFingerprint: result.fingerprint,
        nativeNodeCount: result.registeredRefs,
        ...(FW5_VISUAL_QA_ENABLED ? { visualCaptureEligible: root.freshlyCreated === true } : {}),
        geometryVersion: result.geometryVersion,
        uiBuildId: request.uiBuildId,
        pluginBuildId: FW7_BUILD_ID,
        geometryRepairs: result.geometryRepairs,
        geometryDurationMs: result.timingsMs.geometry,
        ...((result.fontFallback || result.contextFindings?.length) ? { findings: [
          ...(result.fontFallback ? [{ code: "native_font_fallback", path: "typography", message: "A requested font could not be used for this text. Figma loaded a fallback font.", severity: "warning" as const }] : []),
          ...(result.contextFindings ?? []),
        ] } : {}),
      });
      reportRenderAck({ event: request.reconcileOnly ? "reconciliation_response_dispatched" : "ack_dispatched", dispatchAtMs: Date.now(), receiptId: activeReceiptId,
        nativeRootNodeId: root.nodeId, nativeParentNodeId: nativeRoot.parent.id, attached: true,
        receiptProduced: true, receiptValid: true, ownershipValidated: true, pageId,
        checkpointState: "awaiting_ui_and_task_checkpoint" });
      emitRenderProgress(request.reconcileOnly ? "reconciliation_response_posted" : "ack_posted", { receiptId: activeReceiptId, nativeRootNodeId: root.nodeId,
        nativeParentNodeId: nativeRoot.parent.id, nativeNodeCount: result.registeredRefs });
    } catch (error) {
      const staleScope = error instanceof Error && error.message === "stale_document_scope";
      const assetFailure = error instanceof PinnedBrandAssetResolutionError;
      const failureCode = staleScope ? "stale_document_scope" : assetFailure ? "pinned_brand_asset_unavailable" : "native_render_error";
      const failureMessage = staleScope
        ? "The active Figma document or page changed; no screen was adopted."
        : assetFailure
          ? error.code === "asset_outside_pinned_revision"
            ? "The composition references an asset outside this task's pinned Brand Kit revision; no screen was adopted."
            : error.code === "asset_missing_or_changed"
              ? "A pinned Brand Kit asset is missing or changed. Restore the pinned asset or remove its reference, then resume; no screen was adopted."
              : error.code === "asset_bundle_too_large"
                ? "The referenced pinned assets exceed the local renderer's safe bundle limit. Use fewer or smaller assets, then resume; no screen was adopted."
                : "A pinned Brand Kit asset failed local format or provenance validation; no screen was adopted."
          : "The local native renderer could not confirm this screen.";
      reportRenderAck({ event: request.reconcileOnly ? "reconciliation_exception" : "render_exception", rejectionStage: "plugin_renderer", reason: failureCode,
        attached: Boolean(observedRootNodeId), receiptProduced: Boolean(activeReceiptId), ownershipValidated: false,
        rendererGeometryReadback: "unknown", taskNativeReadback: "pending" });
      awaitingUiAck = true;
      send({
        type: "design-program-render-result",
        requestId: request.requestId,
        taskId: request.taskId,
        ...(request.taskGeneration ? { taskGeneration: request.taskGeneration } : {}),
        ...reconciliationMarker,
        success: false,
        errorCode: failureCode,
        uiBuildId: request.uiBuildId,
        pluginBuildId: FW7_BUILD_ID,
        findings: [{
          code: failureCode,
          path: "renderer",
          message: failureMessage,
          severity: "error",
        }],
      });
    } finally {
      if (!awaitingUiAck) clearHeartbeat();
    }
    return;
  }
  if (
    message.data.type === "tool-execute" ||
    message.data.type === "tool-cancel" ||
    message.data.type === "tool-pause" ||
    message.data.type === "tool-delete-consent" ||
    message.data.type === "task-native-inspect" ||
    message.data.type === "task-native-focus" ||
    message.data.type === "task-native-visual-capture" ||
    message.data.type === "task-native-visual-capture-cancel" ||
    message.data.type === "task-native-visual-repair" ||
    message.data.type === "task-native-visual-repair-cancel"
  ) {
    void figmaToolExecutor(message.data).catch((error: unknown) => {
      if (message.data.type === "tool-execute" || message.data.type === "tool-delete-consent")
        reportToolExecutorFailure(message.data, error);
    });
    return;
  }
  if (
    message.data.type === "generation-context" ||
    message.data.type === "generation-remember" ||
    message.data.type === "generation-render" ||
    message.data.type === "generation-verify" ||
    message.data.type === "generation-select" ||
    message.data.type === "generation-prepare" ||
    message.data.type === "generation-apply-section"
  ) {
    send(await generationController(message.data));
    return;
  }

  if (message.data.type === "load-companion-restore-ticket") {
    try {
      const saved: unknown = await figma.clientStorage.getAsync(COMPANION_RESTORE_TICKET_KEY);
      const ticket =
        typeof saved === "string" &&
        saved.length <= 12_000 &&
        /^FADP1T:[A-Za-z0-9+/]+=*$/u.test(saved)
          ? saved
          : null;
      send({ type: "companion-restore-ticket", ticket, storageAvailable: true });
    } catch {
      send({ type: "companion-restore-ticket", ticket: null, storageAvailable: false });
    }
    return;
  }

  if (message.data.type === "save-companion-restore-ticket") {
    let success = true;
    try {
      if (message.data.ticket === null) {
        await figma.clientStorage.deleteAsync(COMPANION_RESTORE_TICKET_KEY);
      } else if (/^FADP1T:[A-Za-z0-9+/]+=*$/u.test(message.data.ticket)) {
        await figma.clientStorage.setAsync(COMPANION_RESTORE_TICKET_KEY, message.data.ticket);
      } else {
        success = false;
      }
    } catch {
      success = false;
    }
    send({
      type: "companion-restore-ticket-saved",
      requestId: message.data.requestId,
      success,
    });
    return;
  }

  if (
    message.data.type === "load-model-preference" ||
    message.data.type === "save-model-preference"
  ) {
    send(await handleModelPreferenceStorage(figma.clientStorage, message.data));
    return;
  }

  if (
    message.data.type === "load-design-engine-preference" ||
    message.data.type === "save-design-engine-preference"
  ) {
    send(await handleDesignEnginePreferenceStorage(figma.clientStorage, message.data));
    return;
  }

  if (message.data.type === "validate") {
    if (isMultiScreenInput(message.data.json)) {
      const multiResult = parseMultiScreenText(message.data.json);
      const fontWarningsForInput = multiResult.success
        ? await fontWarnings(multiResult.data)
        : undefined;
      send(
        multiResult.success
          ? {
              type: "validation-result",
              requestId: message.data.requestId,
              success: true,
              multiScreen: {
                totalScreens: multiResult.data.screens.length,
                nodeCount: multiResult.nodeCount,
                screens: multiResult.data.screens.map((screen) => ({
                  id: screen.id,
                  name: screen.name,
                  group: screen.group,
                  devicePreset: screen.devicePreset,
                  width: screen.width,
                  height: screen.height,
                })),
              },
              fontWarnings: fontWarningsForInput,
            }
          : {
              type: "validation-result",
              requestId: message.data.requestId,
              success: false,
              errors: multiResult.errors,
            },
      );
      return;
    }
    const result = parseDesignText(message.data.json);
    const fontWarningsForInput = result.success ? await fontWarnings(result.data) : undefined;
    send(
      result.success
        ? {
            type: "validation-result",
            requestId: message.data.requestId,
            success: true,
            counts: countDesignNodes(result.data),
            fontWarnings: fontWarningsForInput,
          }
        : {
            type: "validation-result",
            requestId: message.data.requestId,
            success: false,
            errors: result.errors,
          },
    );
    return;
  }

  if (message.data.type === "generate-multi-screen") {
    const requestId = message.data.requestId;
    const multiResult = parseMultiScreenText(message.data.json);
    if (!multiResult.success) {
      send({
        type: "render-error",
        requestId,
        message: "The multi-screen JSON needs corrections before generation.",
        errors: multiResult.errors,
      });
      return;
    }
    try {
      const result = await renderMultiScreenDesign(figma, multiResult.data, {
        gap: message.data.gap,
        maxRowWidth: message.data.maxRowWidth,
        onProgress: (progress) => send({ type: "multi-screen-progress", requestId, ...progress }),
      });
      send({ type: "multi-screen-result", requestId, ...result });
    } catch (error) {
      send({
        type: "render-error",
        requestId,
        message:
          error instanceof Error ? error.message : "An unexpected Figma error occurred. Try again.",
      });
    }
    return;
  }

  const parsed = parseDesignText(message.data.json);
  if (!parsed.success) {
    send({
      type: "render-error",
      requestId: message.data.requestId,
      message: "The design JSON needs corrections before it can be rendered.",
      errors: parsed.errors,
    });
    return;
  }

  if (message.data.type === "generate" && parsed.data.designSystem) {
    send({
      type: "render-error",
      requestId: message.data.requestId,
      message:
        "This JSON contains a design system. Use the explicit Create / Update Design System action.",
    });
    return;
  }
  if (message.data.type === "apply-design-system" && !parsed.data.designSystem) {
    send({
      type: "render-error",
      requestId: message.data.requestId,
      message: "No designSystem section was found in this JSON.",
    });
    return;
  }

  try {
    const result = await renderDesign(
      figma,
      parsed.data,
      message.data.type === "apply-design-system" ? { updateOwned: message.data.updateOwned } : {},
    );
    send({
      type: "render-result",
      requestId: message.data.requestId,
      success: true,
      frameName: result.frameName,
      counts: result.counts,
      warnings: result.warnings,
      fontSelections: result.fontSelections,
      designSystem: result.designSystem,
    });
  } catch (error) {
    send({
      type: "render-error",
      requestId: message.data.requestId,
      message:
        error instanceof Error ? error.message : "An unexpected Figma error occurred. Try again.",
    });
  }
};
