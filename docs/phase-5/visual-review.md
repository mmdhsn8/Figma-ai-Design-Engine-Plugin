# PR-5 — Visual review evidence

## Provenance and review setup

**STATIC GALLERY only.** `docs/phase-4/gallery.html` was served from this checkout over a temporary loopback-only HTTP server at `127.0.0.1:8765/gallery.html`, because the prior `file://` preview was blocked. The page loaded successfully. The server and temporary browser tab were closed after review. The page itself declares that it is an HTML approximation, not a Figma render.

No external assets, provider call, Figma file, user prompt, or private sample was sent or used. The browser screenshots were inspected live but were not saved as image artifacts. No Figma Desktop screenshots exist for this PR-5 run.

## Observed static examples

- **Residential, Persian RTL, mobile:** the V2 example places the welcome copy and primary action before a vertical metric stack, recent activity, and bottom navigation. Text is right-aligned in the visible RTL regions; the hierarchy is clear at phone-preview scale.
- **Apparel, Persian RTL, mobile:** the preview separates search/filter controls, featured products, detail, and a selection form. Image regions are explicitly labeled placeholders rather than claimed photography. At the narrow browser width, some supporting text is too small to judge reliably.
- **Healthcare, Persian RTL, mobile:** synthetic appointment details, booking fields, a status message, and chart summary are represented as separate regions. This is only a static hierarchy review; focus order, field behavior, and error states were not exercised.
- **Desktop scenarios:** residential, apparel, healthcare, SaaS, education, and logistics appear in the scenario inventory. At the narrow in-app browser viewport, 1440 × 900 examples are reduced to small cards. In the education preview, the action band and summary regions were visible, but their actual desktop readability and spacing could not be judged at that scale.
- The gallery labels the 10 synthetic scenarios, block inventory, variant names, and deterministic digests. These counts establish generated example coverage, not professional quality by themselves.

## Findings and limits

| Severity | Finding | Evidence and next verification |
| --- | --- | --- |
| Release blocker | The native HUG geometry discrepancy is still unresolved. | Prior local mock evidence reports expected `-31` HUG heights against mock measurements such as `42`, `24`, and `48`, with overflow findings. Compare the same `DesignProgramV1` in compiled mock and real Desktop after Gates A–C; do not weaken readback. |
| Review limitation | Desktop gallery cards are too small in the available narrow viewport for meaningful type-size, whitespace, or density judgment. | Review at an actual desktop browser width, then inspect generated native Figma canvases. No responsive scaling issue is asserted from this thumbnail view alone. |
| Unverified | Persian shaping, mixed RTL/LTR numerals, actual font fallback, wrap/clipping, Auto Layout settling, HUG/FILL/FIXED bounds, contrast, keyboard access, and editability. | Requires real Figma screenshots, native inspection/readback, and targeted interaction review in authorized disposable files. |
| Known asset limitation | Product imagery is synthetic placeholder illustration; no real photography or source provenance is present. | If a future task needs imagery, verify authorized asset provenance and live native placement separately. |

## Gate G result

**BLOCKED.** The static gallery was inspected, but there are no real Figma screens or approved screenshots to archive. No accessibility conformance or contrast score is claimed, and no optimization was made without a live measured bottleneck. See [production-acceptance.md](production-acceptance.md) and the existing [PR-4 engineering evidence](../phase-4/professional-visual-engine.md).
