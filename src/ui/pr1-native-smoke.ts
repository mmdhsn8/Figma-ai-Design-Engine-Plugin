import { parseDesignProgram } from "../shared/design-program";
import {
  parseProjectPlanDraft,
  projectPlanFingerprint,
  universalJobManifestFingerprint,
  type ProjectPlanV1,
} from "../shared/universal-design";
import { ChatTaskSchema, type ChatTask } from "../shared/chat-task";
import {
  PR1_NATIVE_SMOKE_VERSION,
  pr1NativeSmokeFixtureDigest,
  pr1NativeSmokeProgram,
  type Pr1NativeSmokeFixtureId,
} from "../shared/pr1-native-smoke-fixtures";

const MODEL_PIN = "pr1-native-renderer";

function projectPlan(taskId: string, fixture: Pr1NativeSmokeFixtureId): { plan: ProjectPlanV1; fingerprint: string } {
  const dashboard = fixture === "persian-dashboard";
  const title = dashboard ? "داشبورد مجتمع سرو" : "PR1 Minimal Native";
  const sourceProgram = pr1NativeSmokeProgram(fixture, `project-${taskId}`);
  const sourceRoot = sourceProgram.screens[0]!.root;
  const regionNodes = sourceRoot.type === "container"
    ? sourceRoot.children.filter((node) => node.type === "container").slice(0, 6)
    : [];
  const plannedRegions = (regionNodes.length ? regionNodes : [sourceRoot]).map((node, index) => ({
    name: node.name,
    semanticRole: node.semanticRole,
    content: node.name,
    priority: Math.min(index + 1, 6),
  }));
  const draft = {
    productPurpose: dashboard
      ? "Help residents review monthly building charges, notices, and recent activity."
      : "Verify the native renderer boundary with one editable text and one colored shape.",
    projectNarrative: dashboard
      ? "A single-screen Persian residential dashboard with a clear financial summary and practical resident actions."
      : "A small, deterministic native screen used before the richer renderer fixture.",
    audience: "Residents of a synthetic residential building",
    primaryUserGoals: [dashboard ? "Review building charges and notices" : "Confirm native text and shape rendering"],
    capabilities: ["Native text", "Auto Layout", ...(dashboard ? ["Vertical scrolling", "Building notices"] : [])],
    keyEntities: [{ name: "residential-building", meaning: "A synthetic apartment building dashboard.", provenance: "illustrative" as const }],
    domainTags: ["residential-dashboard"],
    platform: "mobile" as const,
    locale: "fa-IR",
    direction: "rtl" as const,
    screenCount: 1,
    styleDirection: "Calm, clear, readable residential UI with forest green and warm neutral surfaces.",
    contentDensity: dashboard ? "medium" as const : "low" as const,
    contentSamplePolicy: "clearly-illustrative" as const,
    accessibilityMinimums: ["Readable Persian text", "High contrast controls", "Clear native hierarchy"],
    componentOpportunities: ["Charge summary card", "Resident quick actions"],
    designConstraints: ["One 390 × 844 mobile viewport", "Native editable Figma layers", "Explicit vertical scroll for dashboard content"],
    screens: [{
      order: 0,
      name: title,
      role: dashboard ? "residential-home" : "native-render-smoke",
      purpose: dashboard ? "Review building charges, notices, and recent activity." : "Verify a small native render.",
      source: "requested" as const,
      primaryTask: dashboard ? "Understand the current building balance." : "Confirm text and shape are editable.",
      entryState: "Dashboard opened",
      exitState: "Resident understands the current summary",
      regions: plannedRegions,
      dataRelationships: [],
      responsiveConstraints: ["Mobile portrait viewport"],
      accessibilityNotes: ["Persian RTL reading order", "Text remains editable"],
      entityRefs: ["residential-building"],
      actions: dashboard ? [{ label: "پرداخت شارژ", purpose: "Open the building charge payment flow." }] : [],
      states: ["ready"],
      navigationOrders: [],
      dependencyOrders: [],
      scroll: dashboard ? "vertical" as const : "none" as const,
    }],
    knownFacts: ["The content is a deterministic synthetic renderer fixture."],
    assumptions: ["No existing canvas content is read or reused."],
    nonGoals: ["No model planning or composition", "No provider requests"],
  };
  const planned = parseProjectPlanDraft(draft, {
    taskId, requestedScreenCount: 1, requestedTarget: "mobile", requestedLocale: "fa-IR",
  });
  if (!planned.success)
    throw new Error(`PR-1 fixture plan failed its shared plan contract (${planned.findings.map(({ code }) => code).join(", ")}).`);
  return { plan: planned.plan, fingerprint: planned.fingerprint };
}

export function createPr1NativeSmokeTask(input: {
  taskId: string;
  chatId: string;
  documentId: string;
  pageId: string;
  fixture: Pr1NativeSmokeFixtureId;
}): ChatTask {
  const { taskId, chatId, documentId, pageId, fixture } = input;
  const { plan, fingerprint: planFingerprint } = projectPlan(taskId, fixture);
  const program = pr1NativeSmokeProgram(fixture, plan.projectId);
  const parsed = parseDesignProgram(program);
  if (!parsed.success)
    throw new Error(`PR-1 fixture did not pass DesignProgram validation (${parsed.findings.slice(0, 4).map(({ code }) => code).join(", ")}).`);
  const manifestBase = {
    version: 1 as const,
    taskId,
    engineRoute: "universal-design-v1" as const,
    modelSlug: MODEL_PIN,
    planFingerprint,
    designProgramVersion: plan.designProgramVersion,
    platform: plan.platform,
    locale: plan.locale,
    direction: plan.direction,
    screens: plan.screens.map(({ screenId, order, name, role, dependencies }) => ({ screenId, order, name, role, dependencies })),
    skills: [],
    capabilities: [...plan.capabilityFlags],
    layoutCapabilities: ["auto-layout", "fill-and-hug-sizing", "bounded-wrap", "vertical-scroll", "native-components", "editable-text"],
  };
  const universalManifest = { ...manifestBase, fingerprint: universalJobManifestFingerprint(manifestBase) };
  const prompt = fixture === "persian-dashboard"
    ? "برای داشبورد ساختمان یک صفحهٔ موبایل فارسی و راست‌چین روی بوم فیگما بساز."
    : "برای آزمایش رندر بومی یک صفحهٔ موبایل فارسی روی بوم فیگما بساز.";
  return ChatTaskSchema.parse({
    version: 1,
    id: taskId,
    chatId,
    intent: "create",
    executionRoute: "universal-design-v1",
    pr1NativeSmoke: {
      version: PR1_NATIVE_SMOKE_VERSION,
      fixture,
      fixtureDigest: pr1NativeSmokeFixtureDigest(fixture),
      pageId,
      disposableFileConfirmed: true,
      providerRequests: 0,
      status: "authorized",
    },
    documentId,
    prompt,
    model: MODEL_PIN,
    lifecycle: "UNPLANNED",
    context: [],
    stages: [],
    ledger: [],
    pending: [],
    recent: [],
    starts: [],
    rounds: 0,
    modelRoundTrace: [],
    status: "ready",
    text: `PR-1 AI-free native renderer smoke test · ${fixture}`,
    projectPlan: plan,
    projectPlanFingerprint: projectPlanFingerprint(plan),
    universalManifest,
    universalScreens: [{
      screenId: "screen-01",
      status: "program_saved",
      composeAttempts: 0,
      program,
      fingerprint: parsed.fingerprint,
      renderAttempts: 0,
    }],
  }) as ChatTask;
}
