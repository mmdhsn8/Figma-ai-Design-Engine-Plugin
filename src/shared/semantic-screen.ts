import { z } from "zod";
import {
  DESIGN_PROGRAM_LIMITS,
  DesignProgramV1Schema,
  normalizeDesignProgramLayout,
  parseDesignProgram,
  type DesignProgramNode,
  type DesignProgramV1,
} from "./design-program.js";
import type { ProjectPlanV1 } from "./universal-design.js";
import {
  ProjectVisualLanguageV1Schema,
  type ProjectVisualLanguageV1,
} from "./design-composition.js";

export const SEMANTIC_SCREEN_SPEC_VERSION = 1 as const;
export const SEMANTIC_SCREEN_COMPILER_VERSION = "semantic-screen-compiler/v1" as const;
export const SEMANTIC_SCREEN_LIMITS = {
  blocks: 24,
  text: 500,
  items: 10,
  totalSerializedChars: 20_000,
} as const;

const shortText = (max: number = SEMANTIC_SCREEN_LIMITS.text) => z.string().trim().min(1).max(max);
const key = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,23}$/u);
const action = z.object({ label: shortText(100), purpose: shortText(160) }).strict();
const keyedBlock = { id: key, priority: z.number().int().min(1).max(6) };

const SemanticBlockSchema = z.discriminatedUnion("type", [
  z
    .object({
      ...keyedBlock,
      type: z.literal("hero"),
      title: shortText(160),
      summary: shortText(400).optional(),
      action: action.optional(),
    })
    .strict(),
  z
    .object({
      ...keyedBlock,
      type: z.literal("metrics"),
      title: shortText(120).optional(),
      items: z
        .array(
          z
            .object({
              label: shortText(100),
              value: shortText(80),
              unit: shortText(32).optional(),
              trend: shortText(80).optional(),
            })
            .strict(),
        )
        .min(1)
        .max(6),
    })
    .strict(),
  z
    .object({
      ...keyedBlock,
      type: z.literal("collection"),
      title: shortText(120).optional(),
      presentation: z.enum(["cards", "rows"]),
      items: z
        .array(
          z
            .object({
              title: shortText(140),
              detail: shortText(220).optional(),
              value: shortText(80).optional(),
              tag: shortText(60).optional(),
              imageSlotLabel: shortText(80).optional(),
            })
            .strict(),
        )
        .min(1)
        .max(8),
    })
    .strict(),
  z
    .object({
      ...keyedBlock,
      type: z.literal("list"),
      title: shortText(120).optional(),
      items: z
        .array(
          z
            .object({
              title: shortText(140),
              detail: shortText(220).optional(),
              trailing: shortText(80).optional(),
            })
            .strict(),
        )
        .min(1)
        .max(10),
    })
    .strict(),
  z
    .object({
      ...keyedBlock,
      type: z.literal("timeline"),
      title: shortText(120).optional(),
      events: z
        .array(
          z
            .object({
              title: shortText(140),
              time: shortText(80),
              detail: shortText(220).optional(),
              state: z.enum(["past", "current", "upcoming"]),
            })
            .strict(),
        )
        .min(1)
        .max(10),
    })
    .strict(),
  z
    .object({
      ...keyedBlock,
      type: z.literal("search"),
      label: shortText(100),
      placeholder: shortText(140),
      filters: z.array(shortText(60)).max(6),
    })
    .strict(),
  z
    .object({
      ...keyedBlock,
      type: z.literal("form"),
      title: shortText(120).optional(),
      submitLabel: shortText(100),
      fields: z
        .array(
          z
            .object({
              label: shortText(100),
              placeholder: shortText(140).optional(),
              hint: shortText(180).optional(),
              kind: z.enum(["text", "email", "phone", "number", "date", "choice", "multiline"]),
              required: z.boolean(),
            })
            .strict(),
        )
        .min(1)
        .max(8),
    })
    .strict(),
  z
    .object({
      ...keyedBlock,
      type: z.literal("navigation"),
      items: z
        .array(z.object({ label: shortText(48), active: z.boolean() }).strict())
        .min(2)
        .max(6),
    })
    .strict(),
  z
    .object({
      ...keyedBlock,
      type: z.literal("tabs"),
      items: z.array(shortText(48)).min(2).max(6),
      activeIndex: z.number().int().min(0).max(5),
    })
    .strict()
    .superRefine((block, context) => {
      if (block.activeIndex >= block.items.length)
        context.addIssue({
          code: "custom",
          path: ["activeIndex"],
          message: "Active tab must refer to a supplied tab.",
        });
    }),
  z
    .object({
      ...keyedBlock,
      type: z.literal("chart-summary"),
      title: shortText(120),
      summary: shortText(240),
      points: z
        .array(
          z
            .object({ label: shortText(48), value: z.number().finite().min(0).max(1_000_000) })
            .strict(),
        )
        .min(2)
        .max(8),
    })
    .strict(),
  z
    .object({
      ...keyedBlock,
      type: z.literal("detail"),
      title: shortText(140),
      summary: shortText(400).optional(),
      attributes: z
        .array(z.object({ label: shortText(80), value: shortText(180) }).strict())
        .min(1)
        .max(8),
    })
    .strict(),
  z
    .object({
      ...keyedBlock,
      type: z.literal("state"),
      state: z.enum(["empty", "loading", "error", "success"]),
      title: shortText(120),
      description: shortText(240),
      actionLabel: shortText(100).optional(),
    })
    .strict(),
  z
    .object({
      ...keyedBlock,
      type: z.literal("messages"),
      title: shortText(120).optional(),
      items: z
        .array(
          z
            .object({
              author: shortText(80),
              message: shortText(180),
              time: shortText(48),
              unread: z.boolean(),
            })
            .strict(),
        )
        .min(1)
        .max(8),
    })
    .strict(),
  z
    .object({
      ...keyedBlock,
      type: z.literal("profile"),
      title: shortText(120),
      subtitle: shortText(160).optional(),
      attributes: z
        .array(z.object({ label: shortText(80), value: shortText(160) }).strict())
        .max(6),
    })
    .strict(),
  z
    .object({
      ...keyedBlock,
      type: z.literal("actions"),
      items: z
        .array(z.object({ ...action.shape, emphasis: z.enum(["primary", "secondary"]) }).strict())
        .min(1)
        .max(4),
    })
    .strict(),
]);

export type SemanticScreenBlockV1 = z.infer<typeof SemanticBlockSchema>;

export const SemanticScreenSpecV1Schema = z
  .object({
    version: z.literal(SEMANTIC_SCREEN_SPEC_VERSION),
    screenId: z.string().regex(/^screen-(?:0[1-9]|10)$/u),
    purpose: shortText(240),
    title: shortText(160),
    screenKind: z.enum([
      "overview",
      "analytics",
      "catalog",
      "detail",
      "search",
      "form",
      "timeline",
      "messaging",
      "profile",
      "settings",
      "onboarding",
      "empty",
      "loading",
      "error",
      "general",
    ]),
    language: z.enum(["fa-IR", "en"]),
    direction: z.enum(["rtl", "ltr"]),
    targetDevice: z.enum(["mobile", "desktop"]),
    visualIntent: z
      .object({
        density: z.enum(["low", "medium", "high"]),
        emphasis: z.enum(["content", "action", "data"]),
        mood: z.enum(["calm", "editorial", "technical", "trustworthy", "energetic"]),
        layoutFamily: z.enum([
          "editorial",
          "utility-dense",
          "commerce",
          "content-first",
          "focused-form",
          "analytics",
        ]),
        distinctiveness: shortText(180),
      })
      .strict(),
    layout: z
      .object({
        intent: z.enum(["stack", "columns", "split", "flow"]),
        scroll: z.enum(["none", "vertical"]),
        readingOrder: z.array(key).min(1).max(SEMANTIC_SCREEN_LIMITS.blocks),
      })
      .strict(),
    blocks: z.array(SemanticBlockSchema).min(1).max(SEMANTIC_SCREEN_LIMITS.blocks),
  })
  .strict()
  .superRefine((spec, context) => {
    const ids = spec.blocks.map(({ id }) => id);
    if (new Set(ids).size !== ids.length)
      context.addIssue({
        code: "custom",
        path: ["blocks"],
        message: "Semantic block IDs must be unique.",
      });
    if (
      spec.layout.readingOrder.length !== ids.length ||
      ids.some((id) => !spec.layout.readingOrder.includes(id)) ||
      new Set(spec.layout.readingOrder).size !== ids.length
    )
      context.addIssue({
        code: "custom",
        path: ["layout", "readingOrder"],
        message: "Reading order must list every semantic block exactly once.",
      });
    if ((spec.language === "fa-IR") !== (spec.direction === "rtl"))
      context.addIssue({
        code: "custom",
        path: ["direction"],
        message: "Language and reading direction do not match.",
      });
  });
export type SemanticScreenSpecV1 = z.infer<typeof SemanticScreenSpecV1Schema>;

export const SEMANTIC_LAYOUT_RULES = Object.freeze({
  version: SEMANTIC_SCREEN_COMPILER_VERSION,
  rootSizing: Object.freeze({ width: "FIXED" as const, height: "FIXED" as const }),
  sectionSizing: Object.freeze({ width: "FIXED" as const, height: "HUG" as const }),
  textSizing: Object.freeze({ width: "FILL" as const, height: "HUG" as const }),
  controlSizing: Object.freeze({
    width: "FILL" as const,
    height: "FIXED" as const,
    minimumExtent: 44,
    preferredExtent: 48,
  }),
  mobile: Object.freeze({ contentInset: 24, maxColumns: 2, metricColumns: 2 }),
  desktop: Object.freeze({
    contentInset: 24,
    maxColumns: 3,
    metricColumns: 4,
    splitBreakpoint: 900,
  }),
  spacing: Object.freeze({ compact: 8, comfortable: 16, spacious: 24, section: 20 }),
});

export type SemanticCompilerDiagnostic = {
  phase: "SEMANTIC_INVALID" | "COMPILER_UNSUPPORTED" | "COMPILER_LAYOUT_INVALID";
  code: string;
  path: string;
};

export type SemanticCompileResult =
  | {
      success: true;
      program: DesignProgramV1;
      compilerVersion: typeof SEMANTIC_SCREEN_COMPILER_VERSION;
      deterministicDigest: string;
      blockCount: number;
    }
  | {
      success: false;
      diagnostics: SemanticCompilerDiagnostic[];
      compilerVersion: typeof SEMANTIC_SCREEN_COMPILER_VERSION;
    };

export type SemanticScreenCompilerContext = {
  plan: ProjectPlanV1;
  screenPlan: ProjectPlanV1["screens"][number];
  visualLanguageV1: z.infer<typeof ProjectVisualLanguageV1Schema>;
};

type ContainerNode = Extract<DesignProgramNode, { type: "container" }>;
type TextRole = Extract<DesignProgramNode, { type: "text" }>["textRole"];
const fixed = (value: number) => ({ mode: "fixed" as const, value });
const hug = (value: number) => ({ mode: "hug" as const, value: Math.max(1, value) });
const fill = (value: number, min?: number) => ({
  mode: "fill" as const,
  value: Math.max(1, value),
  ...(min ? { min } : {}),
});
type SemanticSizingMode = "FIXED" | "HUG" | "FILL";
function sizeFromRule(mode: SemanticSizingMode, value: number, min?: number) {
  if (mode === "FIXED") return fixed(value);
  if (mode === "HUG") return hug(value);
  return fill(value, min);
}

function safeNodeId(value: string, fallback: string): string {
  const id = value
    .toLocaleLowerCase()
    .replace(/[^a-z0-9._-]/gu, "-")
    .replace(/^[^a-z0-9]+/u, "")
    .slice(0, 48);
  return id && /^[a-z0-9]/u.test(id) ? id : fallback;
}

function weightFor(priority: number): "regular" | "medium" | "semibold" | "bold" {
  return priority <= 2 ? "bold" : priority <= 4 ? "semibold" : "regular";
}

function layout(
  axis: "row" | "column",
  gap: number,
  padding = 12,
  wrap = false,
): ContainerNode["layout"] {
  return {
    axis,
    gap,
    padding: { top: padding, right: padding, bottom: padding, left: padding },
    align: "start",
    crossAlign: "stretch",
    ...(wrap ? { wrap: true } : {}),
  };
}

function textNode(input: {
  id: string;
  text: string;
  role: NonNullable<TextRole>;
  fontSize: number;
  color?: string;
  weight?: "regular" | "medium" | "semibold" | "bold";
  width: number;
  direction: "ltr" | "rtl";
  interaction?: "none" | "button" | "input" | "navigation";
}): Extract<DesignProgramNode, { type: "text" }> {
  return {
    type: "text",
    id: input.id,
    name: "Editable text",
    semanticRole: input.role ?? "body",
    interaction: input.interaction ?? "none",
    width: sizeFromRule(SEMANTIC_LAYOUT_RULES.textSizing.width, input.width),
    height: sizeFromRule(SEMANTIC_LAYOUT_RULES.textSizing.height, input.fontSize * 1.5),
    text: input.text,
    color: input.color ?? "token:text",
    fontSize: input.fontSize,
    textRole: input.role,
    weight: input.weight ?? "regular",
    align: input.direction === "rtl" ? "right" : "left",
  };
}

function container(input: {
  id: string;
  role: string;
  width: number | "fill";
  height?: number | "hug";
  axis?: "row" | "column";
  gap?: number;
  padding?: number;
  background?: string;
  interaction?: "none" | "button" | "input" | "navigation";
  children: DesignProgramNode[];
  wrap?: boolean;
  minWidth?: number;
  sizing?: "root";
}): ContainerNode {
  const preferredWidth = typeof input.width === "number" ? input.width : 320;
  const policy =
    input.sizing === "root"
      ? SEMANTIC_LAYOUT_RULES.rootSizing
      : input.interaction && input.interaction !== "none"
        ? SEMANTIC_LAYOUT_RULES.controlSizing
        : SEMANTIC_LAYOUT_RULES.sectionSizing;
  const widthMode = input.width === "fill" ? policy.width : "FIXED";
  const widthValue = sizeFromRule(widthMode, preferredWidth, input.minWidth);
  const heightMode =
    typeof input.height === "number" ? "FIXED" : input.height === "hug" ? "HUG" : policy.height;
  const preferredHeight =
    typeof input.height === "number"
      ? input.height
      : policy === SEMANTIC_LAYOUT_RULES.controlSizing
        ? SEMANTIC_LAYOUT_RULES.controlSizing.preferredExtent
        : 1;
  return {
    type: "container",
    id: input.id,
    name: "Semantic layout group",
    semanticRole: input.role,
    interaction: input.interaction ?? "none",
    width: widthValue,
    height: sizeFromRule(heightMode, preferredHeight),
    ...(input.background ? { background: input.background } : {}),
    layout: layout(input.axis ?? "column", input.gap ?? 8, input.padding ?? 12, input.wrap),
    children: input.children,
  };
}

function label(
  id: string,
  value: string,
  context: { width: number; direction: "ltr" | "rtl"; language: ProjectVisualLanguageV1 },
  role: NonNullable<TextRole> = "body",
  color = "token:text",
  priority = 4,
) {
  const size =
    role === "display"
      ? context.language.typography.displaySize
      : role === "title" || role === "heading"
        ? context.language.typography.titleSize
        : role === "caption" || role === "label"
          ? context.language.typography.captionSize
          : context.language.typography.bodySize;
  return textNode({
    id,
    text: value,
    role,
    fontSize: size,
    color,
    weight: weightFor(priority),
    width: context.width,
    direction: context.direction,
  });
}

function card(
  id: string,
  width: number,
  children: DesignProgramNode[],
  background = "token:surface",
  role = "semantic-card",
) {
  return container({ id, role, width, background, padding: 12, gap: 8, children });
}

function actionControl(
  id: string,
  labelText: string,
  width: number,
  direction: "ltr" | "rtl",
  primary: boolean,
  interaction: "button" | "navigation" | "input" = "button",
) {
  return container({
    id,
    role: primary ? "primary-action" : "secondary-action",
    width: "fill",
    minWidth: SEMANTIC_LAYOUT_RULES.controlSizing.minimumExtent,
    height: SEMANTIC_LAYOUT_RULES.controlSizing.preferredExtent,
    background: primary ? "token:primary" : "token:raised-surface",
    padding: 10,
    gap: 4,
    interaction,
    children: [
      textNode({
        id: `${id}-label`,
        text: labelText,
        role: "action",
        fontSize: 14,
        weight: "semibold",
        color: primary ? "token:surface" : "token:text",
        width: width - 24,
        direction,
      }),
    ],
  });
}

function metricGrid(
  block: Extract<SemanticScreenBlockV1, { type: "metrics" }>,
  index: number,
  context: {
    width: number;
    gap: number;
    columns: number;
    direction: "ltr" | "rtl";
    language: ProjectVisualLanguageV1;
  },
) {
  const blockId = `block-${index + 1}-${safeNodeId(block.id, `metrics-${index + 1}`)}`;
  const gap = context.gap;
  const columns = Math.min(context.columns, block.items.length);
  const cellWidth = Math.floor((context.width - gap * (columns - 1)) / columns);
  const items = block.items.map((item, itemIndex) =>
    card(`${blockId}-item-${itemIndex + 1}`, cellWidth, [
      label(
        `metric-${index + 1}-${itemIndex + 1}-value`,
        `${item.value}${item.unit ? ` ${item.unit}` : ""}`,
        { width: cellWidth - 24, direction: context.direction, language: context.language },
        "title",
        "token:primary",
        2,
      ),
      label(
        `metric-${index + 1}-${itemIndex + 1}-label`,
        item.label,
        { width: cellWidth - 24, direction: context.direction, language: context.language },
        "caption",
        "token:muted",
        4,
      ),
      ...(item.trend
        ? [
            label(
              `metric-${index + 1}-${itemIndex + 1}-trend`,
              item.trend,
              { width: cellWidth - 24, direction: context.direction, language: context.language },
              "caption",
              "token:primary",
              3,
            ),
          ]
        : []),
    ]),
  );
  return container({
    id: blockId,
    role: "semantic-metric-grid",
    width: context.width,
    axis: "row",
    height: "hug",
    gap,
    padding: 0,
    wrap: true,
    children: items,
  });
}

function renderBlock(
  block: SemanticScreenBlockV1,
  index: number,
  context: {
    width: number;
    gap: number;
    columns: number;
    direction: "ltr" | "rtl";
    language: ProjectVisualLanguageV1;
    family: SemanticScreenSpecV1["visualIntent"]["layoutFamily"];
  },
): ContainerNode {
  const blockId = `block-${index + 1}-${safeNodeId(block.id, `section-${index + 1}`)}`;
  const titleText = "title" in block ? block.title : undefined;
  const bodyWidth = context.width - 24;
  const kids: DesignProgramNode[] = [];
  const addTitle = (value: string | undefined) => {
    if (value)
      kids.push(
        label(
          `${blockId}-heading`,
          value,
          { width: bodyWidth, direction: context.direction, language: context.language },
          "heading",
          "token:text",
          block.priority,
        ),
      );
  };
  const addBody = (
    id: string,
    value: string,
    role: NonNullable<TextRole> = "body",
    color = "token:muted",
  ) =>
    kids.push(
      label(
        id,
        value,
        { width: bodyWidth, direction: context.direction, language: context.language },
        role,
        color,
        block.priority,
      ),
    );
  const accent = context.family === "editorial" || context.family === "content-first";

  if (block.type === "hero") {
    kids.push(
      label(
        `${blockId}-title`,
        block.title,
        { width: bodyWidth, direction: context.direction, language: context.language },
        context.family === "editorial" ? "display" : "title",
        "token:text",
        block.priority,
      ),
    );
    addBody(`${blockId}-summary`, block.summary ?? "", "body");
    if (!block.summary) kids.pop();
    if (block.action)
      kids.push(
        actionControl(`${blockId}-action`, block.action.label, bodyWidth, context.direction, true),
      );
    if (accent)
      kids.push({
        type: "rectangle",
        id: `${blockId}-accent`,
        name: "Hierarchy accent",
        semanticRole: "hierarchy-accent",
        interaction: "none",
        width: fixed(Math.max(48, Math.min(96, bodyWidth / 3))),
        height: fixed(4),
        fill: "token:accent",
        cornerRadius: 2,
      });
    return container({
      id: blockId,
      role: "semantic-hero",
      width: context.width,
      gap: context.gap,
      padding: context.family === "editorial" ? 20 : 16,
      background: context.family === "commerce" ? "token:raised-surface" : undefined,
      children: kids,
    });
  }
  if (block.type === "metrics") return metricGrid(block, index, context);
  if (block.type === "collection" || block.type === "list" || block.type === "messages") {
    addTitle(titleText);
    const useGrid =
      block.type === "collection" && block.presentation === "cards" && context.columns > 1;
    const columns = useGrid ? context.columns : 1;
    const collectionWidth = context.width - 24;
    const cellWidth = Math.floor((collectionWidth - context.gap * (columns - 1)) / columns);
    const entryCard = (
      id: string,
      children: DesignProgramNode[],
      raised = false,
      role = "semantic-list-entry",
    ) => card(id, cellWidth, children, raised ? "token:raised-surface" : "token:surface", role);
    const rows: ContainerNode[] =
      block.type === "messages"
        ? block.items.map((item, itemIndex) =>
            entryCard(
              `${blockId}-entry-${itemIndex + 1}`,
              [
                label(
                  `${blockId}-author-${itemIndex + 1}`,
                  item.author,
                  {
                    width: cellWidth - 24,
                    direction: context.direction,
                    language: context.language,
                  },
                  "label",
                  "token:text",
                  item.unread ? 2 : 4,
                ),
                label(
                  `${blockId}-message-${itemIndex + 1}`,
                  item.message,
                  {
                    width: cellWidth - 24,
                    direction: context.direction,
                    language: context.language,
                  },
                  "body",
                  "token:muted",
                  4,
                ),
                label(
                  `${blockId}-time-${itemIndex + 1}`,
                  item.time,
                  {
                    width: cellWidth - 24,
                    direction: context.direction,
                    language: context.language,
                  },
                  "caption",
                  "token:muted",
                  5,
                ),
              ],
              item.unread,
              "message-entry",
            ),
          )
        : block.type === "collection"
          ? block.items.map((item, itemIndex) => {
              const itemChildren: DesignProgramNode[] = [
                label(
                  `${blockId}-item-title-${itemIndex + 1}`,
                  item.title,
                  {
                    width: cellWidth - 24,
                    direction: context.direction,
                    language: context.language,
                  },
                  "label",
                  "token:text",
                  3,
                ),
              ];
              if (item.detail)
                itemChildren.push(
                  label(
                    `${blockId}-item-detail-${itemIndex + 1}`,
                    item.detail,
                    {
                      width: cellWidth - 24,
                      direction: context.direction,
                      language: context.language,
                    },
                    "body",
                    "token:muted",
                    4,
                  ),
                );
              if (item.value)
                itemChildren.push(
                  label(
                    `${blockId}-item-value-${itemIndex + 1}`,
                    item.value,
                    {
                      width: cellWidth - 24,
                      direction: context.direction,
                      language: context.language,
                    },
                    "label",
                    "token:primary",
                    3,
                  ),
                );
              if (item.tag)
                itemChildren.push(
                  label(
                    `${blockId}-item-tag-${itemIndex + 1}`,
                    item.tag,
                    {
                      width: cellWidth - 24,
                      direction: context.direction,
                      language: context.language,
                    },
                    "caption",
                    "token:primary",
                    4,
                  ),
                );
              if (item.imageSlotLabel)
                itemChildren.push(
                  container({
                    id: `${blockId}-media-${itemIndex + 1}`,
                    role: "labeled-image-placeholder",
                    width: cellWidth - 24,
                    height: 72,
                    background: "token:raised-surface",
                    padding: 8,
                    children: [
                      textNode({
                        id: `${blockId}-media-label-${itemIndex + 1}`,
                        text: `Image slot · ${item.imageSlotLabel}`,
                        role: "caption",
                        fontSize: context.language.typography.captionSize,
                        color: "token:muted",
                        width: cellWidth - 40,
                        direction: context.direction,
                      }),
                    ],
                  }),
                );
              return entryCard(`${blockId}-entry-${itemIndex + 1}`, itemChildren);
            })
          : block.items.map((item, itemIndex) => {
              const itemChildren: DesignProgramNode[] = [
                label(
                  `${blockId}-item-title-${itemIndex + 1}`,
                  item.title,
                  {
                    width: cellWidth - 24,
                    direction: context.direction,
                    language: context.language,
                  },
                  "label",
                  "token:text",
                  3,
                ),
              ];
              if (item.detail)
                itemChildren.push(
                  label(
                    `${blockId}-item-detail-${itemIndex + 1}`,
                    item.detail,
                    {
                      width: cellWidth - 24,
                      direction: context.direction,
                      language: context.language,
                    },
                    "body",
                    "token:muted",
                    4,
                  ),
                );
              if (item.trailing)
                itemChildren.push(
                  label(
                    `${blockId}-item-trailing-${itemIndex + 1}`,
                    item.trailing,
                    {
                      width: cellWidth - 24,
                      direction: context.direction,
                      language: context.language,
                    },
                    "caption",
                    "token:muted",
                    5,
                  ),
                );
              return entryCard(`${blockId}-entry-${itemIndex + 1}`, itemChildren);
            });
    const itemsContainer = container({
      id: `${blockId}-items`,
      role: block.type === "messages" ? "message-list" : "semantic-collection",
      width: collectionWidth,
      axis: useGrid ? "row" : "column",
      gap: context.gap,
      padding: 0,
      wrap: useGrid,
      children: rows,
    });
    return container({
      id: blockId,
      role:
        block.type === "messages"
          ? "semantic-messaging"
          : block.type === "collection"
            ? "semantic-collection-section"
            : "semantic-list-section",
      width: context.width,
      gap: context.gap,
      padding: 12,
      background: context.family === "utility-dense" ? "token:raised-surface" : undefined,
      children: [...kids, itemsContainer],
    });
  }
  if (block.type === "timeline") {
    addTitle(block.title);
    for (const [itemIndex, event] of block.events.entries()) {
      const eventChildren: DesignProgramNode[] = [
        label(
          `${blockId}-event-title-${itemIndex + 1}`,
          event.title,
          { width: bodyWidth, direction: context.direction, language: context.language },
          "label",
          event.state === "current" ? "token:primary" : "token:text",
          event.state === "current" ? 2 : 4,
        ),
        label(
          `${blockId}-event-time-${itemIndex + 1}`,
          event.time,
          { width: bodyWidth, direction: context.direction, language: context.language },
          "caption",
          "token:muted",
          5,
        ),
      ];
      if (event.detail)
        eventChildren.push(
          label(
            `${blockId}-event-detail-${itemIndex + 1}`,
            event.detail,
            { width: bodyWidth, direction: context.direction, language: context.language },
            "body",
            "token:muted",
            4,
          ),
        );
      kids.push(
        container({
          id: `${blockId}-event-${itemIndex + 1}`,
          role: `timeline-${event.state}`,
          width: context.width - 24,
          gap: 4,
          padding: 10,
          background: event.state === "current" ? "token:raised-surface" : undefined,
          children: eventChildren,
        }),
      );
    }
    return container({
      id: blockId,
      role: "semantic-timeline",
      width: context.width,
      gap: context.gap,
      background: context.family === "content-first" ? "token:surface" : undefined,
      children: kids,
    });
  }
  if (block.type === "search") {
    kids.push(
      label(
        `${blockId}-label`,
        block.label,
        { width: bodyWidth, direction: context.direction, language: context.language },
        "label",
        "token:text",
        3,
      ),
    );
    kids.push(
      container({
        id: `${blockId}-input`,
        role: "search-input",
        width: context.width - 24,
        height: SEMANTIC_LAYOUT_RULES.controlSizing.preferredExtent,
        padding: 10,
        background: "token:surface",
        interaction: "input",
        children: [
          textNode({
            id: `${blockId}-placeholder`,
            text: block.placeholder,
            role: "body",
            fontSize: context.language.typography.bodySize,
            color: "token:muted",
            width: bodyWidth - 20,
            direction: context.direction,
          }),
        ],
      }),
    );
    if (block.filters.length) {
      const filterNodes = block.filters.map((filter, filterIndex) =>
        container({
          id: `${blockId}-filter-${filterIndex + 1}`,
          role: "filter-chip",
          width: "fill",
          minWidth: 44,
          height: 44,
          padding: 8,
          background: "token:raised-surface",
          interaction: "button",
          children: [
            textNode({
              id: `${blockId}-filter-label-${filterIndex + 1}`,
              text: filter,
              role: "caption",
              fontSize: context.language.typography.captionSize,
              width: bodyWidth / Math.min(3, block.filters.length),
              direction: context.direction,
            }),
          ],
        }),
      );
      kids.push(
        container({
          id: `${blockId}-filters`,
          role: "filter-group",
          width: context.width - 24,
          axis: "row",
          gap: 8,
          padding: 0,
          wrap: true,
          children: filterNodes,
        }),
      );
    }
    return container({
      id: blockId,
      role: "semantic-search",
      width: context.width,
      gap: context.gap,
      background: "token:raised-surface",
      children: kids,
    });
  }
  if (block.type === "form") {
    const formPadding = context.family === "focused-form" ? 20 : 12;
    const formContentWidth = context.width - formPadding * 2;
    addTitle(block.title);
    for (const [fieldIndex, field] of block.fields.entries()) {
      const fieldLabel = label(
        `${blockId}-field-label-${fieldIndex + 1}`,
        field.label,
        { width: bodyWidth, direction: context.direction, language: context.language },
        "label",
        "token:text",
        4,
      );
      const controlChildren = field.placeholder
        ? [
            label(
              `${blockId}-field-placeholder-${fieldIndex + 1}`,
              field.placeholder,
              { width: bodyWidth - 20, direction: context.direction, language: context.language },
              "body",
              "token:muted",
              5,
            ),
          ]
        : [];
      const fieldChildren: DesignProgramNode[] = [
        fieldLabel,
        container({
          id: `${blockId}-control-${fieldIndex + 1}`,
          role: `form-${field.kind}-control`,
          width: formContentWidth,
          height:
            field.kind === "multiline" ? 96 : SEMANTIC_LAYOUT_RULES.controlSizing.preferredExtent,
          padding: 10,
          background: "token:surface",
          interaction: "input",
          children: controlChildren,
        }),
      ];
      if (field.hint)
        fieldChildren.push(
          label(
            `${blockId}-field-hint-${fieldIndex + 1}`,
            field.hint,
            { width: bodyWidth, direction: context.direction, language: context.language },
            "caption",
            "token:muted",
            5,
          ),
        );
      kids.push(
        container({
          id: `${blockId}-field-${fieldIndex + 1}`,
          role: `form-field${field.required ? "-required" : ""}`,
          width: formContentWidth,
          gap: 6,
          padding: 0,
          children: fieldChildren,
        }),
      );
    }
    kids.push(
      actionControl(
        `${blockId}-submit`,
        block.submitLabel,
        formContentWidth,
        context.direction,
        true,
      ),
    );
    return container({
      id: blockId,
      role: "semantic-form",
      width: context.width,
      gap: 12,
      padding: formPadding,
      background: "token:raised-surface",
      children: kids,
    });
  }
  if (block.type === "navigation") {
    const controls = block.items.map((item, itemIndex) =>
      container({
        id: `${blockId}-item-${itemIndex + 1}`,
        role: "navigation-item",
        width: "fill",
        minWidth: 44,
        height: 48,
        padding: 8,
        background: item.active ? "token:raised-surface" : undefined,
        interaction: "navigation",
        children: [
          textNode({
            id: `${blockId}-label-${itemIndex + 1}`,
            text: item.label,
            role: "caption",
            fontSize: context.language.typography.captionSize,
            weight: item.active ? "semibold" : "regular",
            color: item.active ? "token:primary" : "token:muted",
            width: bodyWidth / block.items.length,
            direction: context.direction,
          }),
        ],
      }),
    );
    return container({
      id: blockId,
      role: "semantic-navigation",
      width: context.width,
      height: 56,
      axis: "row",
      gap: 4,
      padding: 4,
      background: "token:surface",
      children: controls,
    });
  }
  if (block.type === "tabs") {
    if (block.activeIndex >= block.items.length) throw new Error("unsupported_active_tab");
    const controls = block.items.map((item, itemIndex) =>
      container({
        id: `${blockId}-tab-${itemIndex + 1}`,
        role: "tab",
        width: "fill",
        minWidth: 44,
        height: 48,
        padding: 8,
        background: block.activeIndex === itemIndex ? "token:raised-surface" : undefined,
        interaction: "navigation",
        children: [
          textNode({
            id: `${blockId}-tab-label-${itemIndex + 1}`,
            text: item,
            role: "label",
            fontSize: context.language.typography.captionSize,
            color: block.activeIndex === itemIndex ? "token:primary" : "token:muted",
            width: bodyWidth / block.items.length,
            direction: context.direction,
          }),
        ],
      }),
    );
    return container({
      id: blockId,
      role: "semantic-tabs",
      width: context.width,
      height: 56,
      axis: "row",
      gap: 4,
      padding: 4,
      background: "token:surface",
      children: controls,
    });
  }
  if (block.type === "chart-summary") {
    addTitle(block.title);
    addBody(`${blockId}-summary`, block.summary, "body");
    const max = Math.max(...block.points.map(({ value }) => value), 1);
    const chartContentWidth = context.width - 32;
    const columns = Math.min(context.columns, block.points.length);
    const cellWidth = Math.floor((chartContentWidth - context.gap * (columns - 1)) / columns);
    const bars = block.points.map((point, pointIndex) => {
      const ratio = point.value / max;
      const barHeight = Math.max(8, Math.round(64 * ratio));
      return container({
        id: `${blockId}-point-${pointIndex + 1}`,
        role: "chart-series-point",
        width: cellWidth,
        gap: 6,
        padding: 8,
        children: [
          {
            type: "rectangle",
            id: `${blockId}-bar-${pointIndex + 1}`,
            name: "Data bar",
            semanticRole: "chart-bar",
            interaction: "none",
            width: fixed(Math.max(20, cellWidth - 40)),
            height: fixed(barHeight),
            fill: pointIndex === block.points.length - 1 ? "token:accent" : "token:primary",
            cornerRadius: 4,
          },
          label(
            `${blockId}-point-label-${pointIndex + 1}`,
            point.label,
            { width: cellWidth - 16, direction: context.direction, language: context.language },
            "caption",
            "token:muted",
            5,
          ),
        ],
      });
    });
    kids.push(
      container({
        id: `${blockId}-chart`,
        role: "semantic-chart",
        width: chartContentWidth,
        axis: "row",
        gap: context.gap,
        padding: 0,
        wrap: bars.length > columns,
        children: bars,
      }),
    );
    return container({
      id: blockId,
      role: "semantic-chart-summary",
      width: context.width,
      gap: context.gap,
      padding: 16,
      background: "token:surface",
      children: kids,
    });
  }
  if (block.type === "detail") {
    addTitle(block.title);
    if (block.summary) addBody(`${blockId}-summary`, block.summary, "body");
    const detailContentWidth = context.width - 32;
    const detailLabelWidth = Math.floor((detailContentWidth - 16) / 2);
    for (const [attributeIndex, attribute] of block.attributes.entries())
      kids.push(
        container({
          id: `${blockId}-attribute-${attributeIndex + 1}`,
          role: "detail-attribute",
          width: detailContentWidth,
          axis: "row",
          gap: 8,
          padding: 8,
          background: attributeIndex % 2 === 0 ? "token:raised-surface" : undefined,
          children: [
            textNode({
              id: `${blockId}-attribute-label-${attributeIndex + 1}`,
              text: attribute.label,
              role: "caption",
              fontSize: context.language.typography.captionSize,
              color: "token:muted",
              width: detailLabelWidth,
              direction: context.direction,
            }),
            textNode({
              id: `${blockId}-attribute-value-${attributeIndex + 1}`,
              text: attribute.value,
              role: "body",
              fontSize: context.language.typography.bodySize,
              width: detailLabelWidth,
              direction: context.direction,
            }),
          ],
        }),
      );
    return container({
      id: blockId,
      role: "semantic-detail",
      width: context.width,
      gap: context.gap,
      padding: 16,
      background: context.family === "content-first" ? "token:surface" : undefined,
      children: kids,
    });
  }
  if (block.type === "state") {
    addTitle(block.title);
    addBody(`${blockId}-description`, block.description, "body");
    if (block.actionLabel)
      kids.push(
        actionControl(
          `${blockId}-action`,
          block.actionLabel,
          bodyWidth,
          context.direction,
          block.state === "error" || block.state === "empty",
        ),
      );
    return container({
      id: blockId,
      role: `semantic-state-${block.state}`,
      width: context.width,
      gap: context.gap,
      padding: 20,
      background: "token:raised-surface",
      children: kids,
    });
  }
  if (block.type === "profile") {
    addTitle(block.title);
    if (block.subtitle) addBody(`${blockId}-subtitle`, block.subtitle, "body");
    const profileContentWidth = context.width - 32;
    const profileLabelWidth = Math.floor((profileContentWidth - 16) / 2);
    for (const [attributeIndex, attribute] of block.attributes.entries())
      kids.push(
        container({
          id: `${blockId}-profile-field-${attributeIndex + 1}`,
          role: "profile-attribute",
          width: profileContentWidth,
          axis: "row",
          gap: 8,
          padding: 8,
          children: [
            textNode({
              id: `${blockId}-profile-label-${attributeIndex + 1}`,
              text: attribute.label,
              role: "caption",
              fontSize: context.language.typography.captionSize,
              color: "token:muted",
              width: profileLabelWidth,
              direction: context.direction,
            }),
            textNode({
              id: `${blockId}-profile-value-${attributeIndex + 1}`,
              text: attribute.value,
              role: "body",
              fontSize: context.language.typography.bodySize,
              width: profileLabelWidth,
              direction: context.direction,
            }),
          ],
        }),
      );
    return container({
      id: blockId,
      role: "semantic-profile",
      width: context.width,
      gap: context.gap,
      padding: 16,
      background: "token:surface",
      children: kids,
    });
  }
  if (block.type === "actions") {
    const controls = block.items.map((item, itemIndex) =>
      actionControl(
        `${blockId}-action-${itemIndex + 1}`,
        item.label,
        bodyWidth,
        context.direction,
        item.emphasis === "primary",
      ),
    );
    return container({
      id: blockId,
      role: "semantic-action-group",
      width: context.width,
      axis: context.width > 700 && controls.length > 1 ? "row" : "column",
      gap: context.gap,
      padding: 0,
      children: controls,
    });
  }
  return container({
    id: blockId,
    role: "semantic-section",
    width: context.width,
    gap: context.gap,
    children: kids,
  });
}

function stableDigest(source: string): string {
  let high = 0xcbf29ce4;
  let low = 0x84222325;
  for (let index = 0; index < source.length; index++) {
    const product = ((low ^ source.charCodeAt(index)) >>> 0) * 0x1b3;
    high =
      (Math.imul(high, 0x1b3) +
        (((low ^ source.charCodeAt(index)) >>> 0) << 8) +
        Math.floor(product / 0x100000000)) >>>
      0;
    low = product >>> 0;
  }
  return `semc1-${high.toString(16).padStart(8, "0")}${low.toString(16).padStart(8, "0")}`;
}

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([name, child]) => [name, canonical(child)]),
    );
  return value;
}

function diagnostic(
  phase: SemanticCompilerDiagnostic["phase"],
  code: string,
  path = "spec",
): SemanticCompilerDiagnostic {
  return {
    phase,
    code: /^[a-z0-9_-]{1,80}$/u.test(code) ? code : "compiler_error",
    path: path.slice(0, 160),
  };
}

export function compileSemanticScreen(
  value: unknown,
  context: SemanticScreenCompilerContext,
): SemanticCompileResult {
  const parsed = SemanticScreenSpecV1Schema.safeParse(value);
  if (!parsed.success)
    return {
      success: false,
      compilerVersion: SEMANTIC_SCREEN_COMPILER_VERSION,
      diagnostics: parsed.error.issues
        .slice(0, 12)
        .map((issue) =>
          diagnostic(
            "SEMANTIC_INVALID",
            "schema_invalid",
            issue.path.map(String).join(".") || "spec",
          ),
        ),
    };
  const spec = parsed.data;
  const profileMismatch =
    spec.screenId !== context.screenPlan.screenId ||
    spec.targetDevice !== context.screenPlan.viewport.preset ||
    (spec.language === "fa-IR") !== context.plan.locale.toLocaleLowerCase().startsWith("fa") ||
    spec.direction !== context.plan.direction ||
    spec.layout.scroll !== context.screenPlan.scroll;
  if (profileMismatch)
    return {
      success: false,
      compilerVersion: SEMANTIC_SCREEN_COMPILER_VERSION,
      diagnostics: [
        diagnostic(
          "SEMANTIC_INVALID",
          "plan_profile_mismatch",
          "spec.screenId|targetDevice|language|direction|layout.scroll",
        ),
      ],
    };
  if (JSON.stringify(spec).length > SEMANTIC_SCREEN_LIMITS.totalSerializedChars)
    return {
      success: false,
      compilerVersion: SEMANTIC_SCREEN_COMPILER_VERSION,
      diagnostics: [diagnostic("SEMANTIC_INVALID", "response_size_limit", "spec")],
    };

  const viewport = context.screenPlan.viewport;
  const direction = context.plan.direction;
  const language = context.visualLanguageV1;
  const width = viewport.width - SEMANTIC_LAYOUT_RULES[spec.targetDevice].contentInset * 2;
  const scale = language.spacingScale;
  const gap =
    spec.visualIntent.density === "high"
      ? SEMANTIC_LAYOUT_RULES.spacing.compact
      : spec.visualIntent.density === "low"
        ? SEMANTIC_LAYOUT_RULES.spacing.spacious
        : SEMANTIC_LAYOUT_RULES.spacing.comfortable;
  const columns =
    spec.targetDevice === "mobile"
      ? spec.layout.intent === "columns"
        ? SEMANTIC_LAYOUT_RULES.mobile.metricColumns
        : 1
      : spec.layout.intent === "stack"
        ? 1
        : Math.min(
            SEMANTIC_LAYOUT_RULES.desktop.maxColumns,
            spec.layout.intent === "split" ? 2 : 3,
          );
  const blockById = new Map(spec.blocks.map((block) => [block.id, block]));
  const ordered = spec.layout.readingOrder
    .map((id) => blockById.get(id))
    .filter((block): block is SemanticScreenBlockV1 => Boolean(block));
  const renderContext = {
    width,
    gap,
    columns,
    direction,
    language,
    family: spec.visualIntent.layoutFamily,
  };
  const plannedRegions = context.screenPlan.regions;
  if (ordered.length < plannedRegions.length)
    return {
      success: false,
      compilerVersion: SEMANTIC_SCREEN_COMPILER_VERSION,
      diagnostics: [diagnostic("SEMANTIC_INVALID", "planned_region_coverage", "blocks")],
    };
  const regionBlocks = plannedRegions.map(
    () => [] as Array<{ block: SemanticScreenBlockV1; index: number }>,
  );
  ordered.forEach((block, index) => {
    const regionIndex = Math.min(
      plannedRegions.length - 1,
      Math.floor((index * plannedRegions.length) / ordered.length),
    );
    regionBlocks[regionIndex]!.push({ block, index });
  });
  const rootChildren: ContainerNode[] = plannedRegions.map((region, regionIndex) => {
    const entries = regionBlocks[regionIndex]!;
    const children: DesignProgramNode[] = [];
    if (regionIndex === 0 && !ordered.some((block) => block.type === "hero")) {
      children.push(
        container({
          id: "semantic-screen-title",
          role: "semantic-screen-heading",
          width,
          gap: 8,
          padding: 8,
          children: [
            label(
              "semantic-screen-title-text",
              spec.title,
              { width: width - 16, direction, language },
              "title",
              "token:text",
              2,
            ),
          ],
        }),
      );
    }
    for (let entryIndex = 0; entryIndex < entries.length;) {
      const entry = entries[entryIndex]!;
      const next = entries[entryIndex + 1];
      if (
        spec.targetDevice === "desktop" &&
        spec.layout.intent === "split" &&
        next &&
        entry.block.type !== "navigation" &&
        entry.block.type !== "actions" &&
        next.block.type !== "navigation" &&
        next.block.type !== "actions" &&
        next.block.type !== "hero"
      ) {
        const pairWidth = Math.floor((width - gap) / 2);
        const first = renderBlock(entry.block, entry.index, {
          ...renderContext,
          width: pairWidth,
          columns: 1,
        });
        const second = renderBlock(next.block, next.index, {
          ...renderContext,
          width: pairWidth,
          columns: 1,
        });
        children.push(
          container({
            id: `semantic-split-${entry.index + 1}`,
            role: "semantic-split-layout",
            width,
            axis: "row",
            height: "hug",
            gap,
            padding: 0,
            children: [first, second],
          }),
        );
        entryIndex += 2;
        continue;
      }
      children.push(renderBlock(entry.block, entry.index, renderContext));
      entryIndex++;
    }
    return container({
      id: `planned-region-${regionIndex + 1}`,
      role: region.semanticRole,
      width,
      gap: SEMANTIC_LAYOUT_RULES.spacing.section,
      padding: 0,
      children,
    });
  });

  const visual = language.colorRoles;
  const archetype =
    spec.screenKind === "catalog" || spec.screenKind === "search"
      ? "catalog-list"
      : spec.screenKind === "detail"
        ? "detail-reading"
        : spec.screenKind === "form"
          ? "form-first"
          : spec.screenKind === "timeline"
            ? "multi-panel"
            : spec.screenKind === "onboarding"
              ? "editorial"
              : spec.screenKind === "messaging" ||
                  spec.screenKind === "settings" ||
                  spec.screenKind === "profile"
                ? "task-focused"
                : (spec.screenKind === "overview" || spec.screenKind === "analytics") &&
                    spec.visualIntent.layoutFamily === "analytics"
                  ? "data-dense"
                  : spec.screenKind === "overview"
                    ? "multi-panel"
                    : "custom";
  const regionNodes = rootChildren
    .filter((node): node is ContainerNode => node.type === "container")
    .slice(0, 6);
  const program = {
    programVersion: 1 as const,
    id: context.plan.projectId,
    revision: 1,
    goal: context.plan.productPurpose,
    audience: context.plan.audience,
    locale: { language: context.plan.locale, direction },
    visualIntent:
      `${spec.visualIntent.layoutFamily}; ${spec.visualIntent.mood}; ${spec.visualIntent.emphasis}; ${spec.visualIntent.distinctiveness}`.slice(
        0,
        500,
      ),
    visualLanguageV1: language,
    contentProvenance:
      context.plan.contentSamplePolicy === "clearly-illustrative"
        ? ("synthetic-illustrative" as const)
        : ("user-provided" as const),
    requiredCapabilities: [
      "native-text" as const,
      "auto-layout" as const,
      ...(direction === "rtl" ? ["rtl" as const] : []),
      ...(spec.layout.scroll === "vertical" ? ["vertical-scroll" as const] : []),
    ],
    tokens: {
      colors: {
        page: visual.page,
        background: visual.page,
        surface: visual.surface,
        "raised-surface": visual.raisedSurface,
        primary: visual.primary,
        accent: visual.accent,
        text: visual.text,
        muted: visual.mutedText,
        border: visual.border,
      },
      spacing: scale,
      headingFont: language.typography.headingFont,
      bodyFont: language.typography.bodyFont,
    },
    references: [],
    screens: [
      {
        id: context.screenPlan.screenId,
        title: context.screenPlan.name,
        purpose: context.screenPlan.purpose,
        order: context.screenPlan.order,
        viewport,
        scroll: spec.layout.scroll,
        dependsOn: [],
        compositionV1: {
          version: 1 as const,
          archetype,
          decisionTrace:
            `${spec.visualIntent.layoutFamily} layout with ${spec.visualIntent.density} content density and ${spec.visualIntent.emphasis} emphasis.`.slice(
              0,
              240,
            ),
          variationSeed: `sem-${stableDigest(`${context.plan.taskId}:${spec.screenId}`).slice(-16)}`,
          focusNodeId: regionNodes[0]?.id ?? "semantic-screen-title",
          responsiveIntent:
            `${spec.targetDevice} ${spec.layout.intent} profile; RTL-aware ordering is applied by the shared renderer adapter.`.slice(
              0,
              160,
            ),
          regions: regionNodes.map((node, index) => ({
            nodeId: node.id,
            semanticRole: node.semanticRole,
            priority: Math.min(index + 1, 6),
            visualWeight: index === 0 ? 6 : 4,
            contentKind: "text" as const,
          })),
          entityRefs: context.screenPlan.entityRefs,
          approvedAssetsUsed: [],
        },
        root: container({
          id: "semantic-screen-root",
          role: "screen-layout",
          sizing: "root",
          width,
          height: viewport.height - SEMANTIC_LAYOUT_RULES[spec.targetDevice].contentInset * 2,
          gap: SEMANTIC_LAYOUT_RULES.spacing.section,
          padding: 0,
          children: rootChildren,
        }),
      },
    ],
  };
  const checkedSchema = DesignProgramV1Schema.safeParse(program);
  if (!checkedSchema.success)
    return {
      success: false,
      compilerVersion: SEMANTIC_SCREEN_COMPILER_VERSION,
      diagnostics: checkedSchema.error.issues
        .slice(0, 12)
        .map((issue) =>
          diagnostic(
            "COMPILER_LAYOUT_INVALID",
            "renderer_schema_invalid",
            issue.path.map(String).join(".") || "program",
          ),
        ),
    };
  const normalized = normalizeDesignProgramLayout(checkedSchema.data).program;
  const nativeReady = parseDesignProgram(normalized);
  if (!nativeReady.success) {
    const unsupported = nativeReady.findings.some(({ code }) => code.startsWith("unsupported_"));
    return {
      success: false,
      compilerVersion: SEMANTIC_SCREEN_COMPILER_VERSION,
      diagnostics: nativeReady.findings
        .slice(0, 12)
        .map(({ code, path }) =>
          diagnostic(unsupported ? "COMPILER_UNSUPPORTED" : "COMPILER_LAYOUT_INVALID", code, path),
        ),
    };
  }
  if (nativeReady.nodeCount > DESIGN_PROGRAM_LIMITS.nodes)
    return {
      success: false,
      compilerVersion: SEMANTIC_SCREEN_COMPILER_VERSION,
      diagnostics: [
        diagnostic("COMPILER_LAYOUT_INVALID", "native_node_limit", "program.screens[0].root"),
      ],
    };
  const deterministicDigest = stableDigest(
    JSON.stringify(
      canonical({
        compilerVersion: SEMANTIC_SCREEN_COMPILER_VERSION,
        spec,
        plan: {
          taskId: context.plan.taskId,
          projectId: context.plan.projectId,
          screen: context.screenPlan,
          visualLanguageV1: language,
        },
        program: nativeReady.data,
      }),
    ),
  );
  return {
    success: true,
    program: nativeReady.data,
    compilerVersion: SEMANTIC_SCREEN_COMPILER_VERSION,
    deterministicDigest,
    blockCount: spec.blocks.length,
  };
}
