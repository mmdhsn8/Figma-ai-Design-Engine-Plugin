# PR-4 · Professional Visual Engine

**Status:** source implementation complete; deterministic compiler and build contracts pass offline. This is not a Figma Desktop acceptance report. The live gate remains blocked by the PR-1 preflight status reported in the brief, and no Figma Desktop or provider session was used here.

## 1. Architecture decision record

### Decision

Keep the single production route and add a versioned, opt-in visual compiler policy:

```mermaid
flowchart LR
  A[User prompt] --> B[Universal planner]
  B --> C[One-screen SemanticScreenSpec V1 or V2]
  C --> D[Deterministic semantic compiler]
  D --> E[Existing DesignProgramV1 parser and adapter]
  E --> F[Existing task owner and checkpoint]
  F --> G[Existing native renderer]
  G --> H[Native readback and task completion]
```

V1 continues through `compileSemanticScreen`. New V2 tasks use `compileProfessionalVisualScreen` and still produce `DesignProgramV1`. Both versions use the same task coordinator, renderer bridge, native renderer, receipts, and checkpoint store. There is no second writer, task ledger, renderer, or placement engine. Native rendering and readback code were left unchanged.

V2 adds bounded semantic direction and explicit variant selections, then lets the compiler synthesize editable frames, text, fills, and vector shapes. It reuses the project visual language and pinned Brand Kit tokens. It does not accept model-supplied node geometry, CSS, arbitrary resource URLs, or raw native Figma JSON. Image-led treatments compile to disclosed editable placeholders when an authorized image is unavailable.

### Source-derived baseline

| Area                | Verified before PR-4                                                                                                               | Gap addressed or retained                                                                                                                                                                   |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Production path     | V1 semantic schema/compiler already emitted `DesignProgramV1`; existing task owner and renderer were present.                      | Added V2 as a sibling compiler version in that route.                                                                                                                                       |
| Semantic vocabulary | The schema already supported all 15 block types used by the gallery.                                                               | The visual choice schema now gives nine high-value types bounded variants; content/state block semantics remain in the existing renderer path.                                              |
| Composition         | Existing V1 compiler had deterministic output but was visually constrained in hero, collection, metrics, and related compositions. | V2 adds task, editorial, image-placeholder and compact heroes; collection, KPI, list, chart, timeline, form, search, and navigation variations.                                             |
| Brand language      | Brand Kit and project visual-language tokens already existed.                                                                      | V2 records token provenance and applies pinned Brand Kit > explicit prompt > validated project language > curated defaults. Brand Kit tokens therefore win over conflicting prompt styling. |
| Native rendering    | Existing renderer owns native mutations, placement, receipts, and readback.                                                        | Preserved unchanged. Default cluster placement remains configured with a 120 px gap and 6,000 px row width in `src/plugin/canvas-placement.ts`.                                             |
| Evidence            | Prior fixtures and mock tests existed; live provider/Desktop acceptance was not established by this work.                          | Added deterministic synthetic gallery, static compiled preview, source-level integration checks, and explicit non-live labels.                                                              |

## 2. Source change inventory and migration

| File                                                                                                                                                                  | Change                                                                                                                                                                                                                                                                                                                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/shared/semantic-screen.ts`                                                                                                                                       | Adds strict `VisualDirectionV1Schema` and `ProfessionalVisualScreenSpecV2Schema`; validates block-to-variant ownership, device compatibility, image-placeholder disclosure and required variants; adds `compileProfessionalVisualScreen`, deterministic `semc2-*` digests, variant IDs and named composition paths. V1 compiler remains available. |
| `src/shared/professional-visual-policy.ts`                                                                                                                            | Implements versioned Brand Kit, prompt, project-language and curated-default token precedence for color roles, typography and spacing.                                                                                                                                                                                                             |
| `src/shared/universal-design.ts`                                                                                                                                      | Adds V2 manifest/compiler policy identity, token source, project language provenance, V2 screen-checkpoint fields, and bounded 320–430 × 568–1,200 mobile viewport support.                                                                                                                                                                        |
| `src/shared/design-program.ts`                                                                                                                                        | Accepts the supported bounded mobile viewport range in the existing DesignProgram schema.                                                                                                                                                                                                                                                          |
| `src/shared/chat-tools.ts`                                                                                                                                            | Adds V2 compose/repair schemas and provider contracts, plus V2-only lifecycle/tool routing. Runtime schema and Companion JSON Schema are checked against the same source contract.                                                                                                                                                                 |
| `src/ui/universal-design-task.ts`                                                                                                                                     | Pins V2 mode for a task, applies token policy, chooses the compiler from the saved mode, records compiler version/digest/variants, and reuses the persisted semantic spec on resume.                                                                                                                                                               |
| `src/shared/chat-task.ts`, `src/shared/chat-checkpoint-wire.ts`                                                                                                       | Persist and validate the `semantic-v2` mode and bounded selected variant IDs in the existing task checkpoint.                                                                                                                                                                                                                                      |
| `src/ui/App.tsx`, `src/shared/fw7-feature.ts`, `scripts/build.mjs`                                                                                                    | Adds `VITE_PR4_PROFESSIONAL_VISUAL=pr4-professional-visual-v1`. New tasks choose V2 only when both PR-2 and PR-4 flags are enabled. Default and PR-2-only builds retain their original modes and have distinct build identities.                                                                                                                   |
| `scripts/verify-pr2-build.mjs`, `package.json`                                                                                                                        | Verifies default-off, PR-2-only and PR-4-enabled identities and V1/V2 Companion contract parity. Adds `verify:pr4-opt-in` and `gallery:pr4`.                                                                                                                                                                                                       |
| `tests/fixtures/semantic-screen-gallery.ts`, `tests/semantic-screen-compiler.test.ts`, `tests/pr4-professional-visual.test.ts`, `tests/universal-design-chat.test.ts` | Adds synthetic cross-domain fixtures, compiler/contract regressions, V2 task-owner coverage, and a Stop/Resume check that proves saved V2 visual direction and variants are reused without a new provider call.                                                                                                                                    |
| `scripts/generate-pr4-visual-gallery.mjs`, `docs/phase-4/gallery.html`                                                                                                | Exports reproducible static HTML approximations from compiled `DesignProgramV1` programs. The page labels its evidence limits prominently.                                                                                                                                                                                                         |

The saved task mode is authoritative: existing V1 and legacy checkpoints keep their routes; V2 is only assigned to newly created tasks in an opt-in build. V2 checkpoints include the strict semantic specification, compiler identity/digest, selected bounded variants, and token provenance in the existing manifest/checkpoint. Resume recompiles from the saved semantic spec and pinned plan rather than asking the provider to recreate layout. Unknown schema/compiler versions are rejected by strict versioned parsing.

## 3. Gallery and deterministic evidence

Source fixtures: `tests/fixtures/semantic-screen-gallery.ts`. Regenerate the preview with `npm run gallery:pr4`. There are ten deterministic synthetic scenarios; each V2 output was compiled twice in the regression and compared for identical digest and program, parsed by `parseDesignProgram`, and accepted by `compileDesignProgram`.

| Scenario                      | Device / language                | V2 digest                |
| ----------------------------- | -------------------------------- | ------------------------ |
| Residential overview          | Mobile 390 × 844 / Persian RTL   | `semc2-e5c97ce210245f0a` |
| Residential overview          | Desktop 1440 × 900 / English LTR | `semc2-587d46721ae13a4c` |
| Apparel storefront            | Mobile 390 × 844 / Persian RTL   | `semc2-ba300fa0c67f8d60` |
| Apparel storefront            | Desktop 1440 × 900 / English LTR | `semc2-c07cd14bc79eba9b` |
| Healthcare appointment        | Mobile 390 × 844 / Persian RTL   | `semc2-5073d9614b3f737f` |
| Healthcare appointment        | Desktop 1440 × 900 / English LTR | `semc2-f8a0c3e46c071728` |
| SaaS activity overview        | Desktop 1440 × 900 / English LTR | `semc2-629854bb2e7fc6a1` |
| Education course and progress | Desktop 1440 × 900 / Persian RTL | `semc2-ef39bdf379ce6034` |
| Logistics dispatch            | Desktop 1440 × 900 / English LTR | `semc2-9bae0d2ba2a7f115` |
| Apparel storefront            | Mobile 320 × 844 / Persian RTL   | `semc2-3e5d09b08966ffa5` |

The gallery exercises all 15 existing semantic block types across scenarios. The V2 variant inventory exercised is:

`hero.editorial-text`, `hero.image-led-placeholder`, `hero.task-welcome`; `collection.balanced-grid`, `collection.featured-first`; `metrics.kpi-strip`, `metrics.highlight-first`; `navigation.bottom-tabs`, `navigation.top-bar`, `navigation.side-rail`; `search.filter-first`, `search.compact-search`; `form.task-form`, `form.settings-grid`; `timeline.chronological`, `timeline.progress-path`; `list.compact-rows`, `list.rich-results`; `chart-summary.bar-chart`, `chart-summary.comparison-list`.

The preview is an **HTML approximation of compiled program structure**, not a screenshot of Figma Desktop. It uses CSS to visualize the existing program tree. Its disclaimer states that it does not prove Figma text metrics, final native geometry, image import, editability, or live acceptance. Placeholder artwork is labeled as a placeholder and not presented as a real product photograph.

No visual rubric review was completed in this run. The browser security policy rejected opening the generated local `file:` URL, and I did not try another route to bypass that restriction. The artifact and structure evidence are available for a later review; this report makes no subjective visual-quality claim.

## 4. Before / after examples

The comparison uses identical semantic fixture content per domain. The left column uses `SemanticScreenSpecV1` / compiler V1; the right uses V2 direction and variants. Digest pairs below are embedded in the preview.

| Domain                    | V1 → V2 digest                                      | Structural change                                                                                                                                                                                                                                                                                      |
| ------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Residential / Persian RTL | `semc1-ce69577b7f4efc54` → `semc2-e5c97ce210245f0a` | The hero becomes an action-oriented task welcome; the first service metric gets explicit emphasis before supporting figures; recent activity remains chronological; bottom navigation stays device-appropriate. The hierarchy now directs attention to a resident action before secondary status.      |
| Apparel / Persian RTL     | `semc1-b155f5d3e5650ff1` → `semc2-ba300fa0c67f8d60` | A labeled native placeholder gives the merchandising hero an image-led proportion; the first collection item is featured; filter controls precede the collection; a detail region and size/print-placement form make product review and customization distinct. No placeholder is called a real photo. |
| Healthcare / Persian RTL  | `semc1-e78587aa50a59e96` → `semc2-5073d9614b3f737f` | The appointment-oriented hero is task-focused; the form, profile, messages, state, and summary stay distinct semantic regions instead of collapsing into equivalent cards. Synthetic data only; no real patient details are used.                                                                      |

These are source-level structure comparisons and static previews, not a human visual-quality score or a claim that the resulting native screens were reviewed in Figma.

## 5. Verification report

| Command / evidence                                                                                                                               | Result                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pre-change `npx vitest run tests/pr4-professional-visual.test.ts --maxWorkers=1`                                                                 | Failed before implementation because V2 schema/compiler were absent (2 expected failing regressions).                                                                                                                        |
| `npx tsc --noEmit --pretty false`                                                                                                                | Pass.                                                                                                                                                                                                                        |
| `npx vitest run tests/pr4-professional-visual.test.ts tests/semantic-screen-compiler.test.ts tests/universal-design-chat.test.ts --maxWorkers=1` | Pass: 127 tests in the relevant files, including schema strictness, token precedence, stable digests, all gallery programs, adapter compatibility, V1/V2 mode isolation, task-owner handoff, and V2 saved-checkpoint resume. |
| `npx vitest run tests/universal-design-chat.test.ts -t "resumes a saved professional visual compilation" --maxWorkers=1`                         | Pass after the final resume regression was added: saved V2 spec/variant/digest are reused and no additional model call is made; test stops at a deliberate offline renderer boundary.                                        |
| `npm run verify:pr4-opt-in`                                                                                                                      | Pass: separate PR-4 build identity; PR-4 enabled only for new tasks; Companion contracts match runtime schemas; no provider request sent.                                                                                    |
| `npm run verify:pr2-opt-in`                                                                                                                      | Pass: PR-2 enabled and PR-4 default-off.                                                                                                                                                                                     |
| `npm run verify:pr2-build`                                                                                                                       | Pass: default build has both PR-2 and PR-4 disabled; Companion identity/schema checks pass.                                                                                                                                  |
| `npm run gallery:pr4`                                                                                                                            | Pass: regenerated ten-scenario static preview.                                                                                                                                                                               |
| Targeted `npx eslint` on changed `.ts` / `.tsx` / `.mjs` files with `--max-warnings=0` (excluding `package.json`)                                | Pass for changed code.                                                                                                                                                                                                       |
| `npx prettier --check` on the three new source files                                                                                             | Pass. Existing repository files also fail Prettier in untouched baseline form, so they were not reformatted wholesale.                                                                                                       |
| `git diff --check`                                                                                                                               | Pass; Git reported expected LF-to-CRLF working-copy notices for modified text files.                                                                                                                                         |

The V2 resume experiment also surfaced an **unresolved mock geometry mismatch** when the task was allowed to run through the local native mock: the readback verifier reported `native_vertical_overflow` / `native_text_render_overflow`, including expected HUG heights of `-31` versus observed mock heights such as `42`, `24`, and `48`. This report does not classify the mismatch as an inaccurate mock or invalid compiled geometry; that needs a targeted comparison of the compiler geometry contract and mock layout model. The real readback gate was not weakened. V2 route/resume regressions therefore deliberately stop before native mutation and do not count as renderer acceptance.

No real provider request, Figma Desktop render, native screenshot, or live readback occurred. The mock/static evidence must not be interpreted as any of those results.

## 6. Risks and unsupported evidence

- **PR-1 preflight:** the brief reports the smoke-preflight communication as blocked. It was not independently run here or bypassed. Until it passes, live rendering acceptance remains blocked.
- **HUG geometry:** the local mock and expected-geometry mismatch above remains unclassified. Keep the existing native readback gate strict while comparing the two geometry models.
- **Provider shape:** provider-facing schemas and Companion contracts are aligned, but no genuine model output has been sampled. Provider behavior is pending.
- **Text and fonts:** source preserves editable text, direction, alignment, and dimensions, but actual Figma shaping, glyph fallback, line breaks, mixed RTL/LTR rendering, and font availability need Desktop evidence.
- **Assets:** no network or asset provider was used. Image treatments are native labeled placeholders unless an existing authorized local asset path is later verified.
- **Visual quality:** the gallery demonstrates structure and named variant diversity. It is not a human review, formal contrast certification, or quantified aesthetics score.
- **Responsive behavior:** supported mobile dimensions and a desktop profile affect deterministic composition; this does not establish a live responsive Figma prototype.

## 7. Acceptance verdict

| Gate                             | Verdict             | Evidence / boundary                                                                                                                                                          |
| -------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PR-4 implementation              | **IMPLEMENTED**     | Versioned compiler, token policy, provider contracts, saved mode/checkpoint integration, deterministic gallery and report are in source.                                     |
| Gate A · source/compiler offline | **PASS**            | V2 gallery compiles deterministically; existing DesignProgramV1 parser and adapter accept every gallery program; default, PR-2-only and PR-4 opt-in identities are verified. |
| Visual rubric review             | **PENDING**         | The static artifact is generated, but local preview inspection was blocked by the browser's `file:` URL policy. No visual review is claimed.                                 |
| Gate A · native mock readback    | **PENDING**         | V2 mock run exposed an unresolved HUG geometry mismatch. No readback gate was bypassed or weakened.                                                                          |
| Gate B · genuine provider        | **PENDING**         | No authorized provider session or call was used.                                                                                                                             |
| Gate C · Figma Desktop           | **BLOCKED BY PR-1** | Follows the brief's reported preflight blocker. No Desktop acceptance evidence was created.                                                                                  |
| Gate D · product readiness       | **NOT ESTABLISHED** | PR-5 still owns integrated provider, performance, resilience, and broad product acceptance.                                                                                  |

Overall: **PR-4 implemented with offline compiler/build pass; static visual review, native mock readback, provider behavior, and live acceptance remain pending.**

## 8. Minimal later live acceptance plan

After PR-1 preflight communication is a confirmed live pass, and with one explicitly authorized disposable Design file:

1. Run one task containing the Persian residential mobile, Persian apparel 320 px mobile, and English desktop SaaS fixtures through the existing renderer only.
2. Verify each saved screen ID maps to one root ID, its ACK and complete native readback, its checkpoint/digest/variant inventory, and completed task state. Compare actual screenshots for hierarchy, RTL text, distinct compositions, and non-overlap; select representative text, vector placeholder, form, and frame groups to confirm editability.
3. Perform one controlled Stop after the pre-dispatch checkpoint, resume that saved task once, and verify no duplicate root and no provider recomposition for already saved screens.
4. Inspect the disposable file only; leave protected files and pre-existing clusters untouched. Record provider model/version and sample size only if actual provider use is separately authorized.
