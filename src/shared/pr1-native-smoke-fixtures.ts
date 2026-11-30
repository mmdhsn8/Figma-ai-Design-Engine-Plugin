import { DesignProgramV1Schema, type DesignProgramV1, type DesignProgramNode } from "./design-program";

export const PR1_NATIVE_SMOKE_VERSION = "pr1-native-smoke-v1" as const;
export const PR1_NATIVE_SMOKE_FIXTURES = ["minimal", "persian-dashboard"] as const;
export type Pr1NativeSmokeFixtureId = (typeof PR1_NATIVE_SMOKE_FIXTURES)[number];

const fixed = (value: number) => ({ mode: "fixed" as const, value });
const hug = (value: number, min = value) => ({ mode: "hug" as const, value, min });
const fill = (value: number, min = 1) => ({ mode: "fill" as const, value, min });

function text(
  id: string,
  name: string,
  value: string,
  width: DesignProgramNode["width"],
  height: DesignProgramNode["height"],
  options: Partial<Extract<DesignProgramNode, { type: "text" }>> = {},
): DesignProgramNode {
  return {
    type: "text", id, name, semanticRole: "label", interaction: "none", width, height,
    text: value, color: "#18302D", fontSize: 15, weight: "regular", align: "right", ...options,
  };
}

function container(
  id: string,
  name: string,
  width: DesignProgramNode["width"],
  height: DesignProgramNode["height"],
  axis: "row" | "column",
  children: DesignProgramNode[],
  options: { background?: string; gap?: number; padding?: number; wrap?: boolean; crossAlign?: "start" | "center" | "end" | "stretch" | "baseline"; semanticRole?: string; interaction?: "none" | "button" | "navigation" } = {},
): DesignProgramNode {
  const padding = options.padding ?? 0;
  return {
    type: "container", id, name, semanticRole: options.semanticRole ?? "section", interaction: options.interaction ?? "none", width, height,
    layout: {
      axis, gap: options.gap ?? 10, padding: { top: padding, right: padding, bottom: padding, left: padding },
      align: "start", crossAlign: options.crossAlign ?? "stretch", ...(options.wrap ? { wrap: true } : {}),
    },
    ...(options.background ? { background: options.background } : {}), children,
  };
}

function rectangle(id: string, name: string, width: number, height: number, color: string): DesignProgramNode {
  return { type: "rectangle", id, name, semanticRole: "decoration", interaction: "none", width: fixed(width), height: fixed(height), fill: color, cornerRadius: 8 };
}

const minimalProgram: DesignProgramV1 = {
  programVersion: 1,
  id: "pr1-minimal-fixture-v1",
  revision: 1,
  goal: "Verify one native Figma frame, editable text, a colored shape, ownership, readback, and checkpoint confirmation.",
  audience: "PR-1 native renderer acceptance",
  locale: { language: "fa-IR", direction: "rtl" },
  visualIntent: "A tiny high-contrast native render used to localize renderer-boundary failures.",
  contentProvenance: "synthetic-fixture",
  requiredCapabilities: ["native-text", "auto-layout", "rtl"],
  tokens: { colors: { ink: "#18302D", surface: "#FFFFFF", accent: "#D7F0E8", canvas: "#F3F7F5" }, spacing: [8, 12, 16], headingFont: "Inter", bodyFont: "Inter" },
  references: [],
  screens: [{
    id: "screen-01", title: "PR1 Minimal Native", purpose: "Render one text node and one colored shape through the production native path.",
    order: 0, viewport: { preset: "mobile", width: 390, height: 844 }, scroll: "none", dependsOn: [],
    root: container("minimal-root", "Minimal fixture content", fixed(342), fixed(156), "column", [
      text("minimal-title", "Fixture title", "آزمایش رندر بومی", fixed(318), hug(32), { semanticRole: "heading", color: "#18302D", fontSize: 22, weight: "bold" }),
      rectangle("minimal-accent", "Green native shape", 318, 56, "#167C68"),
    ], { background: "#FFFFFF", gap: 14, padding: 12 }),
  }],
};

const dashboardRoot = container("dashboard-root", "Resident dashboard scroll content", fixed(342), fixed(1310), "column", [
  container("header", "Building identity header", fill(342), fixed(74), "row", [
    container("header-copy", "Greeting and building name", fill(264), hug(60), "column", [
      text("greeting", "Greeting", "سلام، خوش آمدید", fill(264), hug(30), { semanticRole: "heading", color: "#18302D", fontSize: 22, weight: "bold" }),
      text("building-name", "Building name", "مجتمع مسکونی سرو", fill(264), hug(24), { color: "#54706A", fontSize: 13 }),
    ], { gap: 4 }),
    { type: "ellipse", id: "building-avatar", name: "Building mark", semanticRole: "brand-mark", interaction: "none", width: fixed(52), height: fixed(52), fill: "#D7F0E8" },
  ], { gap: 12, crossAlign: "center" }),
  container("charge-summary", "Monthly charge summary", fill(342), fixed(154), "column", [
    text("charge-caption", "Charge caption", "شارژ ماه جاری", fill(318), hug(24), { color: "#D7F0E8", fontSize: 13 }),
    text("charge-value", "Charge amount", "۲٬۴۵۰٬۰۰۰ تومان", fill(318), hug(38), { semanticRole: "amount", color: "#FFFFFF", fontSize: 26, weight: "bold" }),
    container("charge-meta", "Charge status row", fill(318), hug(34), "row", [
      text("charge-due", "Charge due date", "مهلت پرداخت: ۱۰ آذر", fill(190), hug(24), { color: "#F1FAF6", fontSize: 12 }),
      text("charge-status", "Charge status", "پرداخت‌نشده", hug(90), hug(28), { color: "#FFFFFF", fontSize: 12, weight: "semibold", align: "center" }),
    ], { gap: 8, crossAlign: "center" }),
  ], { background: "#176B5B", gap: 8, padding: 14 }),
  text("finance-heading", "Finance heading", "وضعیت مالی", fill(342), hug(28), { semanticRole: "heading", fontSize: 18, weight: "bold" }),
  container("finance-cards", "Balance and expenses cards", fill(342), fixed(132), "row", [
  container("balance-card", "Current balance card", fixed(164), fixed(132), "column", [
      text("balance-label", "Balance label", "موجودی حساب", fill(140), hug(24), { color: "#60746F", fontSize: 12 }),
      text("balance-value", "Balance value", "۸٬۷۲۰٬۰۰۰", fill(140), hug(30), { color: "#18302D", fontSize: 18, weight: "bold" }),
      text("balance-currency", "Balance currency", "تومان", fill(140), hug(22), { color: "#60746F", fontSize: 12 }),
    ], { background: "#FFFFFF", gap: 6, padding: 12 }),
  container("expense-card", "Monthly expenses card", fixed(164), fixed(132), "column", [
      text("expense-label", "Expenses label", "هزینه این ماه", fill(140), hug(24), { color: "#60746F", fontSize: 12 }),
      text("expense-value", "Expenses value", "۱٬۱۸۰٬۰۰۰", fill(140), hug(30), { color: "#18302D", fontSize: 18, weight: "bold" }),
      text("expense-trend", "Expenses trend", "۱۲٪ کمتر از ماه قبل", fill(140), hug(22), { color: "#167C68", fontSize: 11 }),
    ], { background: "#FFFFFF", gap: 6, padding: 12 }),
  ], { gap: 12 }),
  container("notice-card", "Building notice card", fill(342), hug(146), "column", [
    text("notice-title", "Notice heading", "اطلاعیه ساختمان", fill(314), hug(28), { semanticRole: "heading", color: "#18302D", fontSize: 16, weight: "bold" }),
    text("notice-copy", "Notice body with wrapping", "ساکنان گرامی، سرویس آسانسور چهارشنبه ساعت ۹ تا ۱۱ انجام می‌شود. لطفاً از راه‌پله استفاده کنید.", fill(314), hug(64, 56), { semanticRole: "body", color: "#465E58", fontSize: 13 }),
  ], { background: "#EAF4F0", gap: 8, padding: 14 }),
  text("actions-heading", "Quick actions heading", "دسترسی سریع", fill(342), hug(28), { semanticRole: "heading", fontSize: 18, weight: "bold" }),
  container("quick-actions", "Three fixed-size quick action controls", fill(342), fixed(92), "row", [
    container("action-pay", "Pay charge action", fixed(106), fixed(92), "column", [
      rectangle("action-pay-icon", "Pay action icon background", 34, 34, "#D7F0E8"),
      text("action-pay-label", "Pay action label", "پرداخت", fixed(82), hug(24), { color: "#18302D", fontSize: 12, weight: "semibold", align: "center" }),
    ], { background: "#FFFFFF", gap: 6, padding: 8, crossAlign: "center", semanticRole: "action", interaction: "button" }),
    container("action-report", "Report issue action", fixed(106), fixed(92), "column", [
      rectangle("action-report-icon", "Report action icon background", 34, 34, "#E8EDF8"),
      text("action-report-label", "Report action label", "ثبت خرابی", fixed(88), hug(24), { color: "#18302D", fontSize: 12, weight: "semibold", align: "center" }),
    ], { background: "#FFFFFF", gap: 6, padding: 8, crossAlign: "center", semanticRole: "action", interaction: "button" }),
    container("action-docs", "Documents action", fixed(106), fixed(92), "column", [
      rectangle("action-docs-icon", "Documents icon background", 34, 34, "#F6EBD9"),
      text("action-docs-label", "Documents label", "مدارک", fixed(82), hug(24), { color: "#18302D", fontSize: 12, weight: "semibold", align: "center" }),
    ], { background: "#FFFFFF", gap: 6, padding: 8, crossAlign: "center", semanticRole: "action", interaction: "button" }),
  ], { gap: 12 }),
  text("activity-heading", "Activity heading", "فعالیت‌های اخیر", fill(342), hug(28), { semanticRole: "heading", fontSize: 18, weight: "bold" }),
  container("activity-list", "Recent activity list", fill(342), fixed(196), "column", [
    container("activity-one", "Charge payment activity", fill(318), fixed(52), "row", [
      { type: "ellipse", id: "activity-one-mark", name: "Payment mark", semanticRole: "activity-mark", interaction: "none", width: fixed(32), height: fixed(32), fill: "#D7F0E8" },
      container("activity-one-copy", "Payment activity text", fixed(250), hug(44), "column", [
        text("activity-one-title", "Payment title", "پرداخت شارژ آبان", fill(250), hug(22), { fontSize: 13, weight: "semibold" }),
        text("activity-one-date", "Payment date", "۲ روز پیش", fill(250), hug(18), { color: "#60746F", fontSize: 11 }),
      ], { gap: 2 }),
    ], { gap: 10, crossAlign: "center" }),
    container("activity-two", "Maintenance request activity", fill(318), fixed(52), "row", [
      { type: "ellipse", id: "activity-two-mark", name: "Maintenance mark", semanticRole: "activity-mark", interaction: "none", width: fixed(32), height: fixed(32), fill: "#E8EDF8" },
      container("activity-two-copy", "Maintenance activity text", fixed(250), hug(44), "column", [
        text("activity-two-title", "Maintenance title", "درخواست تعمیر چراغ", fill(250), hug(22), { fontSize: 13, weight: "semibold" }),
        text("activity-two-date", "Maintenance date", "۵ روز پیش", fill(250), hug(18), { color: "#60746F", fontSize: 11 }),
      ], { gap: 2 }),
    ], { gap: 10, crossAlign: "center" }),
    container("activity-three", "Water bill activity", fill(318), fixed(52), "row", [
      { type: "ellipse", id: "activity-three-mark", name: "Water bill mark", semanticRole: "activity-mark", interaction: "none", width: fixed(32), height: fixed(32), fill: "#F6EBD9" },
      container("activity-three-copy", "Water activity text", fixed(250), hug(44), "column", [
        text("activity-three-title", "Water bill title", "صورتحساب آب", fill(250), hug(22), { fontSize: 13, weight: "semibold" }),
        text("activity-three-date", "Water bill date", "۱۲ آبان", fill(250), hug(18), { color: "#60746F", fontSize: 11 }),
      ], { gap: 2 }),
    ], { gap: 10, crossAlign: "center" }),
  ], { background: "#FFFFFF", gap: 8, padding: 12 }),
  container("bottom-navigation", "Bottom navigation within the scroll body", fill(342), fixed(72), "row", [
    container("nav-home", "Home navigation item", fixed(72), fixed(52), "column", [
      rectangle("nav-home-icon", "Home icon", 18, 18, "#176B5B"),
      text("nav-home-label", "Short home navigation label", "خانه", hug(54), hug(20), { color: "#176B5B", fontSize: 11, weight: "semibold", align: "center" }),
    ], { gap: 3, crossAlign: "center", semanticRole: "navigation", interaction: "navigation" }),
    container("nav-payments", "Payments navigation item", fixed(72), fixed(52), "column", [
      rectangle("nav-payments-icon", "Payments icon", 18, 18, "#9AABA6"),
      text("nav-payments-label", "Payments navigation label", "پرداخت‌ها", fixed(70), hug(20), { color: "#60746F", fontSize: 10, align: "center" }),
    ], { gap: 3, crossAlign: "center", semanticRole: "navigation", interaction: "navigation" }),
    container("nav-notices", "Notices navigation item", fixed(72), fixed(52), "column", [
      rectangle("nav-notices-icon", "Notices icon", 18, 18, "#9AABA6"),
      text("nav-notices-label", "Notices navigation label", "اطلاعیه‌ها", fixed(72), hug(20), { color: "#60746F", fontSize: 10, align: "center" }),
    ], { gap: 3, crossAlign: "center", semanticRole: "navigation", interaction: "navigation" }),
    container("nav-profile", "Profile navigation item", fixed(72), fixed(52), "column", [
      rectangle("nav-profile-icon", "Profile icon", 18, 18, "#9AABA6"),
      text("nav-profile-label", "Profile navigation label", "حساب من", fixed(70), hug(20), { color: "#60746F", fontSize: 10, align: "center" }),
    ], { gap: 3, crossAlign: "center", semanticRole: "navigation", interaction: "navigation" }),
  ], { background: "#FFFFFF", gap: 8, padding: 8, crossAlign: "center" }),
], { gap: 16 });

const dashboardProgram: DesignProgramV1 = {
  programVersion: 1,
  id: "pr1-persian-residential-dashboard-v1",
  revision: 1,
  goal: "Render an editable Persian RTL residential dashboard with native summaries, notices, actions, activity, and navigation.",
  audience: "Residents of a synthetic residential building",
  locale: { language: "fa-IR", direction: "rtl" },
  visualIntent: "A calm, trustworthy residential dashboard with clear financial hierarchy and readable Persian copy.",
  contentProvenance: "synthetic-illustrative",
  requiredCapabilities: ["native-text", "auto-layout", "rtl", "vertical-scroll"],
  tokens: { colors: { ink: "#18302D", primary: "#176B5B", surface: "#FFFFFF", canvas: "#F3F7F5", accent: "#D7F0E8", muted: "#60746F" }, spacing: [4, 8, 12, 16, 24], headingFont: "Inter", bodyFont: "Inter" },
  references: [],
  screens: [{
    id: "screen-01", title: "داشبورد مجتمع سرو", purpose: "Review building charges, notices, and recent activity.",
    order: 0, viewport: { preset: "mobile", width: 390, height: 844 }, scroll: "vertical", dependsOn: [], root: dashboardRoot,
  }],
};

const fixtureSources: Record<Pr1NativeSmokeFixtureId, DesignProgramV1> = {
  minimal: minimalProgram,
  "persian-dashboard": dashboardProgram,
};

export function pr1NativeSmokeRequiresFontReadiness(fixture: Pr1NativeSmokeFixtureId): boolean {
  const program = fixtureSources[fixture];
  const containsText = (node: DesignProgramNode): boolean => node.type === "text" ||
    (node.type === "container" && node.children.some(containsText));
  return program.locale.language === "fa-IR" && program.requiredCapabilities.includes("native-text") &&
    containsText(program.screens[0]!.root);
}

function stableDigest(value: unknown): string {
  const canonicalize = (item: unknown): unknown => Array.isArray(item)
    ? item.map(canonicalize)
    : item && typeof item === "object"
      ? Object.fromEntries(Object.entries(item).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
        .map(([key, child]) => [key, canonicalize(child)]))
      : item;
  const source = JSON.stringify(canonicalize(value));
  let high = 0xcbf29ce4;
  let low = 0x84222325;
  for (let index = 0; index < source.length; index++) {
    const mixed = (low ^ source.charCodeAt(index)) >>> 0;
    const product = mixed * 0x1b3;
    high = (Math.imul(high, 0x1b3) + (mixed << 8) + Math.floor(product / 0x100000000)) >>> 0;
    low = product >>> 0;
  }
  return `pr1v1-${high.toString(16).padStart(8, "0")}${low.toString(16).padStart(8, "0")}`;
}

export function pr1NativeSmokeFixtureDigest(fixture: Pr1NativeSmokeFixtureId): string {
  return stableDigest({ version: PR1_NATIVE_SMOKE_VERSION, fixture, program: fixtureSources[fixture] });
}

/**
 * The Universal task owner adds task-scoped composition metadata, visual-language
 * tokens and illustrative provenance before it dispatches a saved program. Keep
 * those owner-managed fields out of this comparison while binding every native
 * node, text value, size, layout and fill to the checked-in fixture.
 */
export function pr1NativeSmokeProgramMatchesFixture(fixture: Pr1NativeSmokeFixtureId, value: unknown): boolean {
  const parsed = DesignProgramV1Schema.safeParse(value);
  if (!parsed.success) return false;
  const actual = JSON.parse(JSON.stringify(parsed.data)) as DesignProgramV1;
  const expected = JSON.parse(JSON.stringify(fixtureSources[fixture])) as DesignProgramV1;
  actual.id = expected.id;
  actual.contentProvenance = expected.contentProvenance;
  delete actual.visualLanguageV1;
  actual.tokens = expected.tokens;
  for (const screen of actual.screens) delete screen.compositionV1;
  return stableDigest(actual) === stableDigest(expected);
}

export function pr1NativeSmokeProgram(fixture: Pr1NativeSmokeFixtureId, runtimeProgramId: string): DesignProgramV1 {
  if (!/^[a-z0-9][a-z0-9._-]{0,59}$/u.test(runtimeProgramId))
    throw new Error("Invalid PR-1 smoke program identity.");
  const value = JSON.parse(JSON.stringify(fixtureSources[fixture])) as DesignProgramV1;
  value.id = runtimeProgramId;
  return DesignProgramV1Schema.parse(value);
}

export function pr1NativeSmokeExpectedStructure(fixture: Pr1NativeSmokeFixtureId) {
  const program = fixtureSources[fixture];
  const nodeTypes: Record<string, number> = {};
  let editableTextCount = 0;
  const visit = (node: DesignProgramNode) => {
    nodeTypes[node.type] = (nodeTypes[node.type] ?? 0) + 1;
    if (node.type === "text") editableTextCount++;
    if (node.type === "container") node.children.forEach(visit);
  };
  visit(program.screens[0]!.root);
  return {
    topLevelScreens: 1,
    viewport: program.screens[0]!.viewport,
    scroll: program.screens[0]!.scroll,
    nodeTypes,
    editableTextCount,
    screenId: "screen-01",
  } as const;
}
