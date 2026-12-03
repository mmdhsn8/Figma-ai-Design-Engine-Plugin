import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  CHAT_FUNCTION_TOOLS,
  ComposeSemanticScreenActionSchema,
  chatFunctionToolsForState,
  parseUniversalProviderResponse,
} from "../src/shared/chat-tools.js";
import { compileDesignProgram } from "../src/shared/design-program-adapter.js";
import { parseDesignProgram } from "../src/shared/design-program.js";
import type { DesignProgramNode } from "../src/shared/design-program.js";
import {
  SEMANTIC_LAYOUT_RULES,
  SEMANTIC_SCREEN_COMPILER_VERSION,
  SemanticScreenSpecV1Schema,
  compileSemanticScreen,
} from "../src/shared/semantic-screen.js";
import {
  SEMANTIC_SCREEN_GALLERY,
  semanticScreenGalleryFixture,
} from "./fixtures/semantic-screen-gallery.js";

describe("semantic screen compiler", () => {
  it("compiles the bilingual multi-domain gallery to the existing native-ready renderer contract", () => {
    const exercisedBlocks = new Set<string>();
    const snapshots: Array<{
      domain: string;
      device: string;
      locale: string;
      screenKind: string;
      family: string;
      layoutIntent: string;
      blockTypes: string[];
      nativeNodes: number;
      regions: string[];
    }> = [];
    for (const fixture of SEMANTIC_SCREEN_GALLERY) {
      const { context, spec } = semanticScreenGalleryFixture(
        fixture.domain,
        fixture.targetDevice,
        fixture.locale,
        "viewport" in fixture ? fixture.viewport : undefined,
      );
      const result = compileSemanticScreen(spec, context);
      if (!result.success)
        throw new Error(
          `${fixture.domain}/${fixture.targetDevice}/${fixture.locale}: ${JSON.stringify(result.diagnostics)}`,
        );
      expect(result.compilerVersion).toBe(SEMANTIC_SCREEN_COMPILER_VERSION);
      const again = compileSemanticScreen(spec, context);
      expect(again).toMatchObject({
        success: true,
        deterministicDigest: result.deterministicDigest,
        program: result.program,
      });
      expect(SemanticScreenSpecV1Schema.safeParse(spec).success).toBe(true);
      expect(parseDesignProgram(result.program).success).toBe(true);
      expect(compileDesignProgram(result.program).success).toBe(true);
      expect(result.program.screens).toHaveLength(1);
      expect(result.program.screens[0]?.id).toBe(context.screenPlan.screenId);
      const outputNodes: DesignProgramNode[] = [];
      const root = result.program.screens[0]!.root;
      const collect = (node: DesignProgramNode) => {
        outputNodes.push(node);
        if (node.type === "container") node.children.forEach(collect);
      };
      collect(root);
      expect(root).toMatchObject({ width: { mode: "fixed" }, height: { mode: "fixed" } });
      if (root.type === "container")
        expect(root.children[0]).toMatchObject({
          width: { mode: "fixed" },
          height: { mode: "hug" },
        });
      expect(outputNodes.find(({ type }) => type === "text")).toMatchObject({
        width: { mode: "fill" },
        height: { mode: "hug" },
      });
      const interactiveContainer = outputNodes.find(
        (node) =>
          node.type === "container" && node.interaction !== "none" && node.width.mode === "fill",
      );
      expect(interactiveContainer).toMatchObject({
        width: { mode: "fill" },
        height: { mode: "fixed" },
      });
      expect(
        result.program.screens[0]?.compositionV1?.regions.map(({ semanticRole }) => semanticRole),
      ).toEqual(context.screenPlan.regions.map(({ semanticRole }) => semanticRole));
      expect(
        result.program.screens[0]?.root.type === "container" &&
          result.program.screens[0]?.root.children.map(({ id }) => id),
      ).toEqual(context.screenPlan.regions.map((_, index) => `planned-region-${index + 1}`));
      const ids: string[] = [];
      const walk = (node: (typeof result.program.screens)[number]["root"]) => {
        ids.push(node.id);
        if (node.type === "container") node.children.forEach(walk);
      };
      walk(result.program.screens[0]!.root);
      expect(new Set(ids).size).toBe(ids.length);
      for (const block of spec.blocks) exercisedBlocks.add(block.type);
      const parsed = parseDesignProgram(result.program);
      snapshots.push({
        domain: fixture.domain,
        device: fixture.targetDevice,
        locale: fixture.locale,
        screenKind: spec.screenKind,
        family: spec.visualIntent.layoutFamily,
        layoutIntent: spec.layout.intent,
        blockTypes: spec.blocks.map(({ type }) => type),
        nativeNodes: parsed.success ? parsed.nodeCount : 0,
        regions: context.screenPlan.regions.map(({ semanticRole }) => semanticRole),
      });
    }
    expect([...exercisedBlocks].sort()).toEqual([
      "actions",
      "chart-summary",
      "collection",
      "detail",
      "form",
      "hero",
      "list",
      "messages",
      "metrics",
      "navigation",
      "profile",
      "search",
      "state",
      "tabs",
      "timeline",
    ]);
    expect(snapshots).toHaveLength(10);
    expect(
      snapshots.slice(0, 6).map(
        ({ domain, device, locale, screenKind, family, layoutIntent, blockTypes, regions }) => ({
          domain,
          device,
          locale,
          screenKind,
          family,
          layoutIntent,
          blockTypes,
          regions,
        }),
      ),
    ).toEqual([
      {
        domain: "residential",
        device: "mobile",
        locale: "fa-IR",
        screenKind: "analytics",
        family: "analytics",
        layoutIntent: "split",
        blockTypes: ["hero", "metrics", "timeline", "actions", "navigation"],
        regions: ["heading", "building-summary", "primary-action"],
      },
      {
        domain: "residential",
        device: "desktop",
        locale: "en-US",
        screenKind: "analytics",
        family: "analytics",
        layoutIntent: "split",
        blockTypes: ["hero", "metrics", "timeline", "actions", "navigation"],
        regions: ["heading", "building-summary", "primary-action"],
      },
      {
        domain: "apparel",
        device: "mobile",
        locale: "fa-IR",
        screenKind: "catalog",
        family: "commerce",
        layoutIntent: "columns",
        blockTypes: ["hero", "search", "collection", "tabs", "detail", "form", "list"],
        regions: ["heading", "discovery", "product-review"],
      },
      {
        domain: "apparel",
        device: "desktop",
        locale: "en-US",
        screenKind: "catalog",
        family: "commerce",
        layoutIntent: "columns",
        blockTypes: ["hero", "search", "collection", "tabs", "detail", "form", "list"],
        regions: ["heading", "discovery", "product-review"],
      },
      {
        domain: "healthcare",
        device: "mobile",
        locale: "fa-IR",
        screenKind: "form",
        family: "focused-form",
        layoutIntent: "stack",
        blockTypes: ["profile", "form", "state", "messages", "chart-summary"],
        regions: ["heading", "appointment", "next-action"],
      },
      {
        domain: "healthcare",
        device: "desktop",
        locale: "en-US",
        screenKind: "form",
        family: "focused-form",
        layoutIntent: "stack",
        blockTypes: ["profile", "form", "state", "messages", "chart-summary"],
        regions: ["heading", "appointment", "next-action"],
      },
    ]);
    expect(snapshots.some(({ domain, device }) => domain === "apparel" && device === "mobile")).toBe(true);
    expect(snapshots.some(({ domain }) => domain === "education")).toBe(true);
    expect(snapshots.some(({ domain }) => domain === "logistics")).toBe(true);
    expect(snapshots.every(({ nativeNodes }) => nativeNodes > 20)).toBe(true);
    expect(snapshots.some(({ locale }) => locale === "fa-IR")).toBe(true);
    expect(snapshots.some(({ locale }) => locale === "en-US")).toBe(true);
    expect(SEMANTIC_LAYOUT_RULES.controlSizing.minimumExtent).toBe(44);
  });

  it("fails closed when a semantic spec cannot cover each planned region", () => {
    const { context, spec } = semanticScreenGalleryFixture("residential", "mobile", "fa-IR");
    const insufficient = {
      ...spec,
      blocks: spec.blocks.slice(0, 2),
      layout: { ...spec.layout, readingOrder: spec.layout.readingOrder.slice(0, 2) },
    };
    const result = compileSemanticScreen(insufficient, context);
    expect(result).toMatchObject({
      success: false,
      diagnostics: [{ phase: "SEMANTIC_INVALID", code: "planned_region_coverage", path: "blocks" }],
    });
  });

  it("preserves long Persian copy and rejects a bounded oversized semantic payload", () => {
    const { context, spec } = semanticScreenGalleryFixture("residential", "mobile", "fa-IR");
    const longCopy =
      "درخواست‌های ثبت‌شده، وضعیت پرداخت‌های مشترک و برنامهٔ نگهداری ساختمان در این بخش مرور می‌شوند. "
        .repeat(3)
        .trim();
    const longCopySpec = {
      ...spec,
      blocks: spec.blocks.map((block) =>
        block.type === "hero" ? { ...block, summary: longCopy } : block,
      ),
    };
    const longResult = compileSemanticScreen(longCopySpec, context);
    expect(longResult.success).toBe(true);
    if (longResult.success) {
      const visibleCopy: string[] = [];
      const visit = (node: (typeof longResult.program.screens)[number]["root"]) => {
        if (node.type === "text") visibleCopy.push(node.text);
        if (node.type === "container") node.children.forEach(visit);
      };
      visit(longResult.program.screens[0]!.root);
      expect(visibleCopy).toContain(longCopy);
    }

    const oversizedBlocks = Array.from({ length: 24 }, (_, index) => ({
      id: `messages-${index + 1}`,
      priority: 4,
      type: "messages" as const,
      title: "Illustrative message group",
      items: Array.from({ length: 8 }, () => ({
        author: "Illustrative author",
        message:
          "Example message content with enough bounded copy to exercise the request size guard. ".repeat(
            2,
          ),
        time: "Today",
        unread: false,
      })),
    }));
    const oversized = {
      ...spec,
      blocks: oversizedBlocks,
      layout: { ...spec.layout, readingOrder: oversizedBlocks.map(({ id }) => id) },
    };
    expect(compileSemanticScreen(oversized, context)).toMatchObject({
      success: false,
      diagnostics: [{ phase: "SEMANTIC_INVALID", code: "response_size_limit", path: "spec" }],
    });
  });

  it("derives the semantic provider parameters from the same strict runtime schema", () => {
    const expected = structuredClone(
      z.toJSONSchema(ComposeSemanticScreenActionSchema, { target: "draft-7" }),
    ) as Record<string, unknown>;
    delete expected.$schema;
    const properties = expected.properties as Record<string, unknown>;
    delete properties.tool;
    if (Array.isArray(expected.required))
      expected.required = expected.required.filter((field) => field !== "tool");
    const actual = CHAT_FUNCTION_TOOLS.find(({ name }) => name === "compose_semantic_screen_v1");
    expect(actual?.parameters).toEqual(expected);
    expect(
      chatFunctionToolsForState("UNIVERSAL_SEMANTIC_COMPOSING").map(({ name }) => name),
    ).toEqual(["compose_semantic_screen_v1"]);
    expect(chatFunctionToolsForState("UNIVERSAL_SEMANTIC_REPAIR").map(({ name }) => name)).toEqual([
      "repair_semantic_screen_v1",
    ]);

    const { spec } = semanticScreenGalleryFixture("apparel", "mobile", "fa-IR");
    const valid = {
      type: "function_call" as const,
      call_id: "semantic-compose-001",
      name: "compose_semantic_screen_v1",
      arguments: JSON.stringify({ screenId: spec.screenId, spec }),
    };
    expect(parseUniversalProviderResponse([valid], "UNIVERSAL_SEMANTIC_COMPOSING")).toMatchObject({
      kind: "tool_calls",
      calls: [{ action: { screenId: "screen-01", spec } }],
    });
    const mismatch = { ...valid, arguments: JSON.stringify({ screenId: "screen-02", spec }) };
    expect(
      parseUniversalProviderResponse([mismatch], "UNIVERSAL_SEMANTIC_COMPOSING"),
    ).toMatchObject({
      kind: "tool_validation",
      issues: [{ fieldPaths: ["arguments.spec.screenId"] }],
    });
    const extraNativeField = {
      ...valid,
      arguments: JSON.stringify({
        screenId: spec.screenId,
        spec: { ...spec, nodeIds: ["forbidden"] },
      }),
    };
    expect(
      parseUniversalProviderResponse([extraNativeField], "UNIVERSAL_SEMANTIC_COMPOSING"),
    ).toMatchObject({ kind: "tool_validation" });
  });
});
