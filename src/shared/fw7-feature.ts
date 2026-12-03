export const FW7_DIAGNOSTICS_FEATURE = "fw7-diagnostics-v1" as const;
export const FW7_DIAGNOSTICS_ENABLED = import.meta.env.VITE_FW7_DIAGNOSTICS === FW7_DIAGNOSTICS_FEATURE;
export const FW7_BUILD_ID = import.meta.env.VITE_FW7_BUILD_ID || "source-unknown";
export const PR1_NATIVE_SMOKE_VERSION = "pr1-native-smoke-v1" as const;
export const PR1_NATIVE_SMOKE_ENABLED = import.meta.env.VITE_PR1_NATIVE_SMOKE === PR1_NATIVE_SMOKE_VERSION;
export const PR2_SEMANTIC_COMPILER_VERSION = "semantic-screen-compiler/v1" as const;
export const PR2_SEMANTIC_COMPILER_ENABLED = import.meta.env.VITE_PR2_SEMANTIC_COMPILER === PR2_SEMANTIC_COMPILER_VERSION;
export const PR4_PROFESSIONAL_VISUAL_VERSION = "pr4-professional-visual-v1" as const;
export const PR4_PROFESSIONAL_VISUAL_ENABLED = import.meta.env.VITE_PR4_PROFESSIONAL_VISUAL === PR4_PROFESSIONAL_VISUAL_VERSION;

const flag = (name: string, enabledValue: string): boolean | null => {
  const value = import.meta.env[name];
  return typeof value === "string" ? value === enabledValue : null;
};

const fw5Enabled = flag("VITE_FW5_VISUAL_QA", "fw5-visual-qa-v1");

export const FW7_FEATURE_FLAGS = {
  fw2: flag("VITE_FW2_CONTEXT", "fw2-context-v1"),
  fw3: flag("VITE_FW3_NATIVE_BATCH", "fw3-native-batch-v1"),
  fw4: flag("VITE_FW4_GEOMETRY", "fw4-geometry-v1"),
  fw5: fw5Enabled,
  fw5b: fw5Enabled === null ? null : fw5Enabled &&
    ["review", "review+bounded-repair"].includes(import.meta.env.VITE_FW5_VISUAL_QA_MODE ?? ""),
  fw7: FW7_DIAGNOSTICS_ENABLED,
  pr1NativeSmoke: PR1_NATIVE_SMOKE_ENABLED,
  pr2SemanticCompiler: PR2_SEMANTIC_COMPILER_ENABLED,
  pr4ProfessionalVisual: PR4_PROFESSIONAL_VISUAL_ENABLED,
} as const;
