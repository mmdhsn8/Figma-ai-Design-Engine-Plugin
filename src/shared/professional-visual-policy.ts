import { resolveBrandKitTokens, type PinnedBrandKit } from "./brand-kit.js";
import {
  createDefaultVisualLanguage,
  ProjectVisualLanguageV1Schema,
  type ProjectVisualLanguageV1,
} from "./design-composition.js";
import { PROFESSIONAL_VISUAL_TOKEN_PRECEDENCE_VERSION } from "./semantic-screen.js";

export { PROFESSIONAL_VISUAL_TOKEN_PRECEDENCE_VERSION };
export type ProfessionalVisualTokenSource =
  "pinned-brand-kit" | "explicit-prompt" | "validated-project-language" | "curated-default";

const PROMPT_COLOR_NAMES: Record<string, string> = {
  black: "#17212b",
  white: "#ffffff",
  red: "#bf3d3d",
  orange: "#c66a38",
  yellow: "#a66c00",
  green: "#287a58",
  blue: "#2457a7",
  purple: "#6946a5",
  violet: "#6946a5",
  teal: "#1c7774",
  cyan: "#187f9f",
  pink: "#b44f7b",
  brown: "#795548",
  gray: "#647080",
  grey: "#647080",
  beige: "#b19b7c",
  navy: "#24436c",
  indigo: "#414c9b",
  mint: "#348773",
  coral: "#cc6756",
};

function promptVisualOverrides(prompt: string): {
  colorRole?: keyof ProjectVisualLanguageV1["colorRoles"];
  color?: string;
  fontFamily?: string;
  spacing?: "compact" | "spacious";
} {
  const namedColor = Object.keys(PROMPT_COLOR_NAMES).find((name) =>
    new RegExp(`\\b${name}\\b`, "iu").test(prompt),
  );
  const colorTokenPattern = new RegExp(
    `#[0-9a-f]{6}|\\b(?:${Object.keys(PROMPT_COLOR_NAMES).join("|")})\\b`,
    "iu",
  );
  const roleMatch = prompt.match(
    new RegExp(
      `\\b(page|canvas|background|surface|raised surface|elevated surface|text|muted text|subdued text|primary|accent|border)\\b[^\\n]{0,40}(${colorTokenPattern.source})`,
      "iu",
    ),
  );
  const color = roleMatch?.[2]?.startsWith("#")
    ? roleMatch[2]
    : roleMatch?.[2]
      ? PROMPT_COLOR_NAMES[roleMatch[2].toLocaleLowerCase()]
      : (prompt.match(/#[0-9a-f]{6}/iu)?.[0] ??
        (namedColor ? PROMPT_COLOR_NAMES[namedColor] : undefined));
  const requestedRole = roleMatch?.[1]?.toLocaleLowerCase().replace(/\s+/gu, " ");
  const colorRole: keyof ProjectVisualLanguageV1["colorRoles"] | undefined =
    requestedRole === "page" || requestedRole === "canvas" || requestedRole === "background"
      ? "page"
      : requestedRole === "surface"
        ? "surface"
        : requestedRole === "raised surface" || requestedRole === "elevated surface"
          ? "raisedSurface"
          : requestedRole === "text"
            ? "text"
            : requestedRole === "muted text" || requestedRole === "subdued text"
              ? "mutedText"
              : requestedRole === "accent"
                ? "accent"
                : requestedRole === "border"
                  ? "border"
                  : color
                    ? "primary"
                    : undefined;
  const fontFamily =
    prompt
      .match(
        /\b(?:font|typeface)(?:\s+family)?\s*[:=]\s*["']?([A-Za-z][A-Za-z0-9 .-]{1,39}?)["']?(?=[\n.;,]|$)/iu,
      )?.[1]
      ?.trim() ??
    prompt.match(/\b([A-Za-z][A-Za-z0-9 .-]{1,39}?)\s+(?:font|typeface)\b/iu)?.[1]?.trim();
  const spacing = /\b(?:spacious|airy)\b|(?:فاصلهٔ\s+زیاد|چیدمان\s+باز)/iu.test(prompt)
    ? "spacious"
    : /\b(?:compact|dense|tighter\s+spacing)\b|(?:فشرده|متراکم)/iu.test(prompt)
      ? "compact"
      : undefined;
  return {
    ...(color && colorRole ? { color, colorRole } : {}),
    ...(fontFamily ? { fontFamily } : {}),
    ...(spacing ? { spacing } : {}),
  };
}

export function applyProfessionalVisualTokenPolicy(
  language: ProjectVisualLanguageV1 | undefined,
  prompt: string,
  brandKit?: PinnedBrandKit,
): { language: ProjectVisualLanguageV1; source: ProfessionalVisualTokenSource } {
  const baseLanguage =
    language ??
    createDefaultVisualLanguage({
      styleDirection: "Curated accessible defaults",
      density: "medium",
    });
  if (brandKit) {
    const brand = resolveBrandKitTokens(brandKit, baseLanguage.colorMode);
    const brandSpacing = [
      ...new Set(brandKit.tokens.spacing.filter((value) => value >= 2).sort((a, b) => a - b)),
    ].slice(0, 8);
    const clamp = (value: number, minimum: number, maximum: number) =>
      Math.max(minimum, Math.min(maximum, Math.round(value)));
    const bodySize = clamp(brandKit.tokens.typography.body.size, 12, 24);
    const titleSize = Math.max(bodySize, clamp(brandKit.tokens.typography.heading1.size, 20, 48));
    const displaySize = Math.max(titleSize, clamp(brandKit.tokens.typography.display.size, 24, 72));
    return {
      source: "pinned-brand-kit",
      language: ProjectVisualLanguageV1Schema.parse({
        ...baseLanguage,
        colorRoles: {
          ...baseLanguage.colorRoles,
          page: brand.palette.background,
          surface: brand.palette.surface,
          raisedSurface: brand.palette.surface,
          text: brand.palette.text,
          mutedText: brand.palette.mutedText,
          primary: brand.palette.primary,
          accent: brand.palette.accent,
          border: brand.palette.border,
        },
        typography: {
          ...baseLanguage.typography,
          headingFont: brandKit.tokens.typography.heading1.requestedFamily,
          bodyFont: brandKit.tokens.typography.body.requestedFamily,
          displaySize,
          titleSize,
          bodySize,
          captionSize: clamp(brandKit.tokens.typography.caption.size, 10, 18),
        },
        spacingScale: brandSpacing.length >= 3 ? brandSpacing : baseLanguage.spacingScale,
        radii: {
          compact: Math.min(32, brandKit.tokens.radii[0] ?? baseLanguage.radii.compact),
          control: Math.min(40, brandKit.tokens.components.inputRadius),
          surface: Math.min(48, brandKit.tokens.components.cardRadius),
        },
      }),
    };
  }

  const overrides = promptVisualOverrides(prompt);
  const spacingScale =
    overrides.spacing === "compact"
      ? [4, 8, 12, 16, 20, 24]
      : overrides.spacing === "spacious"
        ? [8, 12, 16, 24, 32, 40]
        : baseLanguage.spacingScale;
  const resultLanguage = ProjectVisualLanguageV1Schema.parse({
    ...baseLanguage,
    colorRoles:
      overrides.color && overrides.colorRole
        ? { ...baseLanguage.colorRoles, [overrides.colorRole]: overrides.color }
        : baseLanguage.colorRoles,
    typography: overrides.fontFamily
      ? {
          ...baseLanguage.typography,
          headingFont: overrides.fontFamily,
          bodyFont: overrides.fontFamily,
        }
      : baseLanguage.typography,
    spacingScale,
  });
  return {
    language: resultLanguage,
    source: Object.keys(overrides).length
      ? "explicit-prompt"
      : language
        ? "validated-project-language"
        : "curated-default",
  };
}
