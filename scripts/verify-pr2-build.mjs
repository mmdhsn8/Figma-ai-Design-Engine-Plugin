import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { z } from "zod";
import { computeBuildIdentity } from "./build-identity.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const expectSemanticEnabled = process.argv.includes("--semantic-enabled");
const expectProfessionalVisualEnabled = process.argv.includes("--professional-visual-enabled");
assert.ok(!expectProfessionalVisualEnabled || expectSemanticEnabled, "PR-4 requires PR-2 semantic compilation.");
const manifest = JSON.parse(await readFile(resolve(root, "manifest.json"), "utf8"));
const ui = await readFile(resolve(root, "dist/ui.html"), "utf8");
const plugin = await readFile(resolve(root, "dist/plugin.js"), "utf8");
const semanticBuildId = (enabled, professionalVisual = false) =>
  computeBuildIdentity(root, {
    ...process.env,
    VITE_FW7_DIAGNOSTICS: process.env.VITE_FW7_DIAGNOSTICS ?? "",
    VITE_PR1_NATIVE_SMOKE: "",
    VITE_PR2_SEMANTIC_COMPILER: enabled ? "semantic-screen-compiler/v1" : "",
    VITE_PR4_PROFESSIONAL_VISUAL: professionalVisual ? "pr4-professional-visual-v1" : "",
  });
const buildId = semanticBuildId(expectSemanticEnabled, expectProfessionalVisualEnabled);
const pr1SmokeBuildId = computeBuildIdentity(root, {
  ...process.env,
  VITE_FW7_DIAGNOSTICS: "fw7-diagnostics-v1",
  VITE_PR1_NATIVE_SMOKE: "pr1-native-smoke-v1",
  VITE_PR2_SEMANTIC_COMPILER: "",
  VITE_PR4_PROFESSIONAL_VISUAL: "",
});
assert.notEqual(
  pr1SmokeBuildId,
  semanticBuildId(false, false),
  "PR-1 smoke and default-off bundles must not share a build identity.",
);
assert.notEqual(
  semanticBuildId(true, false),
  semanticBuildId(false, false),
  "PR-2 opt-in and default-off bundles must not share a build identity.",
);
assert.notEqual(
  semanticBuildId(true, true),
  semanticBuildId(true, false),
  "PR-4 and PR-2-only bundles must not share a build identity.",
);
assert.equal(manifest.main, "dist/plugin.js", "Manifest must load the verified plugin bundle.");
assert.equal(manifest.ui, "dist/ui.html", "Manifest must load the verified UI bundle.");
assert.ok(ui.includes(buildId), "The UI bundle must carry the current source build identity.");
assert.ok(
  plugin.includes(buildId),
  "The plugin bundle must carry the current source build identity.",
);
assert.ok(
  ui.includes("semantic-screen-compiler/v1"),
  "The UI bundle must contain the compiler version and implementation.",
);
assert.ok(
  ui.includes("pr2SemanticCompiler"),
  "The UI bundle must expose the opt-in flag through existing Safe Diagnostics.",
);

const flagMarker = ui.match(/pr2SemanticCompiler.{0,80}/u)?.[0] ?? "";
if (expectSemanticEnabled)
  assert.match(
    flagMarker,
    /!0|true/u,
    "The opted-in UI bundle must resolve the semantic compiler flag to true.",
  );
else
  assert.match(
    flagMarker,
    /!1|false/u,
    "The normal production UI bundle must resolve the semantic compiler flag to false.",
  );

const professionalVisualFlagMarker = ui.match(/pr4ProfessionalVisual.{0,80}/u)?.[0] ?? "";
if (expectProfessionalVisualEnabled)
  assert.match(professionalVisualFlagMarker, /!0|true/u, "The opted-in UI bundle must resolve the PR-4 flag to true.");
else
  assert.match(professionalVisualFlagMarker, /!1|false/u, "The default UI bundle must resolve the PR-4 flag to false.");
assert.ok(ui.includes("semantic-screen-compiler/v2-professional"), "The UI bundle must contain the pinned professional compiler implementation.");

const contracts = await import(
  pathToFileURL(resolve(root, "dist-companion/shared/chat-tools.js")).href
);
const expectedProviderParameters = (schema) => {
  const parameters = z.toJSONSchema(schema, { target: "draft-7" });
  delete parameters.$schema;
  delete parameters.properties.tool;
  if (Array.isArray(parameters.required))
    parameters.required = parameters.required.filter((field) => field !== "tool");
  return parameters;
};
for (const [toolName, schema] of [
  ["compose_semantic_screen_v1", contracts.ComposeSemanticScreenActionSchema],
  ["repair_semantic_screen_v1", contracts.RepairSemanticScreenActionSchema],
  ["compose_semantic_screen_v2", contracts.ComposeProfessionalVisualScreenActionSchema],
  ["repair_semantic_screen_v2", contracts.RepairProfessionalVisualScreenActionSchema],
]) {
  const providerTool = contracts.CHAT_FUNCTION_TOOLS.find(({ name }) => name === toolName);
  assert.ok(providerTool, `Compiled Companion must register ${toolName}.`);
  assert.deepEqual(
    providerTool.parameters,
    expectedProviderParameters(schema),
    `${toolName} JSON Schema must derive from its compiled runtime validator.`,
  );
}
const rendererOwnedLayoutProperties = new Set([
  "x",
  "y",
  "width",
  "height",
  "fontSize",
  "nodeId",
  "absoluteRenderBounds",
  "autoLayout",
  "minWidth",
  "maxWidth",
  "constraints",
  "rotation",
]);
const countRendererOwnedLayoutProperties = (schema) => {
  const seen = new WeakSet();
  let count = 0;
  const visit = (value) => {
    if (!value || typeof value !== "object" || seen.has(value)) return;
    seen.add(value);
    if (value.properties && typeof value.properties === "object")
      count += Object.keys(value.properties).filter((key) =>
        rendererOwnedLayoutProperties.has(key),
      ).length;
    Object.values(value).forEach(visit);
  };
  visit(schema);
  return count;
};
const legacyParameters = expectedProviderParameters(contracts.ComposeDesignProgramActionSchema);
const semanticParameters = expectedProviderParameters(contracts.ComposeSemanticScreenActionSchema);
const legacyRendererFieldOccurrences = countRendererOwnedLayoutProperties(legacyParameters);
const semanticRendererFieldOccurrences = countRendererOwnedLayoutProperties(semanticParameters);
assert.ok(
  semanticRendererFieldOccurrences < legacyRendererFieldOccurrences,
  "Semantic Compose must remove renderer-owned layout decisions from the model contract.",
);
assert.deepEqual(
  contracts.chatFunctionToolsForState("UNIVERSAL_SEMANTIC_COMPOSING").map(({ name }) => name),
  ["compose_semantic_screen_v1"],
);
assert.deepEqual(
  contracts.chatFunctionToolsForState("UNIVERSAL_SEMANTIC_REPAIR").map(({ name }) => name),
  ["repair_semantic_screen_v1"],
);
assert.deepEqual(
  contracts.chatFunctionToolsForState("UNIVERSAL_SEMANTIC_V2_COMPOSING").map(({ name }) => name),
  ["compose_semantic_screen_v2"],
);
assert.deepEqual(
  contracts.chatFunctionToolsForState("UNIVERSAL_SEMANTIC_V2_REPAIR").map(({ name }) => name),
  ["repair_semantic_screen_v2"],
);

const spec = {
  version: 1,
  screenId: "screen-01",
  purpose: "Review weekly activity and choose a next step.",
  title: "Weekly overview",
  screenKind: "overview",
  language: "en",
  direction: "ltr",
  targetDevice: "mobile",
  visualIntent: {
    density: "medium",
    emphasis: "data",
    mood: "calm",
    layoutFamily: "analytics",
    distinctiveness: "A concise activity-led dashboard.",
  },
  layout: { intent: "stack", scroll: "vertical", readingOrder: ["welcome"] },
  blocks: [
    {
      id: "welcome",
      priority: 1,
      type: "hero",
      title: "Your week at a glance",
      summary: "Three illustrative items need attention.",
    },
  ],
};
const validCall = {
  type: "function_call",
  call_id: "compiled-semantic-call-01",
  name: "compose_semantic_screen_v1",
  arguments: JSON.stringify({ screenId: "screen-01", spec }),
};
assert.deepEqual(
  contracts.parseUniversalProviderResponse([validCall], "UNIVERSAL_SEMANTIC_COMPOSING").kind,
  "tool_calls",
);
const invalidCall = { ...validCall, arguments: JSON.stringify({ screenId: "screen-02", spec }) };
assert.deepEqual(
  contracts.parseUniversalProviderResponse([invalidCall], "UNIVERSAL_SEMANTIC_COMPOSING").kind,
  "tool_validation",
);

console.log(
  `PR-2/PR-4 compiled build verified: ${buildId}; manifest=compatible; semanticCompiler=${expectSemanticEnabled ? "enabled" : "disabled"}; professionalVisual=${expectProfessionalVisualEnabled ? "enabled for new tasks" : "default-off"}; Companion contract/parser compatible; rendererOwnedLayoutPropertyOccurrences=${legacyRendererFieldOccurrences}->${semanticRendererFieldOccurrences}; no provider request sent.`,
);
