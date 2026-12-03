import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { build } from "vite";
import { brandAssetContentHash } from "../src/shared/brand-kit";
import { encodeBase64, embeddedImageBytes } from "../src/shared/visual-assets";
import { ChatTaskSchema } from "../src/shared/chat-task";
import { checkpointJson, checkpointRevision } from "../src/shared/chat-checkpoint-wire";
import { FW2_FEATURE } from "../src/shared/design-context";
import { parseProjectPlanDraft, universalJobManifestFingerprint } from "../src/shared/universal-design";
import { chatHistoryBridge } from "../src/ui/chat-task-bridge";
import type { chatTaskBridge as chatTaskBridgeType } from "../src/ui/chat-task-bridge";
import { createMockApi } from "./figma-mock";
import { designProgramFixtures } from "./fixtures/design-programs";
import { projectNativeLayoutExpectations } from "../src/shared/fw4-geometry";
import type { taskNativeBridge as taskNativeBridgeType } from "../src/ui/task-native-bridge";
import { DesignProgramV1Schema, type DesignProgramV1 } from "../src/shared/design-program";
import { nativeRenderAckBudgetMs } from "../src/ui/design-program-bridge";
import type { renderDesignProgramBridge as renderDesignProgramBridgeType } from "../src/ui/design-program-bridge";
import { pr1NativeSmokeExpectedStructure, pr1NativeSmokeFixtureDigest, pr1NativeSmokeProgram } from "../src/shared/pr1-native-smoke-fixtures";
import { createPr1NativeSmokeTask } from "../src/ui/pr1-native-smoke";
import { runUniversalDesignTask } from "../src/ui/universal-design-task";

const pluginBundle = readFileSync(new URL("../dist/plugin.js", import.meta.url), "utf8");
const uiHtml = readFileSync(new URL("../dist/ui.html", import.meta.url), "utf8");
const bundledBuildId = uiHtml.match(/__fadBuildId=["']([^"']{1,100})["']/u)?.[1]
  ?? uiHtml.match(/git-[a-f0-9]{12}-[a-f0-9]{64}/u)?.[0]
  ?? pluginBundle.match(/git-[A-Za-z0-9._:+-]{1,100}/u)?.[0]
  ?? "source-unknown";
let compiledUiBridge = "";
let compiledTaskNativeBridge = "";
let compiledDesignProgramBridge = "";

beforeAll(async () => {
  const output = await build({
    configFile: fileURLToPath(new URL("../vite.ui.config.ts", import.meta.url)),
    define: { "import.meta.env.VITE_FW7_BUILD_ID": JSON.stringify(bundledBuildId),
      "import.meta.env.VITE_FW7_DIAGNOSTICS": JSON.stringify("fw7-diagnostics-v1") },
    build: {
      write: false,
      emptyOutDir: false,
      lib: {
        entry: fileURLToPath(new URL("../src/ui/chat-task-bridge.ts", import.meta.url)),
        name: "FadCompiledUiBridge",
        formats: ["iife"],
        fileName: () => "ui-bridge.js",
      },
    },
  });
  const chunks = Array.isArray(output)
    ? output.flatMap((result) => "output" in result ? result.output : [])
    : "output" in output ? output.output : [];
  compiledUiBridge = chunks.find((chunk) => chunk.type === "chunk")?.code ?? "";
  if (!compiledUiBridge) throw new Error("Vite did not emit the compiled UI bridge harness.");

  const taskOutput = await build({
    configFile: fileURLToPath(new URL("../vite.ui.config.ts", import.meta.url)),
    define: { "import.meta.env.VITE_FW7_BUILD_ID": JSON.stringify(bundledBuildId),
      "import.meta.env.VITE_FW7_DIAGNOSTICS": JSON.stringify("fw7-diagnostics-v1") },
    build: {
      write: false,
      emptyOutDir: false,
      lib: {
        entry: fileURLToPath(new URL("../src/ui/task-native-bridge.ts", import.meta.url)),
        name: "FadCompiledTaskNativeBridge",
        formats: ["iife"],
        fileName: () => "task-native-bridge.js",
      },
    },
  });
  const taskChunks = Array.isArray(taskOutput)
    ? taskOutput.flatMap((result) => "output" in result ? result.output : [])
    : "output" in taskOutput ? taskOutput.output : [];
  compiledTaskNativeBridge = taskChunks.find((chunk) => chunk.type === "chunk")?.code ?? "";
  if (!compiledTaskNativeBridge) throw new Error("Vite did not emit the compiled native task bridge harness.");

  const designOutput = await build({
    configFile: fileURLToPath(new URL("../vite.ui.config.ts", import.meta.url)),
    define: { "import.meta.env.VITE_FW7_BUILD_ID": JSON.stringify(bundledBuildId),
      "import.meta.env.VITE_FW7_DIAGNOSTICS": JSON.stringify("fw7-diagnostics-v1") },
    build: {
      write: false,
      emptyOutDir: false,
      lib: {
        entry: fileURLToPath(new URL("../src/ui/design-program-bridge.ts", import.meta.url)),
        name: "FadCompiledDesignProgramBridge",
        formats: ["iife"],
        fileName: () => "design-program-bridge.js",
      },
    },
  });
  const designChunks = Array.isArray(designOutput)
    ? designOutput.flatMap((result) => "output" in result ? result.output : [])
    : "output" in designOutput ? designOutput.output : [];
  compiledDesignProgramBridge = designChunks.find((chunk) => chunk.type === "chunk")?.code ?? "";
  if (!compiledDesignProgramBridge) throw new Error("Vite did not emit the compiled DesignProgram bridge harness.");
});

function savedFingerprint(value: unknown): string {
  const json = checkpointJson(value);
  let hash = 0xcbf29ce484222325n;
  for (let index = 0; index < json.length; index++) {
    hash ^= BigInt(json.charCodeAt(index));
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, "0");
}

describe("Figma main sandbox runtime compatibility", () => {
  it.skipIf(process.env.FAD_EXPECT_PR1_NATIVE_SMOKE_BUILD !== "1")(
    "runs authorized minimal and Persian dashboard fixtures through emitted UI bridges, plugin controller, renderer, readback and durable task checkpoint",
    async () => {
      const mock = createMockApi({ simulateFill: true });
      for (const page of [mock.page, mock.otherPage]) {
        const pageData = new Map<string, string>();
        Object.assign(page, {
          getPluginData: (key: string) => pageData.get(key) ?? "",
          setPluginData: (key: string, value: string) => pageData.set(key, value),
        });
      }
      const events = new EventTarget();
      const pluginMessages: Array<Record<string, unknown>> = [];
      const figma = mock.api as unknown as {
        showUI: ReturnType<typeof vi.fn>;
        ui: { onmessage?: unknown; postMessage: (message: unknown) => void };
        fileKey: string;
        currentPage: { id: string };
        root: { name?: string };
      };
      figma.showUI = vi.fn();
      figma.root.name = "PR-1 disposable mock file";
      figma.ui = {
        onmessage: undefined,
        postMessage: (message) => {
          const reply = message as Record<string, unknown>;
          pluginMessages.push(reply);
          events.dispatchEvent(new MessageEvent("message", { data: { pluginMessage: reply } }));
        },
      };
      const pluginContext = createContext({ figma, __html__: uiHtml, setTimeout, clearTimeout, setInterval, clearInterval,
        console: { log: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } },
        { codeGeneration: { strings: false, wasm: false } });
      runInContext(pluginBundle, pluginContext);
      const pluginRequest = (pluginContext as unknown as { figma: { ui: { onmessage: (message: unknown) => Promise<void> } } }).figma.ui.onmessage;
      const uiContext = createContext({
        window: {
          __fadBuildId: bundledBuildId,
          addEventListener: events.addEventListener.bind(events),
          removeEventListener: events.removeEventListener.bind(events),
          setTimeout: globalThis.setTimeout.bind(globalThis), clearTimeout: globalThis.clearTimeout.bind(globalThis),
          setInterval: globalThis.setInterval.bind(globalThis), clearInterval: globalThis.clearInterval.bind(globalThis),
        },
        parent: { postMessage: ({ pluginMessage }: { pluginMessage: unknown }) => { void pluginRequest(pluginMessage); } },
        setTimeout, clearTimeout, setInterval, clearInterval, performance: globalThis.performance, MessageEvent,
        console: { info: vi.fn(), log: vi.fn() },
      });
      runInContext(compiledUiBridge, uiContext);
      runInContext(compiledDesignProgramBridge, uiContext);
      runInContext(compiledTaskNativeBridge, uiContext);
      const bridges = uiContext as unknown as {
        FadCompiledUiBridge: { chatTaskBridge: typeof chatTaskBridgeType };
        FadCompiledDesignProgramBridge: { renderDesignProgramBridge: typeof renderDesignProgramBridgeType };
        FadCompiledTaskNativeBridge: { taskNativeBridge: typeof taskNativeBridgeType };
      };
      for (const fixture of ["minimal", "persian-dashboard"] as const) {
        if (fixture === "persian-dashboard") mock.switchCurrentPage();
        const targetPage = fixture === "minimal" ? mock.page : mock.otherPage;
        const documentId = `${figma.fileKey}-${targetPage.id.replaceAll(":", "_")}`;
        const taskId = `pr1-emitted-${fixture}-01`;
        const task = createPr1NativeSmokeTask({ taskId, chatId: `chat-pr1-emitted-${fixture}`, documentId,
          pageId: targetPage.id, fixture });
        task.status = "running";
        task.pr1NativeSmoke!.status = "running";
        const checkpointRevisions: Array<{ hash: string; bytes: number }> = [];
        let saveOrdinal = 0;
        const save = async (snapshot: typeof task) => {
          const result = await bridges.FadCompiledUiBridge.chatTaskBridge({
            type: "chat-task-save", requestId: `pr1-save-${fixture}-${String(++saveOrdinal).padStart(2, "0")}`,
            documentId, chatId: task.chatId, task: snapshot,
          });
          if (!result.success || !result.revision) throw new Error(`The emitted checkpoint bridge failed: ${result.errorCode ?? "unconfirmed"}`);
          checkpointRevisions.push(result.revision);
          return { revision: result.revision };
        };
        const provider = vi.fn(async () => { throw new Error("The emitted PR-1 fixture must not call a provider."); });
        const signal = new AbortController().signal;
        let dispatchedProgram: DesignProgramV1 | undefined;
        let dispatchedTaskGeneration: string | undefined;
        await save(task);
        try { await runUniversalDesignTask(task, {
          model: provider,
          save,
          progress: () => undefined,
          assertAuthorized: async () => undefined,
          renderProgram: (program, requestId, expectedRootNodeId, contextTicket, taskGeneration, renderSignal, onProgress, onDiagnostic) => {
            dispatchedProgram = program;
            dispatchedTaskGeneration = taskGeneration;
            return bridges.FadCompiledDesignProgramBridge.renderDesignProgramBridge({
              type: "design-program-render", requestId, taskId, taskGeneration, documentId,
              expectedRootNodeId, contextTicket,
              pr1NativeSmokeAuthorization: { version: "pr1-native-smoke-v1", fixture,
                fixtureDigest: pr1NativeSmokeFixtureDigest(fixture), expectedPageId: targetPage.id, disposableFileConfirmed: true },
              program,
            }, { signal: renderSignal, onProgress, onDiagnostic });
          },
          inspectProgram: async (request) => {
            const response = await bridges.FadCompiledTaskNativeBridge.taskNativeBridge(request);
            if (response.type !== "task-native-inspection-result") throw new Error("The emitted native bridge returned an unexpected response.");
            return response;
          },
          signal,
          isCurrent: () => true,
          timingEvidence: "mock",
          maxConcurrentModelCalls: 1,
        }); } catch (error) {
          const failedRender = [...pluginMessages].reverse().find((message) => message.type === "design-program-render-result");
          throw new Error(JSON.stringify({ fixture, cause: error instanceof Error ? error.message : String(error), failedRender }), { cause: error });
        }
        task.pr1NativeSmoke!.status = "completed";
        await save(task);

        const root = targetPage.children.find((node) => node.getPluginData("fad.tool.task-id.v1") === taskId);
        const expected = pr1NativeSmokeExpectedStructure(fixture);
        const nativeNodes = mock.nodes.filter((node) => node.getPluginData("fad.tool.task-id.v1") === taskId);
        expect(root).toBeDefined();
        expect(root?.parent?.id).toBe(targetPage.id);
        expect(targetPage.children.filter((node) => node.getPluginData("fad.tool.task-id.v1") === taskId)).toHaveLength(1);
        expect(task.status).toBe("completed");
        expect(task.universalScreens?.[0]).toMatchObject({ status: "verified", nativeRootNodeId: root?.id,
          nativeParentNodeId: targetPage.id, nativeAttachmentStatus: "verified" });
        expect(task.universalScreens?.[0]?.nativeReadbackRevision).toMatch(/^v1-[a-f0-9]{1,8}$/u);
        expect(task.universalMetrics).toMatchObject({ planRequests: 0, programRequests: 0, repairRequests: 0, providerRounds: 0 });
        expect(provider).not.toHaveBeenCalled();
        expect(checkpointRevisions.length).toBeGreaterThanOrEqual(4);
        expect(checkpointRevisions.at(-1)).toEqual(checkpointRevision(checkpointJson(task)));
        expect(pluginMessages.some((message) => message.type === "design-program-render-result" && message.success === true && message.taskId === taskId)).toBe(true);
        expect(pluginMessages.some((message) => message.type === "task-native-inspection-result" && message.success === true && message.taskId === taskId)).toBe(true);
        expect(nativeNodes).toHaveLength(Object.values(expected.nodeTypes).reduce((sum, count) => sum + count, 0) + 2);
        expect(nativeNodes.filter(({ type }) => type === "TEXT")).toHaveLength(expected.editableTextCount);
        expect(mock.page.children.filter((node) => node.getPluginData("fad.tool.task-id.v1") === taskId)).toHaveLength(fixture === "minimal" ? 1 : 0);
        expect(mock.otherPage.children.filter((node) => node.getPluginData("fad.tool.task-id.v1") === taskId)).toHaveLength(fixture === "persian-dashboard" ? 1 : 0);
        if (fixture === "persian-dashboard") {
          expect(root).toMatchObject({ width: 390, height: 844, overflowDirection: "VERTICAL" });
          expect(nativeNodes.find(({ name }) => name === "Notice body with wrapping")).toMatchObject({ type: "TEXT", textAutoResize: "HEIGHT" });
          expect(nativeNodes.find(({ name }) => name === "Short home navigation label"))
            .toMatchObject({ type: "TEXT", textAutoResize: "WIDTH_AND_HEIGHT", characters: "خانه" });
        }
        if (fixture === "minimal") {
          const originalNodeIds = mock.nodes.map(({ id }) => id).sort();
          const resumed = await bridges.FadCompiledDesignProgramBridge.renderDesignProgramBridge({
            type: "design-program-render", requestId: "pr1-resume-minimal-01", taskId,
            ...(dispatchedTaskGeneration ? { taskGeneration: dispatchedTaskGeneration } : {}),
            documentId, expectedRootNodeId: root!.id,
            pr1NativeSmokeAuthorization: { version: "pr1-native-smoke-v1", fixture,
              fixtureDigest: pr1NativeSmokeFixtureDigest(fixture), expectedPageId: targetPage.id, disposableFileConfirmed: true },
            program: dispatchedProgram!,
          });
          expect(resumed.success).toBe(true);
          expect(targetPage.children.map(({ id }) => id)).toEqual([root!.id]);
          expect(mock.nodes.map(({ id }) => id).sort()).toEqual(originalNodeIds);
        }
      }
    },
  );

  it("keeps the developer smoke preflight read-only and rejects the protected document before native writes", async () => {
    const mock = createMockApi();
    const messages: Array<Record<string, unknown>> = [];
    const listAvailableFontsAsync = vi.fn(async () => [{ fontName: { family: "Arial", style: "Regular" } }]);
    const figma = mock.api as unknown as {
      showUI: ReturnType<typeof vi.fn>;
      listAvailableFontsAsync: typeof listAvailableFontsAsync;
      ui: { onmessage?: unknown; postMessage: (message: unknown) => void };
      fileKey: string;
      currentPage: { id: string };
      root: { name?: string };
    };
    figma.showUI = vi.fn();
    figma.listAvailableFontsAsync = listAvailableFontsAsync;
    figma.ui = { onmessage: undefined, postMessage: (message) => messages.push(message as Record<string, unknown>) };
    figma.root.name = "Test Shop — Phase 1 Storefront";
    const context = createContext({ figma, __html__: uiHtml, setTimeout, clearTimeout, setInterval, clearInterval,
      console: { log: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } },
      { codeGeneration: { strings: false, wasm: false } });
    runInContext(pluginBundle, context);
    const request = (context as unknown as { figma: { ui: { onmessage: (message: unknown) => Promise<void> } } }).figma.ui.onmessage;
    const documentId = `${figma.fileKey}-${figma.currentPage.id.replaceAll(":", "_")}`;
    await request({ type: "pr1-native-smoke-preflight", phase: "eligibility", requestId: "pr1-preflight-readonly-01",
      uiBuildId: bundledBuildId, expectedDocumentId: documentId });
    expect(messages.at(-1)).toMatchObject({ type: "pr1-native-smoke-preflight-result", requestId: "pr1-preflight-readonly-01",
      phase: "eligibility", uiBuildId: bundledBuildId, pluginBuildId: bundledBuildId, compatible: true,
      documentId, protectedDocument: true, eligible: false,
      reasonCode: process.env.FAD_EXPECT_PR1_NATIVE_SMOKE_BUILD === "1" ? "protected_document" : "smoke_disabled",
      pageIsEmpty: true });
    expect(listAvailableFontsAsync).not.toHaveBeenCalled();
    expect(mock.page.children).toHaveLength(0);
    const taskId = "pr1-smoke-guard-01";
    await request({
      type: "design-program-render", requestId: "pr1-protected-render-01", taskId, documentId,
      uiBuildId: bundledBuildId,
      pr1NativeSmokeAuthorization: { version: "pr1-native-smoke-v1", fixture: "minimal",
        fixtureDigest: pr1NativeSmokeFixtureDigest("minimal"), expectedPageId: mock.page.id, disposableFileConfirmed: true },
      program: pr1NativeSmokeProgram("minimal", `project-${taskId}`),
    });
    expect(messages.at(-1)).toMatchObject({ type: "design-program-render-result", requestId: "pr1-protected-render-01",
      taskId, success: false, errorCode: "pr1_smoke_scope_rejected" });
    expect(mock.page.children).toHaveLength(0);
    expect(mock.nodes).toHaveLength(0);

    figma.root.name = "PR-1 disposable mock file";
    const existingRoot = mock.api.createFrame() as unknown as { name: string; resize(width: number, height: number): void };
    existingRoot.name = "Existing root preserved";
    existingRoot.resize(80, 60);
    mock.page.appendChild(existingRoot as never);
    const blankGuardTaskId = "pr1-smoke-blank-guard-02";
    await request({
      type: "design-program-render", requestId: "pr1-nonblank-render-02", taskId: blankGuardTaskId, documentId,
      uiBuildId: bundledBuildId,
      pr1NativeSmokeAuthorization: { version: "pr1-native-smoke-v1", fixture: "minimal",
        fixtureDigest: pr1NativeSmokeFixtureDigest("minimal"), expectedPageId: mock.page.id, disposableFileConfirmed: true },
      program: pr1NativeSmokeProgram("minimal", `project-${blankGuardTaskId}`),
    });
    expect(messages.at(-1)).toMatchObject({ type: "design-program-render-result", requestId: "pr1-nonblank-render-02",
      taskId: blankGuardTaskId, success: false, errorCode: "pr1_smoke_scope_rejected" });
    expect(mock.page.children).toEqual([existingRoot]);
    expect(mock.nodes).toHaveLength(1);
  });

  it.skipIf(process.env.FAD_EXPECT_PR1_NATIVE_SMOKE_BUILD !== "1")(
    "routes a correlated preflight through the Vite-compiled production UI bridge and emitted plugin bundle",
    async () => {
      const mock = createMockApi();
      const events = new EventTarget();
      const pluginMessages: Array<Record<string, unknown>> = [];
      let sendInvalidPreflightOnce = false;
      let hangFontList = false;
      const listAvailableFontsAsync = vi.fn(async () => hangFontList
        ? await new Promise<Array<{ fontName: { family: string; style: string } }>>(() => undefined)
        : [{ fontName: { family: "Arial", style: "Regular" } }]);
      const figma = mock.api as unknown as {
        showUI: ReturnType<typeof vi.fn>;
        listAvailableFontsAsync: typeof listAvailableFontsAsync;
        ui: { onmessage?: unknown; postMessage: (message: unknown) => void };
        fileKey: string;
        currentPage: { id: string };
        root: { name?: string };
      };
      figma.showUI = vi.fn();
      figma.listAvailableFontsAsync = listAvailableFontsAsync;
      figma.root.name = "PR1 Native Smoke Test";
      figma.ui = {
        onmessage: undefined,
        postMessage: (message) => {
          const reply = message as Record<string, unknown>;
          pluginMessages.push(reply);
          events.dispatchEvent(new MessageEvent("message", { data: { pluginMessage: reply } }));
        },
      };
      const pluginContext = createContext({ figma, __html__: uiHtml, setTimeout, clearTimeout, setInterval, clearInterval,
        console: { log: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } },
        { codeGeneration: { strings: false, wasm: false } });
      runInContext(pluginBundle, pluginContext);
      const pluginRequest = (pluginContext as unknown as { figma: { ui: { onmessage: (message: unknown) => Promise<void> } } }).figma.ui.onmessage;
      const originalPage = figma.currentPage;
      const originalRoot = figma.root;
      let blockDocumentReads = false;
      let documentReadAttempts = 0;
      Object.defineProperty(figma, "currentPage", { configurable: true, get: () => {
        if (blockDocumentReads) throw new Error("The protocol probe must not read currentPage.");
        documentReadAttempts++;
        return originalPage;
      } });
      Object.defineProperty(figma, "root", { configurable: true, get: () => {
        if (blockDocumentReads) throw new Error("The protocol probe must not read root.");
        documentReadAttempts++;
        return originalRoot;
      } });
      let capturePreflightTimeouts = false;
      const preflightTimeouts: Array<() => void> = [];
      const uiContext = createContext({
        window: {
          __fadBuildId: bundledBuildId,
          addEventListener: events.addEventListener.bind(events),
          removeEventListener: events.removeEventListener.bind(events),
          setTimeout: (callback: () => void, delayMs: number) => {
            if (capturePreflightTimeouts) {
              preflightTimeouts.push(callback);
              return -preflightTimeouts.length;
            }
            return globalThis.setTimeout(callback, delayMs);
          },
          clearTimeout: (timer: number) => { if (timer >= 0) globalThis.clearTimeout(timer); },
        },
        parent: { postMessage: ({ pluginMessage }: { pluginMessage: unknown }) => {
          if (sendInvalidPreflightOnce && pluginMessage && typeof pluginMessage === "object") {
            sendInvalidPreflightOnce = false;
            void pluginRequest({ ...(pluginMessage as Record<string, unknown>), uiBuildId: undefined });
          } else void pluginRequest(pluginMessage);
        } },
        setTimeout, clearTimeout, performance: globalThis.performance, MessageEvent,
        console: { info: vi.fn(), log: vi.fn() },
      });
      runInContext(compiledDesignProgramBridge, uiContext);
      const preflightBridge = (uiContext as unknown as {
        FadCompiledDesignProgramBridge: { pr1NativeSmokePreflightBridge: (request: Record<string, unknown>) => Promise<Record<string, unknown>> };
      }).FadCompiledDesignProgramBridge.pr1NativeSmokePreflightBridge;
      const requestId = "pr1-preflight-bundle-01";
      blockDocumentReads = true;
      const probe = await preflightBridge({ type: "pr1-native-smoke-preflight", phase: "protocol_probe", requestId, uiBuildId: bundledBuildId });
      blockDocumentReads = false;
      expect(probe).toMatchObject({ type: "pr1-native-smoke-preflight-result", phase: "protocol_probe", requestId,
        uiBuildId: bundledBuildId, pluginBuildId: bundledBuildId, compatible: true, smokeEnabled: true });
      expect(documentReadAttempts).toBe(0);
      expect(listAvailableFontsAsync).not.toHaveBeenCalled();
      expect(Object.keys(probe).sort()).toEqual(["compatible", "phase", "pluginBuildId", "requestId", "smokeEnabled", "type", "uiBuildId"].sort());

      const documentId = `${figma.fileKey}-${mock.page.id.replaceAll(":", "_")}`;
      const eligibility = await preflightBridge({ type: "pr1-native-smoke-preflight", phase: "eligibility", requestId,
        uiBuildId: bundledBuildId, expectedDocumentId: documentId });
      expect(eligibility).toMatchObject({ type: "pr1-native-smoke-preflight-result", phase: "eligibility", requestId,
        uiBuildId: bundledBuildId, pluginBuildId: bundledBuildId, compatible: true, smokeEnabled: true,
        expectedDocumentId: documentId, documentId, documentTitle: "PR1 Native Smoke Test", protectedDocument: false,
        pageId: mock.page.id, pageIsEmpty: true, eligible: true });
      expect(listAvailableFontsAsync).not.toHaveBeenCalled();

      const result = await preflightBridge({ type: "pr1-native-smoke-preflight", phase: "font_readiness", requestId,
        uiBuildId: bundledBuildId, expectedDocumentId: documentId, expectedPageId: mock.page.id, fixture: "minimal" });
      expect(result).toMatchObject({ type: "pr1-native-smoke-preflight-result", phase: "font_readiness", requestId,
        uiBuildId: bundledBuildId, pluginBuildId: bundledBuildId, compatible: true, smokeEnabled: true,
        expectedDocumentId: documentId, expectedPageId: mock.page.id, documentId, pageId: mock.page.id,
        fixture: "minimal", fontStatus: "available" });
      expect(listAvailableFontsAsync).toHaveBeenCalledTimes(1);
      expect(pluginMessages).toHaveLength(3);
      expect(pluginMessages.map(({ phase }) => phase)).toEqual(["protocol_probe", "eligibility", "font_readiness"]);
      expect(mock.page.children).toHaveLength(0);
      expect(mock.nodes).toHaveLength(0);

      const exportDiagnostics = (context: object) => (context as { __FW7_EXPORT_DIAGNOSTICS__?: () => string }).__FW7_EXPORT_DIAGNOSTICS__?.();
      const uiEvents = exportDiagnostics(uiContext);
      const pluginEvents = exportDiagnostics(pluginContext);
      if (uiEvents && pluginEvents) {
        const uiSnapshot = JSON.parse(uiEvents) as { snapshots: Array<{ runId: string; events: Array<Record<string, unknown>> }> };
        const pluginSnapshot = JSON.parse(pluginEvents) as { snapshots: Array<{ runId: string; events: Array<Record<string, unknown>> }> };
        const correlatedUiEvents = uiSnapshot.snapshots.find(({ runId }) => runId === requestId)?.events ?? [];
        const correlatedPluginEvents = pluginSnapshot.snapshots.find(({ runId }) => runId === requestId)?.events ?? [];
        expect(correlatedUiEvents.map(({ kind, stage, result }) => `${kind}:${stage}:${result}`)).toEqual([
          "bridge_dispatch:smoke_preflight_protocol_probe:started", "bridge_ack_received:smoke_preflight_protocol_probe:received",
          "bridge_dispatch:smoke_preflight_eligibility:started", "bridge_ack_received:smoke_preflight_eligibility:received",
          "bridge_dispatch:smoke_preflight_font_readiness:started", "bridge_ack_received:smoke_preflight_font_readiness:received",
        ]);
        expect(correlatedPluginEvents.map(({ kind, stage, operation, result }) => `${kind}:${stage}:${operation}:${result}`)).toEqual([
          "bridge_request_received:smoke_preflight_protocol_probe:pr1-native-smoke-preflight:received",
          "bridge_response_sent:smoke_preflight_protocol_probe:pr1-native-smoke-preflight-result:received",
          "bridge_request_received:smoke_preflight_eligibility:pr1-native-smoke-preflight:received",
          "bridge_response_sent:smoke_preflight_eligibility:pr1-native-smoke-preflight-result:received",
          "bridge_request_received:smoke_preflight_font_readiness:pr1-native-smoke-preflight:received",
          "native_api_call:smoke_preflight_font_readiness:list_available_fonts_async:started",
          "native_api_call:smoke_preflight_font_readiness:list_available_fonts_async:succeeded",
          "bridge_response_sent:smoke_preflight_font_readiness:pr1-native-smoke-preflight-result:received",
        ]);
      }
      sendInvalidPreflightOnce = true;
      const invalidRequestId = "pr1-preflight-error-02";
      await expect(preflightBridge({ type: "pr1-native-smoke-preflight", phase: "protocol_probe", requestId: invalidRequestId,
        uiBuildId: bundledBuildId })).rejects.toThrow(/protocol_probe request \(plugin protocol error\)/u);
      expect(pluginMessages.at(-1)).toMatchObject({ type: "protocol-error", requestId: invalidRequestId });
      expect(listAvailableFontsAsync).toHaveBeenCalledTimes(1);

      hangFontList = true;
      capturePreflightTimeouts = true;
      const hungRequestId = "pr1-preflight-font-timeout-03";
      const hungFontRequest = preflightBridge({ type: "pr1-native-smoke-preflight", phase: "font_readiness", requestId: hungRequestId,
        uiBuildId: bundledBuildId, expectedDocumentId: documentId, expectedPageId: mock.page.id, fixture: "minimal" });
      expect(preflightTimeouts).toHaveLength(1);
      preflightTimeouts[0]!();
      await expect(hungFontRequest).rejects.toThrow(/font readiness received no correlated plugin response within 4,000 ms/u);
      const hungPluginEvents = JSON.parse(exportDiagnostics(pluginContext) ?? "{}").snapshots
        .find(({ runId }: { runId: string }) => runId === hungRequestId)?.events ?? [];
      expect(hungPluginEvents.map(({ kind, stage, operation, result }: Record<string, string>) => `${kind}:${stage}:${operation}:${result}`)).toEqual([
        "bridge_request_received:smoke_preflight_font_readiness:pr1-native-smoke-preflight:received",
        "native_api_call:smoke_preflight_font_readiness:list_available_fonts_async:started",
      ]);
      const hungUiEvents = JSON.parse(exportDiagnostics(uiContext) ?? "{}").snapshots
        .find(({ runId }: { runId: string }) => runId === hungRequestId)?.events ?? [];
      expect(hungUiEvents.at(-1)).toMatchObject({ kind: "bridge_ack_received", stage: "smoke_preflight_font_readiness",
        result: "failed", reasonCode: "response_timeout" });
      const existingRoot = mock.api.createFrame() as unknown as {
        name: string; parent?: { id: string }; resize(width: number, height: number): void;
        setPluginData(key: string, value: string): void;
      };
      existingRoot.name = "Pre-existing user root";
      existingRoot.resize(120, 80);
      existingRoot.setPluginData("fad.tool.task-id.v1", "preserve-this-root");
      mock.page.appendChild(existingRoot as never);
      const ineligible = await preflightBridge({ type: "pr1-native-smoke-preflight", phase: "eligibility",
        requestId: "pr1-preflight-nonblank-04", uiBuildId: bundledBuildId, expectedDocumentId: documentId });
      expect(ineligible).toMatchObject({ phase: "eligibility", eligible: false, pageIsEmpty: false, reasonCode: "page_not_blank" });
      expect(listAvailableFontsAsync).toHaveBeenCalledTimes(2);
      expect(mock.page.children).toEqual([existingRoot]);
      expect(existingRoot.parent?.id).toBe(mock.page.id);
    },
  );

  it("re-reads the same attached root through the compiled UI/plugin bridge after transient geometry loss", async () => {
    const mock = createMockApi();
    const unrelated = mock.api.createFrame();
    unrelated.name = "Unrelated canvas layer";
    mock.page.appendChild(unrelated as never);
    const pageData = new Map<string, string>();
    Object.assign(mock.page, {
      getPluginData: (key: string) => pageData.get(key) ?? "",
      setPluginData: (key: string, value: string) => pageData.set(key, value),
    });
    const messages: Array<Record<string, unknown>> = [];
    const uiRequests: Array<Record<string, unknown>> = [];
    const events = new EventTarget();
    const pluginLog = vi.fn();
    const figma = mock.api as unknown as {
      showUI: ReturnType<typeof vi.fn>;
      ui: { onmessage?: unknown; postMessage: (message: unknown) => void };
      fileKey: string;
      currentPage: { id: string };
    };
    figma.showUI = vi.fn();
    let injectedRepairCount: number | undefined = 2;
    figma.ui = {
      onmessage: undefined,
      postMessage: (message) => {
        const reply = message as Record<string, unknown>;
        if (injectedRepairCount !== undefined && reply.type === "design-program-render-result" && reply.success === true) {
          // The renderer may combine a scroll-body fit with bounded sizing
          // convergence. The schema's old maximum of one rejected this real
          // producer shape after native attachment and ownership adoption.
          reply.geometryRepairs = injectedRepairCount;
          injectedRepairCount = undefined;
        }
        messages.push(reply);
        events.dispatchEvent(new MessageEvent("message", { data: { pluginMessage: reply } }));
      },
    };
    const context = createContext({
      figma,
      __html__: uiHtml,
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
      console: { log: pluginLog, info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    }, { codeGeneration: { strings: false, wasm: false } });
    runInContext(pluginBundle, context);
    const pluginRequest = (context as unknown as { figma: { ui: { onmessage: (message: unknown) => Promise<void> } } }).figma.ui.onmessage;

    const source = designProgramFixtures[0]!;
    const program = DesignProgramV1Schema.parse({
      ...source,
      id: "compiled-boundary",
      screens: source.screens.map((screen) => ({ ...screen, id: "screen-01" })),
    });
    const taskId = "compiled-native-task-01";
    const documentId = `${figma.fileKey}-${figma.currentPage.id.replaceAll(":", "_")}`;
    const renderUiContext = createContext({
      window: {
        addEventListener: events.addEventListener.bind(events),
        removeEventListener: events.removeEventListener.bind(events),
        setTimeout: globalThis.setTimeout.bind(globalThis),
        clearTimeout: globalThis.clearTimeout.bind(globalThis),
        setInterval: globalThis.setInterval.bind(globalThis),
        clearInterval: globalThis.clearInterval.bind(globalThis),
      },
      parent: { postMessage: ({ pluginMessage }: { pluginMessage: unknown }) => {
        uiRequests.push(pluginMessage as Record<string, unknown>);
        void pluginRequest(pluginMessage);
      } },
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
      console: { info: vi.fn(), log: vi.fn() },
      MessageEvent,
    });
    runInContext(compiledDesignProgramBridge, renderUiContext);
    const renderBridge = (renderUiContext as unknown as {
      FadCompiledDesignProgramBridge: { renderDesignProgramBridge: typeof renderDesignProgramBridgeType };
    }).FadCompiledDesignProgramBridge.renderDesignProgramBridge;
    const renderPromise = renderBridge({
      type: "design-program-render",
      requestId: "compiled-render-request-01",
      taskId,
      documentId,
      program,
    });
    const renderOutcome = await renderPromise.then(
      (response) => ({ response }),
      (error: unknown) => ({ error }),
    );
    const rendered = messages.find((message) => message.type === "design-program-render-result") as {
      success?: boolean; nativeRootNodeId?: string; rootRef?: string; screenId?: string; programFingerprint?: string;
      nativeNodeCount?: number; geometryRepairs?: number; nativeParentNodeId?: string; uiBuildId?: string; pluginBuildId?: string;
    } | undefined;
    expect(rendered).toMatchObject({ success: true, geometryRepairs: 2 });
    expect(mock.nodes.find(({ id }) => id === rendered?.nativeRootNodeId)?.parent?.id).toBe(mock.page.id);
    expect(mock.nodes.find(({ id }) => id === rendered?.nativeRootNodeId)?.getPluginData("fad.tool.task-id.v1")).toBe(taskId);
    expect("error" in renderOutcome ? renderOutcome.error : undefined,
      JSON.stringify("error" in renderOutcome ? renderOutcome.error : undefined)).toBeUndefined();
    if (!("response" in renderOutcome)) throw new Error("The compiled render bridge returned no acknowledgement.");
    expect(renderOutcome.response).toMatchObject({ success: true, geometryRepairs: 2 });
    expect(rendered, JSON.stringify({ rendered, logs: pluginLog.mock.calls })).toMatchObject({ success: true, screenId: "screen-01" });
    const originalRootId = rendered!.nativeRootNodeId!;
    expect(rendered).toMatchObject({ nativeParentNodeId: mock.page.id, uiBuildId: bundledBuildId, pluginBuildId: bundledBuildId });
    expect(uiRequests).toContainEqual(expect.objectContaining({ type: "design-program-render-ack-confirm", accepted: true,
      requestId: "compiled-render-request-01", taskId }));
    injectedRepairCount = 14;
    const invalidAckOutcome = await renderBridge({
      type: "design-program-render", requestId: "compiled-render-request-02", taskId, documentId, program,
    }).then((response) => ({ response }), (error: unknown) => ({ error }));
    expect(invalidAckOutcome).toMatchObject({ error: {
      code: "native_render_ack_invalid_with_attachment",
      attachmentEvidence: { nativeRootNodeId: originalRootId, nativeParentNodeId: mock.page.id, nativeNodeCount: rendered!.nativeNodeCount },
    } });
    expect(uiRequests).toContainEqual(expect.objectContaining({ type: "design-program-render-ack-confirm", accepted: false,
      requestId: "compiled-render-request-02", taskId }));
    const screenRootsAfterInvalidAck = mock.page.children.filter((node) => node.getPluginData("fad.multi-screen.batch-id") === program.id &&
      node.getPluginData("fad.multi-screen.screen-id") === "screen-01");
    expect(screenRootsAfterInvalidAck.map(({ id }) => id)).toEqual([originalRootId]);
    const rootsBeforeStaleBuild = mock.page.children.filter((node) => node.getPluginData("fad.multi-screen.batch-id") === program.id);
    await pluginRequest({ type: "design-program-render", requestId: "compiled-render-request-03", taskId,
      documentId, uiBuildId: "stale-ui-build", program });
    expect(messages.at(-1)).toMatchObject({ type: "design-program-render-result", requestId: "compiled-render-request-03",
      taskId, success: false, errorCode: "runtime_build_mismatch", pluginBuildId: bundledBuildId });
    expect(mock.page.children.filter((node) => node.getPluginData("fad.multi-screen.batch-id") === program.id)
      .map(({ id }) => id)).toEqual(rootsBeforeStaleBuild.map(({ id }) => id));
    const originalNodeIds = mock.nodes.map(({ id }) => id).sort();
    const textNode = mock.nodes.find((node) => node.type === "TEXT")!;
    const originalBounds = Object.getOwnPropertyDescriptor(textNode, "absoluteRenderBounds")!;
    let boundsReads = 0;
    Object.defineProperty(textNode, "absoluteRenderBounds", {
      configurable: true,
      get() {
        boundsReads++;
        return boundsReads === 1 ? null : originalBounds.get!.call(textNode);
      },
    });

    const uiContext = createContext({
      window: {
        addEventListener: events.addEventListener.bind(events),
        removeEventListener: events.removeEventListener.bind(events),
        setTimeout: globalThis.setTimeout.bind(globalThis),
        clearTimeout: globalThis.clearTimeout.bind(globalThis),
      },
      parent: {
        postMessage: ({ pluginMessage }: { pluginMessage: unknown }) => { void pluginRequest(pluginMessage); },
      },
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
      console: { info: vi.fn(), log: vi.fn() },
      MessageEvent,
    });
    runInContext(compiledTaskNativeBridge, uiContext);
    const bridge = (uiContext as unknown as {
      FadCompiledTaskNativeBridge: { taskNativeBridge: typeof taskNativeBridgeType };
    }).FadCompiledTaskNativeBridge.taskNativeBridge;
    const readback = await bridge({
      type: "task-native-inspect",
      requestId: "compiled-inspect-request-01",
      documentId,
      taskId,
      refs: [rendered!.rootRef!],
      geometry: {
        programFingerprint: rendered!.programFingerprint!,
        requireReceipt: true,
        screenId: "screen-01",
        expectedRootNodeId: originalRootId,
        expectedLayout: projectNativeLayoutExpectations(program, "screen-01"),
      },
    });

    expect(readback).toMatchObject({
      type: "task-native-inspection-result", success: true, expectedRootStatus: "present",
      geometry: { coverage: "complete", readAttempts: 2 },
    });
    expect(boundsReads).toBeGreaterThanOrEqual(2);
    expect(mock.nodes.find(({ id }) => id === originalRootId)?.parent?.id).toBe(mock.page.id);
    expect(mock.nodes.map(({ id }) => id).sort()).toEqual(originalNodeIds);
    expect(mock.page.children.filter((node) => node.getPluginData("fad.multi-screen.batch-id")).map(({ id }) => id))
      .toEqual([originalRootId]);
    expect(unrelated.parent?.id).toBe(mock.page.id);
    const nodeIdsBeforeReconcile = mock.nodes.map(({ id }) => id).sort();
    const nodePluginDataBeforeReconcile = mock.nodes.map(({ id, pluginData }) => [id, [...pluginData.entries()].sort(([left], [right]) => left.localeCompare(right))]);
    const pagePluginDataBeforeReconcile = [...pageData.entries()].sort(([left], [right]) => left.localeCompare(right));
    const toolStateBeforeReconcile = JSON.stringify([...mock.storage.entries()].sort(([left], [right]) => left.localeCompare(right)));
    const listFonts = vi.spyOn(mock.api, "listAvailableFontsAsync");
    const loadFont = vi.spyOn(mock.api, "loadFontAsync");
    const fontCallsBeforeReconcile = { list: listFonts.mock.calls.length, load: loadFont.mock.calls.length };
    const reconciliationDiagnostics: Array<{ boundary: string }> = [];
    const reconciled = await renderBridge({
      type: "design-program-render", requestId: "compiled-reconcile-request-04", taskId, documentId,
      expectedRootNodeId: originalRootId, reconcileOnly: true, program,
    }, { onDiagnostic: (diagnostic) => reconciliationDiagnostics.push(diagnostic) });
    expect(reconciled).toMatchObject({
      success: true, reconcileOnly: true, nativeRootNodeId: originalRootId, nativeParentNodeId: mock.page.id,
      uiBuildId: bundledBuildId, pluginBuildId: bundledBuildId,
    });
    expect(uiRequests).toContainEqual(expect.objectContaining({ type: "design-program-render", requestId: "compiled-reconcile-request-04",
      taskId, reconcileOnly: true }));
    expect(mock.nodes.map(({ id }) => id).sort()).toEqual(nodeIdsBeforeReconcile);
    expect(mock.nodes.map(({ id, pluginData }) => [id, [...pluginData.entries()].sort(([left], [right]) => left.localeCompare(right))]))
      .toEqual(nodePluginDataBeforeReconcile);
    expect([...pageData.entries()].sort(([left], [right]) => left.localeCompare(right))).toEqual(pagePluginDataBeforeReconcile);
    expect(JSON.stringify([...mock.storage.entries()].sort(([left], [right]) => left.localeCompare(right))))
      .toBe(toolStateBeforeReconcile);
    expect({ list: listFonts.mock.calls.length, load: loadFont.mock.calls.length }).toEqual(fontCallsBeforeReconcile);
    expect(reconciliationDiagnostics.map(({ boundary }) => boundary)).toContain("ui_reconciliation_started");
    expect(reconciliationDiagnostics.map(({ boundary }) => boundary)).toContain("ui_reconciliation_received");
    expect(reconciliationDiagnostics.map(({ boundary }) => boundary)).not.toContain("ui_ack_validated");
    expect(mock.page.children.filter((node) => node.getPluginData("fad.multi-screen.batch-id")).map(({ id }) => id))
      .toEqual([originalRootId]);
    expect(messages.filter((message) => message.type === "design-program-render-result")).toHaveLength(4);
    expect(messages.filter((message) => message.type === "task-native-inspection-result")).toHaveLength(1);
  });

  it("keeps the compiled native root across slow, late, and lost acknowledgements and Resume", async () => {
    vi.useFakeTimers();
    try {
      const mock = createMockApi();
      const pageData = new Map<string, string>();
      Object.assign(mock.page, {
        getPluginData: (key: string) => pageData.get(key) ?? "",
        setPluginData: (key: string, value: string) => pageData.set(key, value),
      });
      const events = new EventTarget();
      const pluginMessages: Array<Record<string, unknown>> = [];
      const uiLogs: unknown[][] = [];
      let delivery: { mode: "immediate" | "delayed" | "lost" | "duplicate"; delayMs?: number } = { mode: "immediate" };
      let heldResultCount = 0;
      let successfulResultCount = 0;
      let silenceProgress = false;
      const figma = mock.api as unknown as {
        showUI: ReturnType<typeof vi.fn>;
        ui: { onmessage?: unknown; postMessage: (message: unknown) => void };
        fileKey: string;
        currentPage: { id: string };
      };
      figma.showUI = vi.fn();
      const dispatchPluginMessage = (message: Record<string, unknown>) =>
        events.dispatchEvent(new MessageEvent("message", { data: { pluginMessage: message } }));
      figma.ui = {
        onmessage: undefined,
        postMessage: (message) => {
          const reply = message as Record<string, unknown>;
          pluginMessages.push(reply);
          if (silenceProgress && reply.type === "design-program-render-progress") return;
          if (reply.type === "design-program-render-result" && reply.success === true) {
            successfulResultCount++;
            const next = delivery;
            delivery = { mode: "immediate" };
            if (next.mode === "lost") return;
            if (next.mode === "duplicate") {
              dispatchPluginMessage({ ...reply, requestId: "compiled-stale-out-of-order-request" });
              dispatchPluginMessage(reply);
              dispatchPluginMessage(reply);
              return;
            }
            if (next.mode === "delayed") {
              heldResultCount++;
              setTimeout(() => dispatchPluginMessage(reply), next.delayMs ?? 0);
              return;
            }
          }
          dispatchPluginMessage(reply);
        },
      };
      const bootPluginController = () => {
        const context = createContext({
          figma, __html__: uiHtml, setTimeout, clearTimeout, setInterval, clearInterval,
          console: { log: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
        }, { codeGeneration: { strings: false, wasm: false } });
        runInContext(pluginBundle, context);
        return context;
      };
      let pluginContext = bootPluginController();
      let pluginRequest = (pluginContext as unknown as {
        figma: { ui: { onmessage: (message: unknown) => Promise<void> } };
      }).figma.ui.onmessage;

      const source = designProgramFixtures[0]!;
      const program = DesignProgramV1Schema.parse({
        ...source, id: "compiled-ack-recovery",
        screens: source.screens.map((screen) => ({ ...screen, id: "screen-01" })),
      });
      const taskId = "compiled-ack-recovery-task";
      const taskGeneration = "generation-compiled-ack-01";
      const documentId = `${figma.fileKey}-${figma.currentPage.id.replaceAll(":", "_")}`;
      const createBridge = () => {
        const context = createContext({
          window: {
            addEventListener: events.addEventListener.bind(events),
            removeEventListener: events.removeEventListener.bind(events),
            setTimeout: globalThis.setTimeout.bind(globalThis),
            clearTimeout: globalThis.clearTimeout.bind(globalThis),
          },
          parent: { postMessage: ({ pluginMessage }: { pluginMessage: unknown }) => { void pluginRequest(pluginMessage); } },
          setTimeout, clearTimeout, console: { info: (...args: unknown[]) => uiLogs.push(args), log: vi.fn() }, MessageEvent,
        });
        runInContext(compiledDesignProgramBridge, context);
        return (context as unknown as {
          FadCompiledDesignProgramBridge: { renderDesignProgramBridge: typeof renderDesignProgramBridgeType };
        }).FadCompiledDesignProgramBridge.renderDesignProgramBridge;
      };
      const renderBridge = createBridge();
      const baseRequest = {
        type: "design-program-render" as const, taskId, taskGeneration, documentId, program,
      };
      const rootFor = () => mock.page.children.find((node) =>
        node.getPluginData("fad.multi-screen.batch-id") === program.id &&
        node.getPluginData("fad.multi-screen.screen-id") === "screen-01");
      const waitForHeldResult = async (expectedCount: number) => {
        for (let attempt = 0; attempt < 1_000 && heldResultCount < expectedCount; attempt++) {
          await Promise.resolve();
          await vi.advanceTimersByTimeAsync(5);
        }
        expect(heldResultCount).toBe(expectedCount);
      };
      const waitForSuccessfulResult = async (expectedCount: number) => {
        for (let attempt = 0; attempt < 1_000 && successfulResultCount < expectedCount; attempt++) {
          await Promise.resolve();
          await vi.advanceTimersByTimeAsync(5);
        }
        expect(successfulResultCount).toBe(expectedCount);
      };
      const budgetMs = nativeRenderAckBudgetMs(program);

      // A slow response just before the bounded deadline still resolves normally.
      delivery = { mode: "delayed", delayMs: Math.max(1, budgetMs - 100) };
      const slowPromise = renderBridge({ ...baseRequest, requestId: "compiled-ack-slow-before-deadline" })
        .then((response) => ({ response }), (error: unknown) => ({ error }));
      await waitForHeldResult(1);
      await vi.advanceTimersByTimeAsync(Math.max(1, budgetMs - 100));
      const slowOutcome = await slowPromise;
      if ("error" in slowOutcome) throw new Error(JSON.stringify({ error: slowOutcome.error,
        result: pluginMessages.find((message) => message.type === "design-program-render-result"), uiLogs }));
      const slowResult = slowOutcome.response;
      expect(slowResult).toMatchObject({ success: true, screenId: "screen-01" });
      const originalRootId = slowResult.nativeRootNodeId;
      expect(rootFor()?.id).toBe(originalRootId);

      // Lost progress heartbeats are observable but do not pre-empt a legal render deadline.
      silenceProgress = true;
      delivery = { mode: "delayed", delayMs: 40_000 };
      const silentPromise = renderBridge({ ...baseRequest, requestId: "compiled-ack-silent-progress",
        expectedRootNodeId: originalRootId }).then((response) => ({ response }), (error: unknown) => ({ error }));
      await waitForHeldResult(2);
      await vi.advanceTimersByTimeAsync(40_000);
      silenceProgress = false;
      const silentOutcome = await silentPromise;
      expect(silentOutcome).toMatchObject({ response: { success: true, nativeRootNodeId: originalRootId } });
      expect(uiLogs.flat().join(" ")).toContain("progress_silence_detected");

      // An acknowledgement after the deadline is diagnostic only; Resume uses the same attached root.
      delivery = { mode: "delayed", delayMs: budgetMs + 100 };
      const latePromise = renderBridge({ ...baseRequest, requestId: "compiled-ack-after-deadline", expectedRootNodeId: originalRootId });
      const lateOutcomePromise = latePromise.then((response) => ({ response }), (error: unknown) => ({ error }));
      await waitForHeldResult(3);
      const rootBeforeControllerReload = rootFor()?.id;
      expect(rootBeforeControllerReload).toBe(originalRootId);
      pluginContext = bootPluginController();
      pluginRequest = (pluginContext as unknown as {
        figma: { ui: { onmessage: (message: unknown) => Promise<void> } };
      }).figma.ui.onmessage;
      expect(rootFor()?.id).toBe(rootBeforeControllerReload);
      await vi.advanceTimersByTimeAsync(budgetMs);
      const lateOutcome = await lateOutcomePromise;
      expect(lateOutcome).toMatchObject({ error: { code: "native_render_ack_timeout" } });
      await vi.advanceTimersByTimeAsync(200);
      expect(uiLogs.flat().join(" ")).toContain("late_ack_observed");
      expect(rootFor()?.id).toBe(originalRootId);

      // A dropped acknowledgement also leaves the root in place; the next bridge call reconciles it.
      delivery = { mode: "lost" };
      const lostPromise = renderBridge({ ...baseRequest, requestId: "compiled-ack-lost", expectedRootNodeId: originalRootId })
        .then((response) => ({ response }), (error: unknown) => ({ error }));
      await waitForSuccessfulResult(successfulResultCount + 1);
      await vi.advanceTimersByTimeAsync(budgetMs);
      expect(await lostPromise).toMatchObject({ error: { code: "native_render_ack_timeout" } });
      expect(rootFor()?.id).toBe(originalRootId);

      const resumeBridge = createBridge();
      const resumeOrdinal = successfulResultCount + 1;
      const resumePromise = resumeBridge({ ...baseRequest, requestId: "compiled-ack-resume",
        expectedRootNodeId: originalRootId });
      await waitForSuccessfulResult(resumeOrdinal);
      const resumed = await resumePromise;
      expect(resumed).toMatchObject({ success: true, nativeRootNodeId: originalRootId });
      expect(rootFor()?.id).toBe(originalRootId);
      expect(mock.page.children.filter((node) => node.getPluginData("fad.multi-screen.batch-id") === program.id))
        .toHaveLength(1);

      // Stop while an attached root is awaiting acknowledgement; the late result remains diagnostic.
      delivery = { mode: "delayed", delayMs: 100_000 };
      const stopController = new AbortController();
      const stoppedPromise = renderBridge({ ...baseRequest, requestId: "compiled-ack-stopped",
        expectedRootNodeId: originalRootId }, { signal: stopController.signal })
        .then((response) => ({ response }), (error: unknown) => ({ error }));
      await waitForHeldResult(4);
      stopController.abort();
      expect(await stoppedPromise).toMatchObject({ error: { code: "native_render_cancelled" } });
      await vi.advanceTimersByTimeAsync(100_100);
      expect(rootFor()?.id).toBe(originalRootId);

      // Exercise the compiled protocol's full supported task size range and both text directions.
      let successOrdinal = successfulResultCount;
      for (const screenCount of [1, 2, 3, 10]) {
        const sourceProgram = designProgramFixtures[screenCount % 2 === 0 ? 2 : 0]!;
        const matrixTaskId = `compiled-matrix-task-${screenCount}`;
        const batchId = `compiled-matrix-batch-${screenCount}`;
        const createdRootIds: string[] = [];
        for (let index = 0; index < screenCount; index++) {
          const screenId = `screen-${String(index + 1).padStart(2, "0")}`;
          const matrixProgram = DesignProgramV1Schema.parse({
            ...sourceProgram, id: batchId,
            screens: [{ ...sourceProgram.screens[0]!, id: screenId, order: index }],
          });
          const matrixBridge = createBridge();
          const expectedOrdinal = ++successOrdinal;
          const matrixPromise = matrixBridge({ type: "design-program-render", requestId: `compiled-matrix-${screenCount}-${index + 1}`,
            taskId: matrixTaskId, taskGeneration, documentId, program: matrixProgram });
          await waitForSuccessfulResult(expectedOrdinal);
          const matrixResult = await matrixPromise;
          expect(matrixResult).toMatchObject({ success: true, screenId });
          createdRootIds.push(matrixResult.nativeRootNodeId!);
        }
        const batchRoots = mock.page.children.filter((node) => node.getPluginData("fad.multi-screen.batch-id") === batchId);
        expect(batchRoots.map(({ id }) => id)).toEqual(createdRootIds);
        expect(new Set(createdRootIds).size).toBe(screenCount);
      }

      // Stop during font loading before root attachment; the renderer may finish late, and Resume must adopt that root.
      const fontApi = mock.api as unknown as { loadFontAsync: (font: unknown) => Promise<void> };
      const originalLoadFontAsync = fontApi.loadFontAsync;
      let releaseFontLoad!: () => void;
      const delayedFontLoad = new Promise<void>((resolve) => { releaseFontLoad = resolve; });
      fontApi.loadFontAsync = () => delayedFontLoad;
      const stoppedProgram = DesignProgramV1Schema.parse({ ...program, id: "compiled-stop-during-font-load" });
      const stoppedTaskId = "compiled-stop-font-task";
      const stopBeforeAttachment = new AbortController();
      const stoppedRenderPromise = createBridge()({ type: "design-program-render", requestId: "compiled-stop-during-font",
        taskId: stoppedTaskId, taskGeneration, documentId, program: stoppedProgram }, { signal: stopBeforeAttachment.signal })
        .then((response) => ({ response }), (error: unknown) => ({ error }));
      for (let attempt = 0; attempt < 1_000 && !pluginMessages.some((message) => message.type === "design-program-render-progress" &&
          message.requestId === "compiled-stop-during-font" && message.stage === "font_load_started"); attempt++) {
        await Promise.resolve();
        await vi.advanceTimersByTimeAsync(1);
      }
      expect(pluginMessages.some((message) => message.type === "design-program-render-progress" &&
        message.requestId === "compiled-stop-during-font" && message.stage === "font_load_started")).toBe(true);
      expect(mock.page.children.some((node) => node.getPluginData("fad.multi-screen.batch-id") === stoppedProgram.id)).toBe(false);
      stopBeforeAttachment.abort();
      expect(await stoppedRenderPromise).toMatchObject({ error: { code: "native_render_cancelled" } });
      releaseFontLoad();
      await waitForSuccessfulResult(++successOrdinal);
      fontApi.loadFontAsync = originalLoadFontAsync;
      const stoppedRoot = mock.page.children.find((node) => node.getPluginData("fad.multi-screen.batch-id") === stoppedProgram.id);
      expect(stoppedRoot).toBeTruthy();
      const stopResumeOrdinal = ++successOrdinal;
      const stopResumePromise = createBridge()({ type: "design-program-render", requestId: "compiled-stop-font-resume",
        taskId: stoppedTaskId, taskGeneration, documentId, program: stoppedProgram, expectedRootNodeId: stoppedRoot!.id });
      await waitForSuccessfulResult(stopResumeOrdinal);
      const stopResume = await stopResumePromise;
      expect(stopResume).toMatchObject({ success: true, nativeRootNodeId: stoppedRoot!.id });
      expect(mock.page.children.filter((node) => node.getPluginData("fad.multi-screen.batch-id") === stoppedProgram.id))
        .toHaveLength(1);

      // Duplicate and out-of-order receipts cannot change the one committed root.
      delivery = { mode: "duplicate" };
      const duplicatePromise = createBridge()({ ...baseRequest, requestId: "compiled-ack-duplicate" });
      await waitForSuccessfulResult(++successOrdinal);
      expect(await duplicatePromise).toMatchObject({ success: true, nativeRootNodeId: originalRootId });
      expect(rootFor()?.id).toBe(originalRootId);
      const timeoutEvents = uiLogs.flat().filter((entry) => typeof entry === "string").join("\n");
      expect(timeoutEvents).toContain("ack_timeout");
      expect(timeoutEvents).toContain("late_ack_observed");
      expect(timeoutEvents).toContain("out_of_order_response_ignored");
      expect(timeoutEvents).not.toContain("progress_rejected");
      expect(pluginMessages.filter((message) => message.type === "design-program-render-result" && message.success === true))
        .toHaveLength(successfulResultCount);
      expect(pluginMessages.filter((message) => message.type === "design-program-render-progress").length).toBeGreaterThan(0);
    } finally {
      vi.clearAllTimers();
      vi.useRealTimers();
    }
  }, 30_000);

  it("executes the built plugin and verifies checkpoint receipts across a controller reload", async () => {
    const page = {
      id: "page-1",
      name: "Page 1",
      selection: [],
      children: [],
      findAll: () => [],
      getPluginData: () => "",
      setPluginData: vi.fn(),
      on: vi.fn(),
    };
    const root = {
      id: "file-1",
      children: [page],
      getPluginData: () => "",
      setPluginData: vi.fn(),
    };
    const storage = new Map<string, string>();
    const figma = {
      showUI: vi.fn(),
      ui: { onmessage: undefined as unknown, postMessage: vi.fn() },
      currentPage: page,
      root,
      fileKey: "file-1",
      mode: "default",
      editorType: "figma",
      on: vi.fn(),
      clientStorage: {
        getAsync: vi.fn(async (key: string) => {
          const value = storage.get(key);
          return value === undefined ? undefined : JSON.parse(value);
        }),
        setAsync: vi.fn(async (key: string, value: unknown) => {
          storage.set(key, JSON.stringify(value));
        }),
        deleteAsync: vi.fn(async (key: string) => { storage.delete(key); }),
        keysAsync: vi.fn(async () => []),
      },
    };
    const sandbox = {
      figma,
      Intl: undefined,
      setTimeout,
      clearTimeout,
      console: { log: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    };
    const boot = (bundle = pluginBundle) => {
      const context = createContext({ ...sandbox }, { codeGeneration: { strings: false, wasm: false } });
      expect(runInContext("typeof Intl", context)).toBe("undefined");
      // Exercise a sandbox whose collation differs from the UI's. A persisted
      // fingerprint must be independent of either process's locale ordering.
      runInContext(`String.prototype.localeCompare = function (other) {
        const left = String(this), right = String(other);
        return left < right ? 1 : left > right ? -1 : 0;
      };
      // Exercise a sandbox with a divergent unsigned BigInt result. The bridge's
      // stable checkpoint hash uses 32-bit operations and remains unaffected.
      const originalAsUintN = BigInt.asUintN;
      BigInt.asUintN = (bits, value) => originalAsUintN(bits, value) ^ 1n;`, context);
      runInContext(bundle, context);
    };

    expect(boot).not.toThrow();
    expect(figma.showUI).toHaveBeenCalledOnce();
    expect(figma.showUI.mock.calls[0]?.[0]).toBe(uiHtml);
    expect(typeof figma.ui.onmessage).toBe("function");
    const request = (message: unknown) =>
      (figma.ui.onmessage as (value: unknown) => Promise<void>)(message);
    const result = () => figma.ui.postMessage.mock.lastCall?.[0];
    const handshake = (requestId: string, buildId: string) => request({
      type: "plugin-runtime-handshake", requestId, protocolVersion: 1, buildId,
    });
    if (process.env.FAD_PREVIOUS_ARTIFACTS) {
      const previousUi = readFileSync(`${process.env.FAD_PREVIOUS_ARTIFACTS}/ui.html`, "utf8");
      const previousPlugin = readFileSync(`${process.env.FAD_PREVIOUS_ARTIFACTS}/plugin.js`, "utf8");
      const previousId = previousUi.match(/git-[a-f0-9]{12}-[a-f0-9]{64}/u)?.[0];
      expect(previousId).toBeTruthy();
      expect(previousId).not.toBe(bundledBuildId);
      boot(previousPlugin);
      expect(figma.showUI.mock.lastCall?.[0]).toBe(previousUi);
      await handshake("vm-current-ui-old-controller", bundledBuildId);
      expect(result()).toMatchObject({ compatible: false, uiBuildId: bundledBuildId, pluginBuildId: previousId });
      await request({ type: "chat-task-load", requestId: "vm-real-mixed-bundles" });
      expect(result()).toMatchObject({ success: false, errorCode: "checkpoint_build_mismatch" });
      boot();
      await handshake("vm-old-ui-current-controller", previousId!);
      expect(result()).toMatchObject({ compatible: false, uiBuildId: previousId, pluginBuildId: bundledBuildId });
      expect(figma.clientStorage.setAsync).not.toHaveBeenCalled();
    }
    await request({
      type: "design-context-read", requestId: "vm-context-01", feature: FW2_FEATURE,
      taskId: "task-vm-01", documentId: "file-1-page-1", intent: "create",
      prompt: "Create a screen. Use the selection as design context.", scope: "selection",
    });
    expect(result()).toMatchObject(process.env.VITE_FW2_CONTEXT === FW2_FEATURE
      ? { success: true, snapshot: { nodes: [], resources: [], scope: "selection" } }
      : { success: false, code: "UNSUPPORTED" });
    expect(page.setPluginData).not.toHaveBeenCalled();
    expect(root.setPluginData).not.toHaveBeenCalled();
    expect(storage.size).toBe(0);
    await handshake("vm-runtime-stale", "stale-ui-build");
    expect(result()).toMatchObject({ type: "plugin-runtime-handshake-result", compatible: false, uiBuildId: "stale-ui-build", pluginBuildId: bundledBuildId });
    await request({ type: "chat-task-load", requestId: "vm-no-handshake", documentId: "file-1-page-1" });
    expect(result()).toMatchObject({ success: false, errorCode: "checkpoint_build_mismatch" });
    await handshake("vm-runtime-current", bundledBuildId);
    expect(result()).toMatchObject({ type: "plugin-runtime-handshake-result", compatible: true, uiBuildId: bundledBuildId, pluginBuildId: bundledBuildId });
    const task = ChatTaskSchema.parse({
      version: 1,
      id: "task-vm-01",
      documentId: "file-1-page-1",
      executionRoute: "universal-design-v1",
      prompt: "Storage fixture",
      context: [],
      stages: [],
      ledger: [],
      pending: [],
      recent: [],
      starts: [],
      rounds: 0,
      status: "ready",
      text: "",
      targetName: undefined,
    });
    const scope = { documentId: task.documentId, chatId: "chat-vm-01" };
    const revision = checkpointRevision(checkpointJson(task));
    await request({ type: "chat-task-save", requestId: "vm-save-01", ...scope, task, revision });
    expect(result()).toMatchObject({ success: true, revision });
    expect(result()).not.toHaveProperty("task");

    // setAsync can resolve before the expected value is observable.
    figma.clientStorage.setAsync.mockImplementationOnce(async () => undefined);
    const stale = { ...task, text: "stale-write fixture" };
    await request({
      type: "chat-task-save",
      requestId: "vm-save-02",
      ...scope,
      task: stale,
      revision: checkpointRevision(checkpointJson(stale)),
    });
    expect(result()).toMatchObject({ success: false, errorCode: "checkpoint_read_unconfirmed" });
    await request({ type: "chat-task-save", requestId: "vm-save-invalid", ...scope, task: {} });
    expect(result()).toMatchObject({
      success: false,
      errorCode: "checkpoint_protocol_error",
      requestId: "vm-save-invalid",
    });

    boot();
    await handshake("vm-runtime-reload", bundledBuildId);
    await request({
      type: "chat-task-load",
      requestId: "vm-confirm-01",
      ...scope,
      confirm: revision,
    });
    expect(result()).toMatchObject({ success: true, revision });
    expect(result()).not.toHaveProperty("task");
    await request({ type: "chat-task-load", requestId: "vm-load-01", ...scope });
    expect(result()).toMatchObject({ success: true, task: { id: task.id }, revision });

    const names = ["Shop Browse", "Product Detail"];
    const prompt = "create 2 screen for online shop";
    const planned = parseProjectPlanDraft({
      productPurpose: "Help shoppers browse and evaluate products.",
      projectNarrative: "Show a catalog and a product detail view.",
      audience: "Online shoppers",
      primaryUserGoals: ["Browse products", "Review details"],
      capabilities: [], keyEntities: [], domainTags: ["shop"],
      platform: "mobile", locale: "en-US", direction: "ltr", screenCount: 2,
      styleDirection: "Clear product hierarchy", contentDensity: "medium",
      contentSamplePolicy: "clearly-illustrative", accessibilityMinimums: [],
      componentOpportunities: [], designConstraints: [], knownFacts: [], assumptions: [], nonGoals: [],
      screens: names.map((name, order) => ({
        name, order, role: order ? "details" : "catalog", purpose: name, source: "inferred",
        primaryTask: name, entryState: "Arrive at view", exitState: "Finish reviewing",
        regions: [{ name: "Main", semanticRole: "main", content: "Editable product content", priority: 1 }],
        dataRelationships: [], responsiveConstraints: [], accessibilityNotes: [], entityRefs: [],
        actions: [], states: [], navigationOrders: [], dependencyOrders: [], scroll: "none",
      })),
    }, { taskId: task.id, requestedScreenCount: 2 });
    if (!planned.success) throw new Error("Expected a valid two-screen project plan fixture.");
    const model = "account-visible-model";
    const manifest = {
      version: 1, taskId: task.id, engineRoute: "universal-design-v1", modelSlug: model,
      planFingerprint: planned.fingerprint, designProgramVersion: planned.plan.designProgramVersion,
      platform: planned.plan.platform, locale: planned.plan.locale, direction: planned.plan.direction,
      screens: planned.plan.screens.map(({ screenId, order, name, role, dependencies }) => ({ screenId, order, name, role, dependencies })),
      skills: [], capabilities: planned.plan.capabilityFlags,
      layoutCapabilities: ["auto-layout", "fill-and-hug-sizing", "bounded-wrap", "vertical-scroll", "native-components", "editable-text"],
    };
    expect(planned.fingerprint).toBe(`ppv1-${savedFingerprint(planned.plan)}`);
    expect(universalJobManifestFingerprint(manifest)).toBe(`ujm1-${savedFingerprint(manifest)}`);
    const unicodeManifest = { ...manifest, screens: [{ ...manifest.screens[0]!, name: "صفحهٔ اول 🛍️" }] };
    expect(universalJobManifestFingerprint(unicodeManifest)).toBe(`ujm1-${savedFingerprint(unicodeManifest)}`);
    const shop = ChatTaskSchema.parse({
      ...task, ...scope, model, prompt, intent: "create", status: "running", lifecycle: "UNIVERSAL_COMPOSING",
      projectPlan: planned.plan, projectPlanFingerprint: planned.fingerprint,
      universalManifest: { ...manifest, fingerprint: universalJobManifestFingerprint(manifest) },
      stages: names.map((title) => ({ title, completed: false, operations: 0, rounds: 0 })),
      universalScreens: planned.plan.screens.map(({ screenId }) => ({ screenId, status: "pending" })),
    });
    const shopRevision = checkpointRevision(checkpointJson(shop));
    const events = new EventTarget();
    const sent: unknown[] = [];
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const routeToPlugin = (pluginMessage: unknown) => {
      const copy = structuredClone(pluginMessage) as { type?: string };
      sent.push(copy);
      void request(copy).then(() => {
        events.dispatchEvent(new MessageEvent("message", { data: { pluginMessage: structuredClone(result()) } }));
      });
    };
    vi.stubGlobal("window", {
      __fadBuildId: bundledBuildId,
      addEventListener: events.addEventListener.bind(events),
      removeEventListener: events.removeEventListener.bind(events),
      setTimeout: globalThis.setTimeout.bind(globalThis), clearTimeout: globalThis.clearTimeout.bind(globalThis),
    });
    vi.stubGlobal("parent", {
      postMessage: ({ pluginMessage }: { pluginMessage: unknown }) => routeToPlugin(pluginMessage),
    });
    const uiContext = createContext({
      window: {
        __fadBuildId: bundledBuildId,
        addEventListener: events.addEventListener.bind(events),
        removeEventListener: events.removeEventListener.bind(events),
        setTimeout: globalThis.setTimeout.bind(globalThis),
        clearTimeout: globalThis.clearTimeout.bind(globalThis),
      },
      parent: { postMessage: ({ pluginMessage }: { pluginMessage: unknown }) => routeToPlugin(pluginMessage) },
      setTimeout,
      clearTimeout,
      console: { info: vi.fn(), log: vi.fn() },
      performance: globalThis.performance,
      MessageEvent,
    });
    runInContext(compiledUiBridge, uiContext);
    const uiBridge = (uiContext as unknown as { FadCompiledUiBridge: { chatTaskBridge: typeof chatTaskBridgeType } }).FadCompiledUiBridge.chatTaskBridge;
    try {
      const emittedUiWindow = uiContext.window as unknown as { __fadBuildId: string };
      const emittedUiBuildId = emittedUiWindow.__fadBuildId;
      const firstMismatchDispatch = sent.length;
      emittedUiWindow.__fadBuildId = "deliberately-stale-ui-build";
      await expect(uiBridge({
        type: "chat-task-load",
        requestId: "vm-compiled-stale-load",
        ...scope,
      })).rejects.toMatchObject({ code: "checkpoint_build_mismatch" });
      expect(sent.slice(firstMismatchDispatch).map((message) => (message as { type: string }).type))
        .toEqual(["plugin-runtime-handshake"]);
      emittedUiWindow.__fadBuildId = emittedUiBuildId;

      await expect(uiBridge({ type: "chat-task-save", requestId: "vm-shop-save", ...scope, task: shop }))
        .resolves.toMatchObject({ success: true, revision: shopRevision });
      const sentSave = sent.find((message) => Boolean(
        message && typeof message === "object" && "type" in message && message.type === "chat-task-save",
      ));
      expect(sentSave).toMatchObject({ type: "chat-task-save", ...scope, taskJson: checkpointJson(shop), revision: shopRevision });
      expect(sentSave).not.toHaveProperty("task");
      expect((sentSave as { taskJson: string }).taskJson).not.toContain('"targetName"');
      expect((sentSave as { revision: { bytes: number } }).revision.bytes)
        .toBe(new TextEncoder().encode((sentSave as { taskJson: string }).taskJson).byteLength);

      const durable = [...storage.entries()];
      const writes = figma.clientStorage.setAsync.mock.calls.length;
      const secret = "fixture-private-content-must-not-be-logged";
      const malformed = { ...shop, prompt: secret, projectPlan: { ...planned.plan, viewport: { ...planned.plan.viewport, width: 401 } } };
      const badJson = checkpointJson(malformed);
      const truncated = badJson.slice(0, -1);
      await request({ type: "chat-task-save", requestId: "vm-shop-truncated", ...scope, taskJson: truncated, revision: checkpointRevision(truncated) });
      expect(result()).toMatchObject({ success: false, errorCode: "checkpoint_protocol_error" });
      await request({ type: "chat-task-save", requestId: "vm-shop-invalid", ...scope, taskJson: badJson, revision: checkpointRevision(badJson) });
      expect(result()).toMatchObject({ success: false, errorCode: "checkpoint_protocol_error" });
      expect(result()).toHaveProperty("error", expect.stringContaining("chat-task-save during schema validation"));
      expect(result()).toHaveProperty("error", expect.stringContaining("task.projectPlan.viewport.width"));
      expect(result()).toHaveProperty("error", expect.not.stringContaining(secret));
      const diagnostics = sandbox.console.log.mock.calls.flat().join(" ");
      expect(diagnostics).toContain('"event":"rejected"');
      expect(diagnostics).toContain('"phase":"json"');
      expect(diagnostics).toContain('"phase":"schema"');
      expect(diagnostics).toContain("task.projectPlan.viewport.width");
      expect(diagnostics).not.toContain(secret);
      await request({ type: "chat-task-save", requestId: "vm-shop-revision", ...scope, taskJson: checkpointJson(shop), revision: { ...shopRevision, bytes: shopRevision.bytes + 1 } });
      expect(result()).toMatchObject({ success: false, errorCode: "checkpoint_revision_mismatch" });
      const badManifest = checkpointJson({ ...shop, universalManifest: { ...shop.universalManifest, modelSlug: "different-model" } });
      await request({ type: "chat-task-save", requestId: "vm-shop-manifest", ...scope, taskJson: badManifest, revision: checkpointRevision(badManifest) });
      expect(result()).toMatchObject({ success: false, errorCode: "checkpoint_protocol_error", error: expect.stringContaining("task.universalManifest.fingerprint") });
      expect(figma.clientStorage.setAsync).toHaveBeenCalledTimes(writes);
      expect([...storage.entries()]).toEqual(durable);

      boot();
      await expect(uiBridge({ type: "chat-task-load", requestId: "vm-shop-restart", ...scope }))
        .rejects.toMatchObject({ code: "checkpoint_build_mismatch" });
      const afterRejectedLoad = sent.length;
      const confirmation = await uiBridge({ type: "chat-task-load", requestId: "vm-shop-confirm", ...scope, confirm: shopRevision });
      expect(sent.slice(afterRejectedLoad).map((message) => (message as { type: string }).type))
        .toEqual(["plugin-runtime-handshake", "chat-task-load"]);
      expect(confirmation).toMatchObject({ success: true, revision: shopRevision });
      expect(confirmation).not.toHaveProperty("task");
      const recovery = await uiBridge({ type: "chat-task-load", requestId: "vm-shop-recovery", ...scope });
      expect(recovery).toMatchObject({ success: true, revision: shopRevision, task: { id: task.id, stages: names.map((title) => ({ title, completed: false })) } });
      expect(recovery.task?.universalScreens?.map(({ screenId, nativeRootNodeId }) => [screenId, nativeRootNodeId]))
        .toEqual([["screen-01", undefined], ["screen-02", undefined]]);
      expect(figma.clientStorage.deleteAsync).not.toHaveBeenCalled();

      const historyRecord = {
        id: scope.chatId,
        title: "Shop Browse and Product Detail",
        createdAt: 1,
        updatedAt: 2,
        taskState: "running" as const,
        messages: [],
      };
      const savedHistory = await chatHistoryBridge({
        type: "chat-history-upsert", requestId: "vm-shop-history-save",
        documentId: scope.documentId, conversation: historyRecord, activeChatId: scope.chatId,
      });
      expect(savedHistory.history?.conversations).toEqual([historyRecord]);
      const deletedHistory = await chatHistoryBridge({
        type: "chat-history-delete-all", requestId: "vm-shop-history-delete-all", documentId: scope.documentId,
      });
      expect(deletedHistory.history).toEqual({ version: 1, activeChatId: null, conversations: [] });
      expect(storage.has(`fad.chat-task.v2:${scope.documentId}:${scope.chatId}`)).toBe(false);
      expect(storage.get(`fad.chat-history.v1:${scope.documentId}`)).toBe(JSON.stringify({ version: 1, activeChatId: null, conversations: [] }));
      expect(page.children).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
      logSpy.mockRestore();
    }
  });

  it("fails promptly when an older plugin rejects the checkpoint handshake", async () => {
    vi.useFakeTimers();
    const events = new EventTarget();
    const posted: unknown[] = [];
    const context = createContext({
      window: {
        __fadBuildId: bundledBuildId,
        addEventListener: events.addEventListener.bind(events),
        removeEventListener: events.removeEventListener.bind(events),
        setTimeout: globalThis.setTimeout.bind(globalThis),
        clearTimeout: globalThis.clearTimeout.bind(globalThis),
      },
      parent: {
        postMessage: ({ pluginMessage }: { pluginMessage: { requestId: string; type: string } }) => {
          posted.push(pluginMessage);
          if (pluginMessage.type !== "plugin-runtime-handshake") return;
          events.dispatchEvent(new MessageEvent("message", {
            data: {
              pluginMessage: {
                type: "protocol-error",
                requestId: pluginMessage.requestId,
                message: "The plugin received an invalid request.",
              },
            },
          }));
        },
      },
      setTimeout,
      clearTimeout,
      console: { info: vi.fn(), log: vi.fn() },
    });
    runInContext(compiledUiBridge, context);
    const bridge = (context as unknown as {
      FadCompiledUiBridge: { chatTaskBridge: typeof chatTaskBridgeType };
    }).FadCompiledUiBridge.chatTaskBridge;
    let observed: unknown;
    const outcome = bridge({
      type: "chat-task-load",
      requestId: "stale-plugin-load-01",
      documentId: "file-1-page-1",
    }).then(
      () => { observed = "resolved"; },
      (error: unknown) => { observed = error; },
    );
    try {
      for (let index = 0; index < 6; index++) await Promise.resolve();
      expect(observed).toMatchObject({ code: "checkpoint_build_mismatch" });
      expect(posted).toHaveLength(1);
      expect(posted[0]).toMatchObject({ type: "plugin-runtime-handshake" });
      await outcome;
    } finally {
      vi.clearAllTimers();
      vi.useRealTimers();
    }
  });

  it("encodes and decodes base64 without btoa or atob", () => {
    const bytes = Uint8Array.from([0, 1, 2, 253, 254, 255]);
    const encoded = encodeBase64(bytes);

    expect(encoded).toBe("AAEC/f7/");
    expect([...embeddedImageBytes(encoded)]).toEqual([...bytes]);
    expect(brandAssetContentHash(encoded)).toBe("605157d4");
  });
});
