import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const outputDirectory = resolve(root, "docs/phase-4");
const outputPath = resolve(outputDirectory, "gallery.html");
const vite = await createServer({
  configFile: resolve(root, "vite.ui.config.ts"),
  root,
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
});

const escapeHtml = (value) =>
  String(value).replace(
    /[&<>"']/gu,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character],
  );

const dimensionCss = (dimension, axis) => {
  if (!dimension) return "";
  const property = axis === "width" ? "width" : "min-height";
  const min = dimension.min ? `min-${axis}:${dimension.min}px;` : "";
  const max = dimension.max ? `max-${axis}:${dimension.max}px;` : "";
  if (dimension.mode === "fixed") return `${property}:${dimension.value}px;${min}${max}`;
  if (dimension.mode === "fill")
    return `flex:1 1 0;${axis === "width" ? "min-width:0;" : ""}${min}${max}`;
  return `align-self:flex-start;${min}${max}`;
};

const resolvedColor = (value, colors) => {
  if (!value) return "transparent";
  if (!value.startsWith("token:")) return value;
  const token = value.slice("token:".length);
  const aliases = { muted: "mutedText", "raised-surface": "raisedSurface" };
  return colors[token] ?? colors[aliases[token] ?? token] ?? "#d8dee8";
};

function renderNode(node, colors, direction) {
  const width = dimensionCss(node.width, "width");
  const height = dimensionCss(node.height, "height");
  const role = escapeHtml(node.semanticRole ?? node.name ?? node.type);
  if (node.type === "text") {
    const align = node.align ?? (direction === "rtl" ? "right" : "left");
    return `<div class="node text role-${escapeHtml(node.textRole ?? "body")}" dir="${direction}" data-role="${role}" style="${width}${height}font-size:${node.fontSize}px;color:${resolvedColor(node.color, colors)};font-weight:${node.weight === "bold" || node.weight === "semibold" ? 650 : node.weight === "medium" ? 500 : 400};text-align:${align};">${escapeHtml(node.text)}</div>`;
  }
  if (node.type === "container") {
    const padding = node.layout?.padding;
    const paddingCss = padding
      ? `padding:${padding.top}px ${padding.right}px ${padding.bottom}px ${padding.left}px;`
      : "";
    const background = resolvedColor(node.background, colors);
    const layout = node.layout ?? {};
    const children = node.children.map((child) => renderNode(child, colors, direction)).join("");
    return `<div class="node container" dir="${direction}" data-role="${role}" style="display:flex;flex-direction:${layout.axis === "row" ? "row" : "column"};${layout.wrap ? "flex-wrap:wrap;" : ""}gap:${layout.gap ?? 0}px;${paddingCss}${width}${height}background:${background};align-items:${layout.crossAlign === "center" ? "center" : "stretch"};">${children}</div>`;
  }
  if (node.type === "rectangle" || node.type === "ellipse") {
    const color = resolvedColor(node.fill, colors);
    const shapeStyle = `${width}${height}background:${color};${node.type === "ellipse" ? "border-radius:50%;" : `border-radius:${node.cornerRadius ?? 4}px;`}`;
    return `<div class="node shape" aria-label="${role}" data-role="${role}" style="${shapeStyle}"></div>`;
  }
  if (node.type === "vector") {
    return `<svg class="node vector" viewBox="0 0 24 24" style="${width}${height}" aria-label="${role}" role="img"><path d="${escapeHtml(node.pathData)}" fill="${resolvedColor(node.fill, colors)}"/></svg>`;
  }
  if (node.type === "image")
    return `<div class="node image-placeholder" style="${width}${height}" aria-label="${escapeHtml(node.asset.label)}">${escapeHtml(node.asset.label)} · placeholder</div>`;
  return `<div class="node instance-placeholder" style="${width}${height}" data-role="${role}">Native instance ${escapeHtml(node.componentId ?? "")}</div>`;
}

const compareDomains = ["residential", "apparel", "healthcare"];
const styles = `<style>
  :root{color-scheme:light;--ink:#17212f;--muted:#607084;--line:#dce3eb;--paper:#f4f6f9;--brand:#335c81}
  *{box-sizing:border-box}body{margin:0;background:var(--paper);font:14px/1.45 Inter,Arial,sans-serif;color:var(--ink)}
  header{padding:28px clamp(18px,4vw,64px);background:#fff;border-bottom:1px solid var(--line)}h1{font-size:26px;margin:0 0 8px}h2{font-size:19px;margin:26px 0 12px}h3{font-size:15px;margin:0 0 7px}.intro{max-width:900px;color:var(--muted);margin:0}
  .notice{margin:18px 0 0;padding:12px 14px;border:1px solid #d5bd79;border-radius:8px;background:#fff8df;color:#534515;font-weight:600}
  main{padding:18px clamp(18px,4vw,64px) 48px;max-width:1600px;margin:auto}.section{margin:26px 0 42px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,520px),1fr));gap:16px}.comparison{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,520px),1fr));gap:14px}.card{background:#fff;border:1px solid var(--line);border-radius:12px;padding:14px;min-width:0}.caption{font-size:12px;color:var(--muted);margin:0 0 10px}.metadata{font:11px/1.5 ui-monospace,Consolas,monospace;color:#435368;overflow-wrap:anywhere;margin:10px 0 0}.canvas{overflow:auto;border:1px solid var(--line);border-radius:9px;background:#e8edf2;padding:12px}.screen{margin:0 auto;overflow:hidden;background:#fff;box-shadow:0 4px 18px #17212f1a}.screen.mobile{max-width:100%;}.screen.desktop{zoom:.62}.viewport-label{font:11px ui-monospace,Consolas,monospace;color:var(--muted);margin:0 0 8px}.node.container{min-width:0}.node.text{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.45}.node.shape{flex:0 0 auto;min-height:1px}.image-placeholder{display:flex;align-items:center;justify-content:center;text-align:center;padding:8px;border:1px dashed #8290a1;color:#4f6073;background:repeating-linear-gradient(135deg,#eff3f7,#eff3f7 9px,#e6ebf0 9px,#e6ebf0 18px);font-size:12px}.instance-placeholder{border:1px dashed #9ba8b5;padding:8px;color:#526174}.legend{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0 0}.pill{border-radius:999px;background:#edf2f7;padding:3px 8px;font-size:11px;color:#33465d}.footnote{color:var(--muted);font-size:12px;max-width:1000px}.role-display{letter-spacing:-.025em}.role-title{letter-spacing:-.02em}
  @media(max-width:700px){header{padding:22px 16px}main{padding:12px 12px 30px}.screen.desktop{zoom:.34}}
</style>`;

try {
  const fixtureModule = await vite.ssrLoadModule("/tests/fixtures/semantic-screen-gallery.ts");
  const compiler = await vite.ssrLoadModule("/src/shared/semantic-screen.ts");
  const {
    SEMANTIC_SCREEN_GALLERY,
    professionalSemanticScreenGalleryFixture,
    semanticScreenGalleryFixture,
  } = fixtureModule;
  const { compileProfessionalVisualScreen, compileSemanticScreen } = compiler;
  const renderCompiled = (result) => {
    if (!result.success) throw new Error(JSON.stringify(result.diagnostics));
    const program = result.program;
    const screen = program.screens[0];
    if (!screen) throw new Error("Compiled gallery program is missing its screen.");
    const colors = program.visualLanguageV1?.colorRoles ?? {};
    const root = renderNode(screen.root, colors, program.locale.direction);
    const width = screen.viewport.width;
    const device = screen.viewport.preset;
    return {
      markup: `<p class="viewport-label">${width} × ${screen.viewport.height} · ${escapeHtml(program.locale.language)} · ${screen.viewport.preset}</p><div class="canvas"><div class="screen ${device}" dir="${program.locale.direction}" style="width:${width}px;min-height:${screen.viewport.height}px;background:${resolvedColor(colors.page, colors)};">${root}</div></div>`,
      digest: result.deterministicDigest,
      variants: result.variantSelections ?? [],
      blockTypes: [],
    };
  };

  const v2Entries = [];
  const v1ByDomain = new Map();
  for (const fixture of SEMANTIC_SCREEN_GALLERY) {
    const mobileViewport = "viewport" in fixture ? fixture.viewport : undefined;
    const baseline = semanticScreenGalleryFixture(
      fixture.domain,
      fixture.targetDevice,
      fixture.locale,
      mobileViewport,
    );
    const baselineResult = compileSemanticScreen(baseline.spec, baseline.context);
    const professional = professionalSemanticScreenGalleryFixture(
      fixture.domain,
      fixture.targetDevice,
      fixture.locale,
      mobileViewport,
    );
    const professionalResult = compileProfessionalVisualScreen(
      professional.spec,
      professional.context,
    );
    const before = renderCompiled(baselineResult);
    const after = renderCompiled(professionalResult);
    before.blockTypes = baseline.spec.blocks.map(({ type }) => type);
    after.blockTypes = professional.spec.blocks.map(({ type }) => type);
    const entry = {
      ...fixture,
      screenTitle: professional.spec.title,
      screenKind: professional.spec.screenKind,
      direction: professional.spec.direction,
      before,
      after,
    };
    v2Entries.push(entry);
    if (
      !mobileViewport &&
      fixture.targetDevice === "mobile" &&
      compareDomains.includes(fixture.domain) &&
      !v1ByDomain.has(fixture.domain)
    )
      v1ByDomain.set(fixture.domain, entry);
  }

  const comparisonMarkup = [...v1ByDomain.values()]
    .map(
      (entry) => `
    <article class="card">
      <h3>${escapeHtml(entry.domain)} · ${escapeHtml(entry.screenTitle)}</h3>
      <div class="comparison">
        <section><p class="caption">Before · SemanticScreenSpecV1 / compiler v1</p>${entry.before.markup}<p class="metadata">Digest: ${entry.before.digest}</p></section>
        <section><p class="caption">After · ProfessionalVisualScreenSpecV2 / compiler v2</p>${entry.after.markup}<div class="legend">${entry.after.variants.map(({ variantId }) => `<span class="pill">${escapeHtml(variantId)}</span>`).join("")}</div><p class="metadata">Digest: ${entry.after.digest}</p></section>
      </div>
    </article>`,
    )
    .join("");
  const galleryMarkup = v2Entries
    .map(
      (entry) => `
    <article class="card">
      <h3>${escapeHtml(entry.domain)} · ${escapeHtml(entry.screenTitle)}</h3>
      <p class="caption">${escapeHtml(entry.targetDevice)} · ${escapeHtml(entry.locale)} · ${escapeHtml(entry.direction)} · ${escapeHtml(entry.screenKind)}</p>
      ${entry.after.markup}
      <div class="legend">${entry.after.variants.map(({ variantId }) => `<span class="pill">${escapeHtml(variantId)}</span>`).join("")}</div>
      <p class="metadata">Spec: ProfessionalVisualScreenSpecV2 · Digest: ${entry.after.digest}<br>Blocks: ${entry.after.blockTypes.map(escapeHtml).join(", ")}</p>
    </article>`,
    )
    .join("");
  const variantInventory = [
    ...new Set(v2Entries.flatMap(({ after }) => after.variants.map(({ variantId }) => variantId))),
  ].sort();
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PR-4 Professional Visual Gallery</title>${styles}</head><body>
    <header><h1>PR-4 · Professional Visual Engine</h1><p class="intro">Reproducible, synthetic compiler examples from the existing DesignProgramV1 path. All screens remain structured native-program nodes in source; this page is an HTML approximation for offline review.</p><div class="notice">STATIC COMPILED PREVIEW · Not rendered by Figma Desktop · Does not prove Figma font metrics, native geometry, image import, editability, or live acceptance.</div></header>
    <main>
      <section class="section"><h2>Before and after · three mobile domains</h2><p class="footnote">The left side uses the V1 semantic compiler with the same semantic fixture. The right side uses V2 visual direction and bounded component variants. Changes in the right column come from structure and selected variants, not a palette-only substitution.</p><div class="grid">${comparisonMarkup}</div></section>
      <section class="section"><h2>Deterministic V2 gallery · ${v2Entries.length} scenarios</h2><div class="grid">${galleryMarkup}</div></section>
      <section class="section"><h2>Variant inventory exercised</h2><div class="legend">${variantInventory.map((variant) => `<span class="pill">${escapeHtml(variant)}</span>`).join("")}</div><p class="footnote">Each digest is tied to the fixture, plan, semantic specification, visual policy version, and compiled DesignProgramV1. Re-run <code>npm run gallery:pr4</code> to regenerate this file. No network, provider call, or Figma document was used.</p></section>
      <p class="footnote">A static preview is useful for comparing information structure and hierarchy choices. It is not a screenshot of a native Figma result and cannot establish text shaping, final dimensions, interaction behavior, or native editability.</p>
    </main></body></html>`;

  await mkdir(outputDirectory, { recursive: true });
  await writeFile(outputPath, html, "utf8");
  console.log(
    `Generated ${outputPath} from ${v2Entries.length} deterministic synthetic scenarios; static HTML preview only.`,
  );
} finally {
  await vite.close();
}
