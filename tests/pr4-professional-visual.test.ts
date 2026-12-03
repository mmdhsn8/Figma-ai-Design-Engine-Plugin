import { describe, expect, it } from "vitest";
import {
  ProfessionalVisualScreenSpecV2Schema,
  compileSemanticScreen,
  compileProfessionalVisualScreen,
} from "../src/shared/semantic-screen.js";
import { compileDesignProgram } from "../src/shared/design-program-adapter.js";
import { parseDesignProgram } from "../src/shared/design-program.js";
import type { DesignProgramNode } from "../src/shared/design-program.js";
import {
  ComposeProfessionalVisualScreenActionSchema,
  chatFunctionToolsForState,
} from "../src/shared/chat-tools.js";
import { UniversalScreenCheckpointSchema } from "../src/shared/universal-design.js";
import { createDefaultVisualLanguage } from "../src/shared/design-composition.js";
import { BrandKitRevisionSchema, pinBrandKit } from "../src/shared/brand-kit.js";
import { applyProfessionalVisualTokenPolicy } from "../src/shared/professional-visual-policy.js";
import {
  SEMANTIC_SCREEN_GALLERY,
  professionalSemanticScreenGalleryFixture,
  semanticScreenGalleryFixture,
} from "./fixtures/semantic-screen-gallery.js";

describe("PR-4 professional semantic visual compiler", () => {
  it("applies the documented Brand Kit, explicit prompt, project language, and curated fallback order", () => {
    const language = createDefaultVisualLanguage({
      styleDirection: "Test baseline",
      density: "medium",
    });
    const explicit = applyProfessionalVisualTokenPolicy(
      language,
      "Use primary color #123456, font: IBM Plex Sans; and a spacious layout.",
    );
    expect(explicit.source).toBe("explicit-prompt");
    expect(explicit.language.colorRoles.primary).toBe("#123456");
    expect(explicit.language.typography.headingFont).toBe("IBM Plex Sans");
    expect(explicit.language.spacingScale).toEqual([8, 12, 16, 24, 32, 40]);

    const brandKit = pinBrandKit(
      BrandKitRevisionSchema.parse({
        schemaVersion: 1,
        id: "policy_brand_01",
        revision: 1,
        name: "Policy fixture",
        description: "Synthetic token policy fixture",
        locale: "en",
        direction: "ltr",
        createdAt: 1,
        updatedAt: 1,
        status: "active",
        tokens: {
          palette: {
            primary: "#2463eb",
            secondary: "#1e3a8a",
            accent: "#f97316",
            background: "#f8fafc",
            surface: "#ffffff",
            text: "#0f172a",
            mutedText: "#64748b",
            border: "#cbd5e1",
            success: "#15803d",
            warning: "#b45309",
            error: "#b91c1c",
            custom: {},
          },
          typography: Object.fromEntries(
            ["display", "heading1", "heading2", "heading3", "body", "caption", "button"].map(
              (role) => [
                role,
                {
                  requestedFamily: "Brand Sans",
                  fallbackFamily: "Inter",
                  style: "Regular",
                  weight: 400,
                  size: 16,
                  lineHeight: 24,
                  letterSpacing: 0,
                  alignment: "left",
                  direction: "ltr",
                },
              ],
            ),
          ),
          spacing: [4, 8, 12, 16],
          radii: [4, 8, 12],
          stroke: 1,
          shadow: { color: "#0f172a", opacity: 0.12, offsetX: 0, offsetY: 6, radius: 18 },
          grid: {
            mobileColumns: 4,
            desktopColumns: 12,
            mobileGutter: 12,
            desktopGutter: 24,
            desktopBreakpoint: 900,
          },
          density: "comfortable",
          components: { buttonRadius: 12, cardRadius: 16, inputRadius: 10, buttonHeight: 48 },
          themes: [],
        },
        assets: [],
      }),
    );
    const branded = applyProfessionalVisualTokenPolicy(
      language,
      "Use primary color #123456.",
      brandKit,
    );
    expect(branded.source).toBe("pinned-brand-kit");
    expect(branded.language.colorRoles.primary).toBe("#2463eb");
    expect(branded.language.typography.headingFont).toBe("Brand Sans");

    expect(
      applyProfessionalVisualTokenPolicy(language, "No explicit style constraint.").source,
    ).toBe("validated-project-language");
    expect(applyProfessionalVisualTokenPolicy(undefined, "").source).toBe("curated-default");
  });

  it("compiles a bounded visual direction into a deterministic editable DesignProgramV1", () => {
    const { context, spec: professionalSpec } = professionalSemanticScreenGalleryFixture(
      "apparel",
      "mobile",
      "fa-IR",
    );
    expect(ProfessionalVisualScreenSpecV2Schema.safeParse(professionalSpec).success).toBe(true);
    const result = compileProfessionalVisualScreen(professionalSpec, context);
    expect(result).toMatchObject({
      success: true,
      compilerVersion: "semantic-screen-compiler/v2-professional",
    });
    if (!result.success) throw new Error(JSON.stringify(result.diagnostics));

    const repeated = compileProfessionalVisualScreen(professionalSpec, context);
    expect(repeated).toMatchObject({
      success: true,
      deterministicDigest: result.deterministicDigest,
      program: result.program,
      variantSelections: result.variantSelections,
    });
    expect(result.variantSelections).toEqual([
      { blockId: "lookbook", variantId: "hero.image-led-placeholder" },
      { blockId: "find", variantId: "search.filter-first" },
      { blockId: "pieces", variantId: "collection.featured-first" },
      { blockId: "customize", variantId: "form.task-form" },
      { blockId: "recent", variantId: "list.compact-rows" },
    ]);
  });

  it("requires bounded variants to reference the matching semantic block and rejects extra fields", () => {
    const { spec } = semanticScreenGalleryFixture("residential", "mobile", "fa-IR");
    const missingDirection = { ...spec, version: 2 };
    expect(ProfessionalVisualScreenSpecV2Schema.safeParse(missingDirection).success).toBe(false);

    const professional = professionalSemanticScreenGalleryFixture(
      "residential",
      "mobile",
      "fa-IR",
    ).spec;
    const extraField = {
      ...professional,
      visualDirectionV1: {
        ...professional.visualDirectionV1,
        componentVariants: professional.visualDirectionV1.componentVariants.map((choice, index) =>
          index === 0 ? { ...choice, rawFigma: true } : choice,
        ),
      },
    };
    expect(ProfessionalVisualScreenSpecV2Schema.safeParse(extraField).success).toBe(false);

    const wrongType = {
      ...professional,
      visualDirectionV1: {
        ...professional.visualDirectionV1,
        componentVariants: professional.visualDirectionV1.componentVariants.map((choice, index) =>
          index === 0 ? { ...choice, blockType: "collection", variant: "balanced-grid" } : choice,
        ),
      },
    };
    expect(ProfessionalVisualScreenSpecV2Schema.safeParse(wrongType).success).toBe(false);

    const apparel = professionalSemanticScreenGalleryFixture("apparel", "mobile", "fa-IR").spec;
    expect(
      ProfessionalVisualScreenSpecV2Schema.safeParse({
        ...apparel,
        visualDirectionV1: { ...apparel.visualDirectionV1, imageTreatment: "none" },
      }).success,
    ).toBe(false);
  });

  it("keeps V1 and V2 provider tools state-scoped and saves versioned variants in the existing checkpoint", () => {
    expect(
      chatFunctionToolsForState("UNIVERSAL_SEMANTIC_COMPOSING").map(({ name }) => name),
    ).toEqual(["compose_semantic_screen_v1"]);
    expect(
      chatFunctionToolsForState("UNIVERSAL_SEMANTIC_V2_COMPOSING").map(({ name }) => name),
    ).toEqual(["compose_semantic_screen_v2"]);
    const { spec } = professionalSemanticScreenGalleryFixture("residential", "mobile", "fa-IR");
    const action = ComposeProfessionalVisualScreenActionSchema.parse({
      tool: "compose_semantic_screen_v2",
      screenId: spec.screenId,
      spec,
    });
    expect(action.tool).toBe("compose_semantic_screen_v2");
    const checkpoint = UniversalScreenCheckpointSchema.parse({
      screenId: spec.screenId,
      status: "pending",
      semanticSpec: spec,
      compilerVersion: "semantic-screen-compiler/v2-professional",
      compilerDigest: "semc2-0123456789abcdef",
      visualVariants: spec.visualDirectionV1.componentVariants.map(
        ({ blockId, blockType, variant }) => ({
          blockId,
          variantId: `${blockType}.${variant}`,
        }),
      ),
    });
    expect(checkpoint.semanticSpec?.version).toBe(2);
    expect(checkpoint.visualVariants?.length).toBeGreaterThan(0);
  });

  it("compiles the multi-domain gallery with stable digests and meaningful composition variants", () => {
    const digests = new Set<string>();
    const compositions = new Set<string>();
    const variants = new Set<string>();
    for (const fixture of SEMANTIC_SCREEN_GALLERY) {
      const { context, spec } = professionalSemanticScreenGalleryFixture(
        fixture.domain,
        fixture.targetDevice,
        fixture.locale,
        "viewport" in fixture ? fixture.viewport : undefined,
      );
      if (fixture.domain === "education")
        expect(spec.blocks.some((block) => block.type === "state" && block.state === "empty")).toBe(
          true,
        );
      if (fixture.domain === "logistics")
        expect(spec.blocks.some((block) => block.type === "list" && block.items.length >= 7)).toBe(
          true,
        );
      const result = compileProfessionalVisualScreen(spec, context);
      if (!result.success)
        throw new Error(`${fixture.domain}: ${JSON.stringify(result.diagnostics)}`);
      const repeated = compileProfessionalVisualScreen(spec, context);
      expect(repeated).toMatchObject({
        success: true,
        deterministicDigest: result.deterministicDigest,
        program: result.program,
      });
      expect(parseDesignProgram(result.program).success).toBe(true);
      const adapted = compileDesignProgram(result.program);
      expect(
        adapted.success,
        `${fixture.domain}/${fixture.targetDevice}: ${JSON.stringify(adapted)}`,
      ).toBe(true);
      expect(result.variantSelections).toHaveLength(
        spec.visualDirectionV1.componentVariants.length,
      );
      digests.add(result.deterministicDigest);
      compositions.add(spec.visualDirectionV1.composition);
      for (const choice of result.variantSelections ?? []) variants.add(choice.variantId);
    }
    expect(digests.size).toBe(SEMANTIC_SCREEN_GALLERY.length);
    expect(compositions.size).toBeGreaterThanOrEqual(5);
    expect(variants.size).toBeGreaterThanOrEqual(10);
  });

  it("changes information structure in three domains, beyond palette or metadata", () => {
    const signature = (root: DesignProgramNode) => {
      const entries: string[] = [];
      const visit = (node: DesignProgramNode) => {
        entries.push(
          `${node.type}:${node.semanticRole}:${node.width.mode}:${node.width.value}:${node.height.mode}:${node.height.value}`,
        );
        if (node.type === "container") node.children.forEach(visit);
      };
      visit(root);
      return entries;
    };
    for (const domain of ["residential", "apparel", "healthcare"] as const) {
      const baseline = semanticScreenGalleryFixture(domain, "mobile", "fa-IR");
      const professional = professionalSemanticScreenGalleryFixture(domain, "mobile", "fa-IR");
      const v1 = compileSemanticScreen(baseline.spec, baseline.context);
      const v2 = compileProfessionalVisualScreen(professional.spec, professional.context);
      expect(v1.success, `${domain} V1`).toBe(true);
      expect(v2.success, `${domain} V2`).toBe(true);
      if (v1.success && v2.success)
        expect(signature(v2.program.screens[0]!.root)).not.toEqual(
          signature(v1.program.screens[0]!.root),
        );
    }
  });

  it("places a desktop side rail beside the main content in the same viewport", () => {
    const { context, spec } = professionalSemanticScreenGalleryFixture("saas", "desktop", "en-US");
    const result = compileProfessionalVisualScreen(spec, context);
    expect(result.success).toBe(true);
    if (!result.success) return;
    const root = result.program.screens[0]?.root;
    expect(root).toMatchObject({ type: "container", layout: { axis: "row" } });
    if (root?.type === "container")
      expect(root.children.map(({ semanticRole }) => semanticRole)).toEqual([
        "activity-trend",
        "side-rail-main-content",
      ]);
  });

  it("supports a 320 px RTL profile, rejects desktop-only variants on mobile, and preserves mixed-direction copy", () => {
    const { context, spec } = professionalSemanticScreenGalleryFixture(
      "apparel",
      "mobile",
      "fa-IR",
      { width: 320, height: 844 },
    );
    const mixedCopy = "شناسهٔ SKU-84 · قیمت €48";
    const longPersian =
      "در این مجموعه، لباس‌های روزمره با جزئیات پارچه، راهنمای اندازه و انتخاب‌های قابل‌مقایسه نمایش داده می‌شوند. "
        .repeat(2)
        .trim();
    const combinedCopy = `${longPersian} ${mixedCopy}`;
    const mixedSpec = {
      ...spec,
      blocks: spec.blocks.map((block) =>
        block.type === "hero" ? { ...block, summary: combinedCopy } : block,
      ),
    };
    const compiled = compileProfessionalVisualScreen(mixedSpec, context);
    expect(compiled.success).toBe(true);
    if (compiled.success) {
      expect(compiled.program.screens[0]?.viewport).toEqual({
        preset: "mobile",
        width: 320,
        height: 844,
      });
      const texts: string[] = [];
      const visit = (node: (typeof compiled.program.screens)[number]["root"]) => {
        if (node.type === "text") texts.push(node.text);
        if (node.type === "container") node.children.forEach(visit);
      };
      visit(compiled.program.screens[0]!.root);
      expect(texts).toContain(combinedCopy);
    }
    const desktopVariantOnMobile = {
      ...spec,
      visualDirectionV1: {
        ...spec.visualDirectionV1,
        componentVariants: spec.visualDirectionV1.componentVariants.map((choice) =>
          choice.blockId === "find" ? { ...choice, variant: "compact-search" } : choice,
        ),
      },
    };
    expect(ProfessionalVisualScreenSpecV2Schema.safeParse(desktopVariantOnMobile).success).toBe(
      false,
    );
  });
});
