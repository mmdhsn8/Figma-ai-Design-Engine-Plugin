import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { computeBuildIdentity } from "./build-identity.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const vite = resolve(root, "node_modules/vite/bin/vite.js");
const dist = resolve(root, "dist");

const pr1NativeSmokeEnabled = process.argv.includes("--pr1-native-smoke");
const pr2SemanticCompilerEnabled = process.argv.includes("--pr2-semantic-compiler");
const pr4ProfessionalVisualEnabled = process.argv.includes("--pr4-professional-visual");
if (pr4ProfessionalVisualEnabled && !pr2SemanticCompilerEnabled)
  throw new Error("PR-4 professional visual builds require the PR-2 semantic compiler opt-in.");
const pr2SemanticCompilerBuildMarker = pr2SemanticCompilerEnabled
  ? "semantic-screen-compiler/v1"
  : "";
const pr4ProfessionalVisualBuildMarker = pr4ProfessionalVisualEnabled ? "pr4-professional-visual-v1" : "";
const viteEnv = {
  ...process.env,
  VITE_FW7_BUILD_ID: computeBuildIdentity(root, {
    ...process.env,
    VITE_PR2_SEMANTIC_COMPILER: pr2SemanticCompilerBuildMarker,
    VITE_PR4_PROFESSIONAL_VISUAL: pr4ProfessionalVisualBuildMarker,
  }),
  VITE_FW7_DIAGNOSTICS: pr1NativeSmokeEnabled
    ? "fw7-diagnostics-v1"
    : (process.env.VITE_FW7_DIAGNOSTICS ?? ""),
  VITE_PR1_NATIVE_SMOKE: pr1NativeSmokeEnabled ? "pr1-native-smoke-v1" : "",
  VITE_PR2_SEMANTIC_COMPILER: pr2SemanticCompilerBuildMarker,
  VITE_PR4_PROFESSIONAL_VISUAL: pr4ProfessionalVisualBuildMarker,
};

function runVite(config) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(
      process.execPath,
      [vite, "build", "--config", config, "--configLoader", "runner"],
      {
        cwd: root,
        stdio: "inherit",
        windowsHide: true,
        env: viteEnv,
      },
    );
    child.once("error", reject);
    child.once("exit", (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`Vite build failed for ${config} (exit ${code ?? "unknown"}).`));
    });
  });
}

await mkdir(dist, { recursive: true });
await runVite("vite.ui.config.ts");
const bundle = (await readFile(resolve(dist, "ui-bundle.js"), "utf8")).replace(
  /<\/script/gi,
  "<\\/script",
);
const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Figma AI Design Engine</title>
  </head>
  <body>
    <div id="root"></div>
    <script>${bundle}</script>
  </body>
</html>
`;
await writeFile(resolve(dist, "ui.html"), html, "utf8");
await runVite("vite.plugin.config.ts");
console.log(
  `Built dist/ui.html and dist/plugin.js (${viteEnv.VITE_FW7_BUILD_ID}${pr1NativeSmokeEnabled ? ", PR1 native smoke enabled, FW7 diagnostics enabled" : ""}${pr2SemanticCompilerEnabled ? ", PR2 semantic compiler enabled for newly created Universal tasks" : ""}${pr4ProfessionalVisualEnabled ? ", PR4 professional visual compiler enabled for newly created Universal tasks" : ""}).`,
);
