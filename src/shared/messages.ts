import { z } from "zod";
import { ChatTaskSchema } from "./chat-task";
import { ContextCancelSchema, ContextReadSchema, ContextResultSchema, ContextTicketSchema } from "./design-context";
import { DraftIdentitySchema, DraftManifestSchema } from "./generation-draft";
import { GenerationTransactionSchema } from "./generation-transaction";
import {
  ChatHistoryChatIdSchema,
  ChatHistoryConversationSchema,
  ChatHistoryIndexSchema,
} from "./chat-history";
import {
  FigmaToolBatchSchema,
  FigmaToolCancelSchema,
  FigmaToolPauseSchema,
  FigmaToolDeleteConsentSchema,
  FigmaToolBatchResultSchema,
  FigmaToolDeleteConsentResultSchema,
  FigmaToolProgressSchema,
  FigmaToolStateDiagnosticSchema,
} from "./figma-tools";
import { ModelIdSchema } from "./model-preference";
import { BrandKitStorageCommandSchema, BrandKitStorageResultSchema, PinnedBrandKitSchema } from "./brand-kit";
import { DesignSkillStorageCommandSchema, DesignSkillStorageResultSchema } from "./design-skill";
import { DesignProgramV1Schema } from "./design-program";
import { DesignEngineSchema } from "./design-engine-preference";
import { NATIVE_GEOMETRY_VERSION } from "./native-geometry";
import { FW4_GEOMETRY_NODE_LIMIT } from "./fw4-geometry";
import { VisualCaptureRequestV1Schema, VisualCaptureReceiptV1Schema, VisualCaptureTransportV1Schema, VisualNativeRepairRequestV1Schema, VisualNativeRepairResultV1Schema } from "./fw5-visual-qa";

const CheckpointRevisionSchema = z.object({
  hash: z.string().regex(/^[a-f0-9]{16}$/u),
  bytes: z.number().int().nonnegative(),
}).strict();

const NativeGeometryBoundsDiagnosticSchema = z.object({
  x: z.number().finite().min(-1_000_000).max(1_000_000),
  y: z.number().finite().min(-1_000_000).max(1_000_000),
  width: z.number().finite().min(0).max(1_000_000),
  height: z.number().finite().min(0).max(1_000_000),
}).strict();
const NativeGeometryLayoutDiagnosticSchema = z.object({
  horizontalSizing: z.string().regex(/^[A-Z_]{1,32}$/u),
  verticalSizing: z.string().regex(/^[A-Z_]{1,32}$/u),
  textAutoResize: z.string().regex(/^[A-Z_]{1,32}$/u).optional(),
}).strict();
export const NativeRenderGeometryFindingSchema = z.object({
  code: z.string().regex(/^[a-z0-9_.-]{1,80}$/u),
  logicalRef: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,119}$/u).optional(),
  nodeId: z.string().min(1).max(100),
  parentId: z.string().min(1).max(100).optional(),
  expectedBounds: NativeGeometryBoundsDiagnosticSchema.optional(),
  observedBounds: NativeGeometryBoundsDiagnosticSchema.optional(),
  expectedLayout: NativeGeometryLayoutDiagnosticSchema.optional(),
  observedLayout: NativeGeometryLayoutDiagnosticSchema.optional(),
}).strict();

const ChatTaskLoadMessageSchema = z
  .object({
    type: z.literal("chat-task-load"),
    requestId: z.string().min(1).max(100),
    chatId: ChatHistoryChatIdSchema.optional(),
    documentId: z.string().min(1).max(300).optional(),
    confirm: CheckpointRevisionSchema.optional(),
  })
  .strict();
const ChatTaskSaveMessageSchema = z
  .object({
    type: z.literal("chat-task-save"),
    requestId: z.string().min(1).max(100),
    documentId: z.string().min(1).max(300),
    chatId: ChatHistoryChatIdSchema.optional(),
    task: ChatTaskSchema.nullable(),
    revision: CheckpointRevisionSchema.optional(),
  })
  .strict();
export const ChatTaskJsonSaveEnvelopeSchema = ChatTaskSaveMessageSchema.omit({ task: true }).extend({
  taskJson: z.string(),
  revision: CheckpointRevisionSchema,
});
export const ChatTaskStorageMessageSchema = z.discriminatedUnion("type", [
  ChatTaskLoadMessageSchema,
  ChatTaskSaveMessageSchema,
]);

const GeometryRectSchema = z.object({
  x: z.number().finite(), y: z.number().finite(),
  width: z.number().finite(), height: z.number().finite(),
}).strict();
const NativeLayoutSnapshotSchema = z.object({
  horizontalSizing: z.string().max(30),
  verticalSizing: z.string().max(30),
  textAutoResize: z.string().max(30).optional(),
}).strict();
const NativeLayoutExpectationSchema = z.object({
  logicalRef: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,119}$/u),
  parentLogicalRef: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,119}$/u),
  horizontalSizing: z.enum(["FIXED", "HUG", "FILL"]),
  verticalSizing: z.enum(["FIXED", "HUG", "FILL"]),
  textAutoResize: z.enum(["HEIGHT", "WIDTH_AND_HEIGHT"]).optional(),
}).strict();
const NativeGeometryReportSchema = z.object({
  version: z.literal(NATIVE_GEOMETRY_VERSION),
  coverage: z.enum(["complete", "incomplete"]),
  measuredNodes: z.number().int().min(0).max(300),
  durationMs: z.number().int().nonnegative(),
  readAttempts: z.number().int().min(1).max(8).optional(),
  receipt: z.string().regex(/^v1-[a-f0-9]{1,8}$/u).optional(),
  findings: z.array(z.object({
    code: z.string().regex(/^[a-z_]{1,80}$/u),
    nodeId: z.string().min(1).max(100),
    parentId: z.string().min(1).max(100).optional(),
    logicalRef: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,119}$/u).optional(),
    expected: GeometryRectSchema.optional(),
    observed: GeometryRectSchema.optional(),
    expectedLayout: NativeLayoutSnapshotSchema.optional(),
    observedLayout: NativeLayoutSnapshotSchema.optional(),
  }).strict()).max(12),
}).strict();

const RequestSchema = z.object({
  requestId: z.string().min(1).max(100),
  json: z.string(),
});

const CountsSchema = z
  .object({
    frames: z.number().int().nonnegative(),
    texts: z.number().int().nonnegative(),
    rectangles: z.number().int().nonnegative(),
    components: z.number().int().nonnegative(),
    instances: z.number().int().nonnegative(),
    ellipses: z.number().int().nonnegative().optional(),
    vectors: z.number().int().nonnegative().optional(),
    images: z.number().int().nonnegative().optional(),
  })
  .strict();

const FontSelectionSchema = z
  .object({
    requestedFamily: z.string(),
    requestedStyle: z.string(),
    usedFamily: z.string(),
    usedStyle: z.string(),
    fellBack: z.boolean(),
  })
  .strict();

const DesignSystemReportSchema = z
  .object({
    namespace: z.string(),
    created: z.array(z.string()),
    reused: z.array(z.string()),
    updated: z.array(z.string()),
    skipped: z.array(z.string()),
    fallbacks: z.array(z.string()),
    warnings: z.array(z.string()),
  })
  .strict();

const MultiScreenPreviewScreenSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    group: z.string().optional(),
    devicePreset: z.enum(["mobile", "tablet", "desktop", "custom"]).optional(),
    width: z.number().finite().positive(),
    height: z.number().finite().positive(),
  })
  .strict();

const MultiScreenCountsSchema = z
  .object({
    totalScreens: z.number().int().nonnegative(),
    nodeCount: z.number().int().nonnegative(),
    screens: z.array(MultiScreenPreviewScreenSchema),
  })
  .strict();

const MultiScreenResultScreenSchema = MultiScreenPreviewScreenSchema.extend({
  nodeId: z.string().optional(),
  status: z.enum(["generated", "failed"]),
  frameName: z.string().optional(),
  counts: CountsSchema,
  error: z.string().optional(),
  warnings: z.array(z.string()),
}).strict();

const MultiScreenProgressSchema = z
  .object({
    type: z.literal("multi-screen-progress"),
    requestId: z.string(),
    index: z.number().int().positive(),
    total: z.number().int().positive(),
    screenId: z.string(),
    screenName: z.string(),
    status: z.enum(["started", "generated", "failed"]),
    message: z.string().optional(),
  })
  .strict();

const TaskNativeNodeSchema = z
  .object({
    id: z.string().min(1).max(100),
    parentId: z.string().min(1).max(100).optional(),
    ref: z
      .string()
      .regex(/^[A-Za-z][A-Za-z0-9._-]{0,79}$/u)
      .optional(),
    logicalRef: z.string().min(1).max(120).optional(),
    semanticRole: z.string().min(1).max(60).optional(),
    name: z.string().max(100),
    type: z.string().min(1).max(40),
    x: z.number().finite(),
    y: z.number().finite(),
    width: z.number().finite().nonnegative(),
    height: z.number().finite().nonnegative(),
    visible: z.boolean(),
    layoutMode: z.string().max(20).optional(),
    clipsContent: z.boolean().optional(),
    overflowDirection: z.enum(["NONE", "HORIZONTAL", "VERTICAL", "BOTH"]).optional(),
    itemSpacing: z.number().finite().optional(),
    padding: z
      .object({
        top: z.number().finite(),
        right: z.number().finite(),
        bottom: z.number().finite(),
        left: z.number().finite(),
      })
      .strict()
      .optional(),
    primaryAxisSizingMode: z.string().max(20).optional(),
    counterAxisSizingMode: z.string().max(20).optional(),
    layoutSizingHorizontal: z.enum(["FIXED", "HUG", "FILL"]).optional(),
    layoutSizingVertical: z.enum(["FIXED", "HUG", "FILL"]).optional(),
    textAutoResize: z.enum(["HEIGHT", "WIDTH_AND_HEIGHT"]).optional(),
    textLength: z.number().int().nonnegative().max(10_000).optional(),
    fontFamily: z.string().min(1).max(100).optional(),
    fontSize: z.number().finite().positive().max(256).optional(),
  })
  .strict();

const TaskNativeUnresolvedRefSchema = z
  .object({
    ref: z.string().regex(/^[A-Za-z][A-Za-z0-9._-]{0,79}$/u),
    status: z.enum(["missing", "stale", "ambiguous", "unavailable"]),
  })
  .strict();

const MultiScreenRenderResultSchema = z
  .object({
    type: z.literal("multi-screen-result"),
    requestId: z.string(),
    batchId: z.string(),
    batchName: z.string(),
    totalScreens: z.number().int().nonnegative(),
    generatedScreens: z.number().int().nonnegative(),
    failedScreens: z.number().int().nonnegative(),
    estimatedNodeCount: z.number().int().nonnegative(),
    createdNodeCount: z.number().int().nonnegative(),
    gap: z.number().finite().nonnegative(),
    maxRowWidth: z.number().finite().positive(),
    counts: CountsSchema,
    screens: z.array(MultiScreenResultScreenSchema),
    warnings: z.array(z.string()),
    fontSelections: z.array(FontSelectionSchema),
    designSystem: DesignSystemReportSchema.optional(),
  })
  .strict();

export const Pr1NativeSmokePreflightPhaseSchema = z.enum(["protocol_probe", "eligibility", "font_readiness"]);
export type Pr1NativeSmokePreflightPhase = z.infer<typeof Pr1NativeSmokePreflightPhaseSchema>;

export const Pr1NativeSmokePreflightRequestSchema = z.object({
  type: z.literal("pr1-native-smoke-preflight"),
  phase: Pr1NativeSmokePreflightPhaseSchema,
  requestId: z.string().regex(/^[A-Za-z0-9_-]{8,100}$/u),
  uiBuildId: z.string().min(1).max(100),
  expectedDocumentId: z.string().min(1).max(300).optional(),
  expectedPageId: z.string().min(1).max(200).optional(),
  fixture: z.enum(["minimal", "persian-dashboard"]).optional(),
}).strict().superRefine((request, context) => {
  const issue = (path: string, message: string) => context.addIssue({ code: "custom", path: [path], message });
  if (request.phase === "protocol_probe" &&
      (request.expectedDocumentId !== undefined || request.expectedPageId !== undefined || request.fixture !== undefined))
    issue("phase", "The protocol probe must not carry document or fixture data.");
  if (request.phase === "eligibility" &&
      (!request.expectedDocumentId || request.expectedPageId !== undefined || request.fixture !== undefined))
    issue("phase", "Eligibility requires only the UI's expected document identity.");
  if (request.phase === "font_readiness" &&
      (!request.expectedDocumentId || !request.expectedPageId || !request.fixture))
    issue("phase", "Font readiness requires the fixed fixture and its eligible document/page identity.");
});

export type Pr1NativeSmokePreflightRequest =
  | { type: "pr1-native-smoke-preflight"; phase: "protocol_probe"; requestId: string; uiBuildId: string }
  | { type: "pr1-native-smoke-preflight"; phase: "eligibility"; requestId: string; uiBuildId: string; expectedDocumentId: string }
  | { type: "pr1-native-smoke-preflight"; phase: "font_readiness"; requestId: string; uiBuildId: string; expectedDocumentId: string; expectedPageId: string; fixture: "minimal" | "persian-dashboard" };

export const UIToPluginSchema = z.discriminatedUnion("type", [
  Pr1NativeSmokePreflightRequestSchema,
  z.object({
    type: z.literal("plugin-runtime-handshake"),
    requestId: z.string().min(1).max(100),
    protocolVersion: z.literal(1),
    buildId: z.string().min(1).max(100),
  }).strict(),
  ContextReadSchema,
  ContextCancelSchema,
  z
    .object({
      type: z.literal("design-skills-storage"),
      requestId: z.string().min(1).max(100),
      command: DesignSkillStorageCommandSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("brand-kit-storage"),
      requestId: z.string().min(1).max(100),
      command: BrandKitStorageCommandSchema,
    })
    .strict(),
  ChatTaskLoadMessageSchema,
  ChatTaskSaveMessageSchema,
  z.object({
    type: z.literal("design-program-render-ack-confirm"),
    requestId: z.string().regex(/^[A-Za-z0-9_-]{8,100}$/u),
    taskId: z.string().regex(/^[A-Za-z0-9_-]{8,60}$/u),
    taskGeneration: z.string().min(1).max(120).optional(),
    screenId: z.string().regex(/^screen-(?:0[1-9]|10)$/u),
    uiBuildId: z.string().min(1).max(100),
    pluginBuildId: z.string().min(1).max(100),
    accepted: z.boolean(),
    receiptId: z.string().regex(/^nrr-[a-f0-9]{16}$/u).optional(),
  }).strict(),
  z
    .object({
      type: z.literal("design-program-render"),
      requestId: z.string().regex(/^[A-Za-z0-9_-]{8,100}$/u),
      taskId: z.string().regex(/^[A-Za-z0-9_-]{8,60}$/u),
      taskGeneration: z.string().min(1).max(120).optional(),
      documentId: z.string().min(1).max(300),
      uiBuildId: z.string().min(1).max(100).optional(),
      brandKit: PinnedBrandKitSchema.optional(),
      expectedRootNodeId: z.string().min(1).max(100).optional(),
      reconcileOnly: z.literal(true).optional(),
      pr1NativeSmokeAuthorization: z.object({
        version: z.literal("pr1-native-smoke-v1"),
        fixture: z.enum(["minimal", "persian-dashboard"]),
        fixtureDigest: z.string().regex(/^pr1v1-[a-f0-9]{16}$/u),
        expectedPageId: z.string().min(1).max(200),
        disposableFileConfirmed: z.literal(true),
      }).strict().optional(),
      contextTicket: ContextTicketSchema.optional(),
      program: DesignProgramV1Schema,
    })
    .strict()
    .superRefine((request, context) => {
      if (request.reconcileOnly && request.pr1NativeSmokeAuthorization)
        context.addIssue({ code: "custom", path: ["reconcileOnly"], message: "PR-1 smoke fixtures do not use Universal recovery reconciliation." });
      if (request.program.screens.length !== 1)
        context.addIssue({ code: "custom", path: ["program", "screens"], message: "Chat renders one checkpointed screen per native request." });
    }),
  z
    .object({
      type: z.literal("task-native-inspect"),
      requestId: z.string().min(1).max(100),
      documentId: z.string().min(1).max(300),
      taskId: z.string().regex(/^[A-Za-z0-9_-]{8,60}$/u),
      taskGeneration: z.string().min(1).max(120).optional(),
      refs: z.array(z.string().regex(/^[A-Za-z][A-Za-z0-9._-]{0,79}$/u)).max(500),
      geometry: z.object({
        programFingerprint: z.string().regex(/^dpv1-[a-f0-9]{16}$/u),
        requireReceipt: z.boolean(),
        screenId: z.string().regex(/^screen-(?:0[1-9]|10)$/u).optional(),
        expectedRootNodeId: z.string().min(1).max(100).optional(),
        expectedParentNodeId: z.string().min(1).max(200).optional(),
        expectedLayout: z.array(NativeLayoutExpectationSchema).max(FW4_GEOMETRY_NODE_LIMIT).optional(),
      }).strict().superRefine((geometry, context) => {
        const refs = geometry.expectedLayout?.map(({ logicalRef }) => logicalRef) ?? [];
        if (new Set(refs).size !== refs.length)
          context.addIssue({ code: "custom", path: ["expectedLayout"], message: "Native layout expectations must have unique logical references." });
      }).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("task-native-focus"),
      requestId: z.string().min(1).max(100),
      documentId: z.string().min(1).max(300),
      taskId: z.string().regex(/^[A-Za-z0-9_-]{8,60}$/u),
      nodeIds: z.array(z.string().min(1).max(100)).min(1).max(20),
      mode: z.enum(["select", "zoom"]),
    })
    .strict(),
  z.object({
    type: z.literal("task-native-visual-capture"),
    requestId: z.string().regex(/^[A-Za-z0-9_-]{8,100}$/u),
    rootRef: z.string().regex(/^[A-Za-z][A-Za-z0-9._-]{0,79}$/u),
    visualCapture: VisualCaptureRequestV1Schema,
    expectedLayout: z.array(NativeLayoutExpectationSchema).max(FW4_GEOMETRY_NODE_LIMIT).optional(),
  }).strict().superRefine((request, context) => {
    if (request.requestId !== request.visualCapture.captureNonce)
      context.addIssue({ code: "custom", path: ["visualCapture", "captureNonce"], message: "Capture nonce must equal its bridge request identity." });
    const refs = request.expectedLayout?.map(({ logicalRef }) => logicalRef) ?? [];
    if (new Set(refs).size !== refs.length)
      context.addIssue({ code: "custom", path: ["expectedLayout"], message: "Capture layout expectations must have unique logical references." });
  }),
  z.object({
    type: z.literal("task-native-visual-capture-cancel"),
    requestId: z.string().regex(/^[A-Za-z0-9_-]{8,100}$/u),
    taskId: z.string().regex(/^[A-Za-z0-9_-]{8,60}$/u),
    captureNonce: z.string().regex(/^[A-Za-z0-9_-]{8,100}$/u),
  }).strict().superRefine((request, context) => {
    if (request.requestId !== request.captureNonce)
      context.addIssue({ code: "custom", path: ["captureNonce"], message: "Capture cancellation must match the bridge request identity." });
  }),
  z.object({
    type: z.literal("task-native-visual-repair"),
    request: VisualNativeRepairRequestV1Schema,
  }).strict().superRefine((message, context) => {
    if (message.request.requestId !== message.request.proposal.proposalId)
      context.addIssue({ code: "custom", path: ["request", "requestId"], message: "Repair request identity must match its proposal." });
  }),
  z.object({
    type: z.literal("task-native-visual-repair-cancel"),
    requestId: z.string().regex(/^[A-Za-z0-9_-]{8,100}$/u),
    taskId: z.string().regex(/^[A-Za-z0-9_-]{8,60}$/u),
  }).strict(),
  z
    .object({ type: z.literal("chat-history-load"), requestId: z.string().min(1).max(100) })
    .strict(),
  z
    .object({
      type: z.literal("chat-history-upsert"),
      requestId: z.string().min(1).max(100),
      documentId: z.string().min(1).max(300),
      conversation: ChatHistoryConversationSchema,
      activeChatId: ChatHistoryChatIdSchema.nullable().optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("chat-history-delete"),
      requestId: z.string().min(1).max(100),
      documentId: z.string().min(1).max(300),
      chatId: ChatHistoryChatIdSchema,
    })
    .strict(),
  z.object({
    type: z.literal("chat-history-delete-all"),
    requestId: z.string().min(1).max(100),
    documentId: z.string().min(1).max(300),
  }).strict(),
  FigmaToolBatchSchema,
  FigmaToolCancelSchema,
  FigmaToolPauseSchema,
  FigmaToolDeleteConsentSchema,
  z
    .object({
      type: z.literal("generation-select"),
      requestId: z.string().max(100),
      generationId: DraftIdentitySchema,
      screenId: z
        .string()
        .regex(/^[a-z0-9][a-z0-9._-]{0,79}$/u)
        .optional(),
      sectionId: z.enum(["identity", "primary", "supporting"]).optional(),
    })
    .strict(),
  z.object({ type: z.literal("generation-context"), requestId: z.string().max(100) }).strict(),
  z
    .object({
      type: z.literal("generation-remember"),
      requestId: z.string().max(100),
      generationId: DraftIdentitySchema.nullable(),
    })
    .strict(),
  z
    .object({
      type: z.literal("generation-prepare"),
      requestId: z.string().max(100),
      manifest: DraftManifestSchema,
      screenIds: z
        .array(z.string().regex(/^[a-z0-9][a-z0-9._-]{0,79}$/u))
        .min(1)
        .max(400),
      focusInitial: z.boolean(),
    })
    .strict(),
  z
    .object({
      type: z.literal("generation-render"),
      requestId: z.string().max(100),
      manifest: DraftManifestSchema,
      design: z.unknown(),
    })
    .strict(),
  z
    .object({
      type: z.literal("generation-verify"),
      requestId: z.string().max(100),
      manifest: DraftManifestSchema,
      design: z.unknown(),
    })
    .strict(),
  z
    .object({
      type: z.literal("generation-apply-section"),
      requestId: z.string().max(100),
      manifest: DraftManifestSchema,
      transaction: GenerationTransactionSchema,
      design: z.unknown(),
    })
    .strict(),
  z.object({ type: z.literal("load-companion-restore-ticket") }).strict(),
  z
    .object({
      type: z.literal("save-companion-restore-ticket"),
      requestId: z.string().min(1).max(100),
      ticket: z
        .string()
        .regex(/^FADP1T:[A-Za-z0-9+/]+=*$/u)
        .max(12_000)
        .nullable(),
    })
    .strict(),
  z
    .object({ type: z.literal("load-model-preference"), requestId: z.string().min(1).max(100) })
    .strict(),
  z
    .object({
      type: z.literal("save-model-preference"),
      requestId: z.string().min(1).max(100),
      selectedModel: ModelIdSchema,
    })
    .strict(),
  z.object({ type: z.literal("load-design-engine-preference"), requestId: z.string().min(1).max(100) }).strict(),
  z
    .object({
      type: z.literal("save-design-engine-preference"),
      requestId: z.string().min(1).max(100),
      selectedEngine: DesignEngineSchema,
    })
    .strict(),
  RequestSchema.extend({ type: z.literal("validate") }).strict(),
  RequestSchema.extend({ type: z.literal("generate") }).strict(),
  RequestSchema.extend({
    type: z.literal("generate-multi-screen"),
    gap: z.number().finite().min(0).max(1_000).default(120),
    maxRowWidth: z.number().finite().min(390).max(20_000).default(6_000),
  }).strict(),
  RequestSchema.extend({
    type: z.literal("apply-design-system"),
    updateOwned: z.boolean().default(false),
  }).strict(),
]);

/** Whitelisted evidence that may be checkpointed after an invalid render ACK. */
export const NativeRenderAttachmentEvidenceSchema = z.object({
  requestId: z.string().regex(/^[A-Za-z0-9_-]{8,100}$/u),
  taskId: z.string().regex(/^[A-Za-z0-9_-]{8,60}$/u),
  taskGeneration: z.string().min(1).max(120).optional(),
  screenId: z.string().regex(/^screen-(?:0[1-9]|10)$/u),
  rootRef: z.string().regex(/^[A-Za-z][A-Za-z0-9._-]{0,79}$/u),
  nativeRootNodeId: z.string().min(1).max(100),
  nativeParentNodeId: z.string().min(1).max(100),
  nativeBatchId: z.string().regex(/^[A-Za-z0-9_-]{8,100}$/u),
  programFingerprint: z.string().regex(/^dpv1-[a-f0-9]{16}$/u),
  uiBuildId: z.string().min(1).max(100),
  pluginBuildId: z.string().min(1).max(100),
  adoptionOperationIds: z.array(z.string().regex(/^[A-Za-z0-9_-]{8,100}$/u)).min(1).max(200),
  nativeNodeCount: z.number().int().min(1).max(200),
}).strict().superRefine((evidence, context) => {
  if (evidence.adoptionOperationIds.length !== evidence.nativeNodeCount)
    context.addIssue({ code: "custom", path: ["adoptionOperationIds"], message: "The adoption receipt does not cover the complete native subtree." });
});
export type NativeRenderAttachmentEvidence = z.infer<typeof NativeRenderAttachmentEvidenceSchema>;

export const Pr1NativeSmokePreflightResultSchema = z.object({
  type: z.literal("pr1-native-smoke-preflight-result"),
  phase: Pr1NativeSmokePreflightPhaseSchema,
  requestId: z.string().regex(/^[A-Za-z0-9_-]{8,100}$/u),
  uiBuildId: z.string().min(1).max(100),
  pluginBuildId: z.string().min(1).max(100),
  compatible: z.boolean(),
  smokeEnabled: z.boolean(),
  expectedDocumentId: z.string().min(1).max(300).optional(),
  expectedPageId: z.string().min(1).max(200).optional(),
  documentId: z.string().min(1).max(300).optional(),
  documentTitle: z.string().max(160).optional(),
  pageId: z.string().min(1).max(200).optional(),
  pageName: z.string().max(160).optional(),
  protectedDocument: z.boolean().optional(),
  pageIsEmpty: z.boolean().optional(),
  eligible: z.boolean().optional(),
  fixture: z.enum(["minimal", "persian-dashboard"]).optional(),
  fontStatus: z.enum(["available", "unavailable", "unknown"]).optional(),
  reasonCode: z.enum(["smoke_disabled", "build_mismatch", "document_unidentified", "document_scope_mismatch", "protected_document", "page_not_blank", "target_changed", "font_list_failed", "persian_font_unavailable"]).optional(),
  persianFontFamily: z.string().min(1).max(100).optional(),
}).strict().superRefine((response, context) => {
  const issue = (path: string, message: string) => context.addIssue({ code: "custom", path: [path], message });
  const hasEligibility = response.expectedDocumentId !== undefined && response.documentId !== undefined &&
    response.documentTitle !== undefined && response.pageId !== undefined && response.pageName !== undefined &&
    response.protectedDocument !== undefined && response.pageIsEmpty !== undefined && response.eligible !== undefined;
  const hasFontReadiness = response.expectedDocumentId !== undefined && response.expectedPageId !== undefined &&
    response.documentId !== undefined && response.pageId !== undefined && response.fixture !== undefined && response.fontStatus !== undefined;
  if (response.phase === "protocol_probe" && (response.expectedDocumentId !== undefined || response.expectedPageId !== undefined ||
      response.documentId !== undefined || response.documentTitle !== undefined || response.pageId !== undefined || response.pageName !== undefined ||
      response.protectedDocument !== undefined || response.pageIsEmpty !== undefined || response.eligible !== undefined || response.fixture !== undefined ||
      response.fontStatus !== undefined || response.reasonCode !== undefined || response.persianFontFamily !== undefined))
    issue("phase", "The protocol probe response must not contain document or font details.");
  if (response.phase === "eligibility" && (!hasEligibility || response.expectedPageId !== undefined || response.fixture !== undefined ||
      response.fontStatus !== undefined || response.persianFontFamily !== undefined || (response.eligible === true) === (response.reasonCode !== undefined)))
    issue("phase", "The eligibility response is missing read-only document/page evidence or includes font data.");
  if (response.phase === "eligibility" && response.eligible === true &&
      (response.documentId !== response.expectedDocumentId || response.protectedDocument !== false || response.pageIsEmpty !== true))
    issue("eligible", "An eligible target must match the expected document, be unprotected, and have a blank page.");
  if (response.phase === "font_readiness" && (!hasFontReadiness || response.documentTitle !== undefined || response.pageName !== undefined || response.protectedDocument !== undefined || response.pageIsEmpty !== undefined || response.eligible !== undefined))
    issue("phase", "The font-readiness response is missing its target identity or includes unrelated eligibility data.");
  if (response.phase === "font_readiness" && response.fontStatus !== undefined &&
      ((response.fontStatus === "available") === (response.reasonCode !== undefined)))
    issue("fontStatus", "A successful font check has no error reason, and a failed or unknown check must provide one.");
});

export type Pr1NativeSmokePreflightResult =
  | { type: "pr1-native-smoke-preflight-result"; phase: "protocol_probe"; requestId: string; uiBuildId: string; pluginBuildId: string; compatible: boolean; smokeEnabled: boolean }
  | { type: "pr1-native-smoke-preflight-result"; phase: "eligibility"; requestId: string; uiBuildId: string; pluginBuildId: string; compatible: boolean; smokeEnabled: boolean; expectedDocumentId: string; documentId: string; documentTitle: string; pageId: string; pageName: string; protectedDocument: boolean; pageIsEmpty: boolean; eligible: boolean; reasonCode?: "smoke_disabled" | "build_mismatch" | "document_unidentified" | "document_scope_mismatch" | "protected_document" | "page_not_blank" }
  | { type: "pr1-native-smoke-preflight-result"; phase: "font_readiness"; requestId: string; uiBuildId: string; pluginBuildId: string; compatible: boolean; smokeEnabled: boolean; expectedDocumentId: string; expectedPageId: string; documentId: string; pageId: string; fixture: "minimal" | "persian-dashboard"; fontStatus: "available" | "unavailable" | "unknown"; reasonCode?: "smoke_disabled" | "build_mismatch" | "target_changed" | "protected_document" | "page_not_blank" | "font_list_failed" | "persian_font_unavailable"; persianFontFamily?: string };

export const PluginToUISchema = z.discriminatedUnion("type", [
  Pr1NativeSmokePreflightResultSchema,
  z.object({
    type: z.literal("plugin-runtime-handshake-result"),
    requestId: z.string().min(1).max(100),
    protocolVersion: z.number().int(),
    uiBuildId: z.string().max(100),
    pluginBuildId: z.string().max(100),
    compatible: z.boolean(),
  }).strict(),
  ContextResultSchema,
  DesignSkillStorageResultSchema,
  BrandKitStorageResultSchema,
  z
    .object({
      type: z.literal("model-preference-loaded"),
      requestId: z.string().min(1).max(100),
      state: z.enum(["empty", "valid", "invalid", "unavailable"]),
      selectedModel: ModelIdSchema.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("model-preference-saved"),
      requestId: z.string().min(1).max(100),
      success: z.boolean(),
    })
    .strict(),
  z
    .object({
      type: z.literal("design-engine-preference-loaded"),
      requestId: z.string().min(1).max(100),
      state: z.enum(["empty", "valid", "invalid", "unavailable"]),
      selectedEngine: DesignEngineSchema.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("design-engine-preference-saved"),
      requestId: z.string().min(1).max(100),
      success: z.boolean(),
      selectedEngine: DesignEngineSchema.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("chat-history-result"),
      requestId: z.string().min(1).max(100),
      success: z.boolean(),
      documentId: z.string().max(300),
      history: ChatHistoryIndexSchema.optional(),
      corruptRecordCount: z.number().int().nonnegative().max(10_000).optional(),
      error: z.string().max(500).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("chat-task-result"),
      requestId: z.string().min(1).max(100),
      success: z.boolean(),
      documentId: z.string().max(300),
      task: ChatTaskSchema.nullable().optional(),
      revision: CheckpointRevisionSchema.optional(),
      errorCategory: z.enum(["checkpoint_storage"]).optional(),
      errorCode: z
        .string()
        .regex(/^[a-z_]{1,80}$/u)
        .optional(),
      error: z.string().max(500).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("design-program-render-progress"),
      requestId: z.string().regex(/^[A-Za-z0-9_-]{8,100}$/u),
      taskId: z.string().regex(/^[A-Za-z0-9_-]{8,60}$/u),
      taskGeneration: z.string().min(1).max(120).optional(),
      screenId: z.string().regex(/^screen-(?:0[1-9]|10)$/u),
      stage: z.string().regex(/^[a-z][a-z0-9_.-]{0,48}$/u),
      activeStage: z.string().regex(/^[a-z][a-z0-9_.-]{0,48}$/u).optional(),
      sequence: z.number().int().positive().max(100_000),
      eventAtMs: z.number().int().nonnegative(),
      elapsedMs: z.number().int().nonnegative().max(86_400_000),
      uiBuildId: z.string().min(1).max(100),
      pluginBuildId: z.string().min(1).max(100),
      pageId: z.string().min(1).max(200).optional(),
      nativeRootNodeId: z.string().min(1).max(100).optional(),
      nativeParentNodeId: z.string().min(1).max(100).optional(),
      nativeNodeCount: z.number().int().nonnegative().max(300).optional(),
      operationCount: z.number().int().nonnegative().max(10_000).optional(),
      reconcileOnly: z.literal(true).optional(),
      receiptId: z.string().regex(/^nrr-[a-f0-9]{16}$/u).optional(),
      geometryCoverage: z.enum(["complete", "incomplete"]).optional(),
      geometryAttempt: z.number().int().min(1).max(20).optional(),
      geometryReadbackDurationMs: z.number().int().nonnegative().max(86_400_000).optional(),
      geometryFindingCount: z.number().int().nonnegative().max(100).optional(),
      geometryFindings: z.array(NativeRenderGeometryFindingSchema).max(12).optional(),
      diagnosticCodes: z.array(z.string().regex(/^[a-z0-9_.-]{1,80}$/u)).max(8).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("design-program-render-result"),
      requestId: z.string().regex(/^[A-Za-z0-9_-]{8,100}$/u),
      taskId: z.string().regex(/^[A-Za-z0-9_-]{8,60}$/u),
      taskGeneration: z.string().min(1).max(120).optional(),
      success: z.boolean(),
      reconcileOnly: z.literal(true).optional(),
      screenId: z.string().regex(/^screen-(?:0[1-9]|10)$/u).optional(),
      rootRef: z.string().regex(/^[A-Za-z][A-Za-z0-9._-]{0,79}$/u).optional(),
      nativeRootNodeId: z.string().min(1).max(100).optional(),
      nativeParentNodeId: z.string().min(1).max(100).optional(),
      nativeBatchId: z.string().regex(/^[A-Za-z0-9_-]{8,100}$/u).optional(),
      programFingerprint: z.string().regex(/^dpv1-[a-f0-9]{16}$/u).optional(),
      uiBuildId: z.string().min(1).max(100).optional(),
      pluginBuildId: z.string().min(1).max(100).optional(),
      attachedNodeCount: z.number().int().min(1).max(300).optional(),
      adoptionOperationIds: z.array(z.string().regex(/^[A-Za-z0-9_-]{8,100}$/u)).max(200).optional(),
      nativeNodeCount: z.number().int().nonnegative().max(300).optional(),
      visualCaptureEligible: z.boolean().optional(),
      geometryVersion: z.literal(NATIVE_GEOMETRY_VERSION).optional(),
      // A screen may need one scroll-body fit plus up to twelve sizing
      // convergence repairs (the geometry inspector caps findings at twelve).
      geometryRepairs: z.number().int().min(0).max(13).optional(),
      geometryDurationMs: z.number().finite().nonnegative().optional(),
      errorCode: z.string().regex(/^[a-z_]{1,80}$/u).optional(),
      findings: z.array(z.object({ code: z.string().regex(/^[a-z0-9_-]{1,80}$/u), path: z.string().max(200), message: z.string().max(240), severity: z.enum(["error", "warning"]) }).strict()).max(20).optional(),
    })
    .strict()
    .superRefine((result, context) => {
      if (result.success && (!result.screenId || !result.rootRef || !result.nativeRootNodeId || !result.nativeParentNodeId ||
          !result.nativeBatchId || !result.adoptionOperationIds?.length || !result.programFingerprint ||
          result.nativeNodeCount === undefined || !result.uiBuildId || !result.pluginBuildId))
        context.addIssue({ code: "custom", path: [], message: "A successful render result needs complete native ownership evidence." });
      if (result.success && result.adoptionOperationIds && result.nativeNodeCount !== undefined &&
          result.adoptionOperationIds.length !== result.nativeNodeCount)
        context.addIssue({ code: "custom", path: ["adoptionOperationIds"], message: "Adoption receipts must cover every registered native node." });
      if (!result.success && !result.errorCode)
        context.addIssue({ code: "custom", path: ["errorCode"], message: "A failed render result needs a safe failure code." });
    }),
  z
    .object({
      type: z.literal("task-native-inspection-result"),
      requestId: z.string().min(1).max(100),
      success: z.boolean(),
      taskId: z.string().regex(/^[A-Za-z0-9_-]{8,60}$/u),
      taskGeneration: z.string().min(1).max(120).optional(),
      nodes: z.array(TaskNativeNodeSchema).max(500).optional(),
      geometry: NativeGeometryReportSchema.optional(),
      nativePageId: z.string().min(1).max(200).optional(),
      nativeRootParentNodeId: z.string().min(1).max(200).optional(),
      expectedRootStatus: z.enum(["present", "unexpected_parent", "missing", "removed"]).optional(),
      unresolvedRefs: z.array(TaskNativeUnresolvedRefSchema).max(500).optional(),
      truncated: z.boolean().optional(),
      toolStateDiagnostic: FigmaToolStateDiagnosticSchema.optional(),
      error: z.string().max(500).optional(),
    })
    .strict(),
  z.object({
    type: z.literal("task-native-visual-capture-result"),
    requestId: z.string().regex(/^[A-Za-z0-9_-]{8,100}$/u),
    taskId: z.string().regex(/^[A-Za-z0-9_-]{8,60}$/u),
    success: z.boolean(),
    visualCapture: VisualCaptureTransportV1Schema.optional(),
    receipt: VisualCaptureReceiptV1Schema.optional(),
    exportDurationMs: z.number().int().nonnegative().max(86_400_000).optional(),
  }).strict().superRefine((result, context) => {
    if (result.success && (!result.visualCapture || result.visualCapture.receipt.status !== "CAPTURED"))
      context.addIssue({ code: "custom", path: ["visualCapture"], message: "Successful capture requires bounded PNG bytes and a captured receipt." });
    if (!result.success && (!result.receipt || result.receipt.status === "CAPTURED" || result.visualCapture))
      context.addIssue({ code: "custom", path: ["receipt"], message: "Failed capture requires a non-captured receipt and no PNG bytes." });
    if (result.visualCapture && result.taskId !== result.visualCapture.receipt.taskId)
      context.addIssue({ code: "custom", path: ["taskId"], message: "Capture result task identity must match its receipt." });
    if (result.receipt && result.taskId !== result.receipt.taskId)
      context.addIssue({ code: "custom", path: ["taskId"], message: "Capture failure task identity must match its receipt." });
  }),
  z.object({
    type: z.literal("task-native-visual-repair-result"),
    result: VisualNativeRepairResultV1Schema,
  }).strict(),
  z
    .object({
      type: z.literal("task-native-focus-result"),
      requestId: z.string().min(1).max(100),
      success: z.boolean(),
      nodeIds: z.array(z.string().min(1).max(100)).max(20).optional(),
      error: z.string().max(500).optional(),
    })
    .strict(),
  FigmaToolProgressSchema,
  FigmaToolBatchResultSchema,
  FigmaToolDeleteConsentResultSchema,
  z
    .object({
      type: z.literal("generation-result"),
      warnings: z.array(z.string().max(500)).max(8).optional(),
      requestId: z.string(),
      success: z.boolean(),
      documentId: z.string().optional(),
      generationId: z.string().nullable().optional(),
      nodeId: z.string().optional(),
      logicalRef: z.string().regex(/^[A-Za-z][A-Za-z0-9._-]{0,79}$/u).optional(),
      elapsedMs: z.number().nonnegative().optional(),
      error: z.string().max(500).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("generation-node-progress"),
      requestId: z.string().max(100),
      transactionId: z.string().regex(/^[A-Za-z0-9_-]{8,100}$/u),
      screenId: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,79}$/u),
      sectionId: z.enum(["identity", "primary", "supporting"]),
      nodeId: z.string().min(1).max(100),
      elapsedMs: z.number().int().nonnegative(),
    })
    .strict(),
  z
    .object({
      type: z.literal("companion-restore-ticket"),
      ticket: z
        .string()
        .regex(/^FADP1T:[A-Za-z0-9+/]+=*$/u)
        .max(12_000)
        .nullable(),
      storageAvailable: z.boolean(),
    })
    .strict(),
  z
    .object({
      type: z.literal("companion-restore-ticket-saved"),
      requestId: z.string(),
      success: z.boolean(),
    })
    .strict(),
  z
    .object({
      type: z.literal("validation-result"),
      requestId: z.string(),
      success: z.boolean(),
      counts: CountsSchema.optional(),
      multiScreen: MultiScreenCountsSchema.optional(),
      fontWarnings: z.array(z.string()).max(100).optional(),
      errors: z.array(z.string()).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("render-result"),
      requestId: z.string(),
      success: z.literal(true),
      frameName: z.string(),
      counts: CountsSchema,
      warnings: z.array(z.string()),
      fontSelections: z.array(FontSelectionSchema),
      designSystem: DesignSystemReportSchema.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("render-error"),
      requestId: z.string(),
      message: z.string(),
      errors: z.array(z.string()).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("protocol-error"),
      requestId: z.string().min(1).max(100).optional(),
      pluginBuildId: z.string().min(1).max(100).optional(),
      message: z.string(),
    })
    .strict(),
  MultiScreenProgressSchema,
  MultiScreenRenderResultSchema,
]);

export type UIToPluginMessage = z.infer<typeof UIToPluginSchema>;
export type PluginToUIMessage = z.infer<typeof PluginToUISchema>;
export type MessageCounts = z.infer<typeof CountsSchema>;
export type FontSelection = z.infer<typeof FontSelectionSchema>;
export type MultiScreenProgressMessage = z.infer<typeof MultiScreenProgressSchema>;
export type MultiScreenRenderResultMessage = z.infer<typeof MultiScreenRenderResultSchema>;
