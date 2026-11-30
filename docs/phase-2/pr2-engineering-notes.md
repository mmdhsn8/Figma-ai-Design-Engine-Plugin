# PR-2 Semantic Screen Compiler

## Status

Implementation and offline contract/compiler verification are complete for the opt-in semantic route. This is not PR-2 acceptance:

- PR-1 remains **LIVE BLOCKED / NOT ACCEPTED**. No Desktop run was performed for PR-2.
- No genuine provider request was made. Provider verification is pending explicit authorization and a suitable session.
- Native Desktop rendering, readback, checkpoint acceptance, and visual review are pending. A compiled bundle or local Figma mock is not live evidence.

No Test Shop document, existing user root, History, checkpoint store, or real Figma document was opened or changed. There were no commits or pushes.

## Production call path and ownership

```text
User request
  → existing Universal project Planner
  → one screen's semantic Compose call
  → existing Companion contract / provider tool request
  → shared strict SemanticScreenSpecV1 parser
  → pure deterministic semantic compiler
  → existing DesignProgram normalize + parser + quality preflight
  → existing Universal task/checkpoint owner
  → existing UI/plugin render bridge and native renderer
  → existing ACK, task-scoped readback, and checkpoint completion
```

| Stage               | Canonical input → output                                                                                                   | Owner                                                            | Mutation rights                                                |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------- |
| Planner             | User brief → `ProjectPlanV1`, shared visual language and per-screen plan                                                   | Existing Universal task coordinator / provider contract          | No Figma mutation                                              |
| Semantic Compose    | One saved screen plan → one `SemanticScreenSpecV1` with the same `screenId`                                                | Existing Companion/provider lifecycle, parsed by `chat-tools.ts` | No Figma mutation                                              |
| Compiler            | Valid semantic spec + saved plan + pinned visual language → one existing `DesignProgramV1` screen and deterministic digest | Pure shared compiler                                             | No provider, clock, network, or Figma calls                    |
| Normalize/preflight | Existing `DesignProgramV1` → normalized program, measured findings and fingerprint                                         | Existing Universal task coordinator                              | No Figma mutation                                              |
| Native execution    | Saved program → task-owned native root and receipt                                                                         | Existing render bridge/plugin renderer                           | Renderer only, under existing task/document/page authorization |
| Completion          | Existing ACK + native readback → verified screen checkpoint                                                                | Existing task/checkpoint owner                                   | Persists only this task's confirmed state                      |

The screen Composer cannot produce Figma node IDs, renderer node trees, geometry, sizing properties, findings, or execution status. One Compose call carries one `screenId` and one semantic screen. The Planner remains project-level. Semantic tasks use the same renderer, owner, receipt, readback, and checkpoint path as the existing Universal route.

## Semantic contract and compiler rules

`SemanticScreenSpecV1` is a strict, bounded, non-recursive block union. It checks unique block IDs, exact reading-order membership, language/direction agreement, target device, screen identity, enum values, field lengths, block/item limits, and the serialized input-size limit before layout work. It covers hero, metrics, collections, lists, timelines, search, forms, navigation, tabs, chart summaries, details, states, messages, profiles, and action groups.

The compiler groups ordered semantic blocks into the saved Planner regions. It fails with a `SEMANTIC_INVALID` diagnostic if the spec cannot supply at least one block per planned region. The model prompt states that requirement. Output IDs are stable semantic IDs; native root IDs remain owned by the existing renderer.

The compiler's sizing source of truth is `SEMANTIC_LAYOUT_RULES` in `src/shared/semantic-screen.ts`:

| Role                               | Compiler sizing                                                                                         | Existing renderer meaning                                               |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Screen root                        | Fixed width and height for the chosen viewport; vertical-scroll normalization may grow the content body | Fixed viewport profile and the existing scroll-body behavior            |
| Planned regions and section groups | Fixed profile-derived width, HUG height                                                                 | Bounded profile width with content-sized Auto Layout height             |
| Editable text                      | FILL width, HUG height                                                                                  | Text wraps inside its Auto Layout parent and preserves its full content |
| Buttons, inputs, navigation items  | FILL width, FIXED height; minimum target 44 px, preferred control height 48 px                          | Existing FILL/FIXED control sizing and touch-target validator           |
| Mobile / desktop columns           | Mobile up to 2 metric columns; desktop up to 3 content columns and 4 metric columns                     | Distinct layout grouping at 390 px and 1440 px profiles                 |

Color roles, typography, and spacing are read from the saved project visual language. The compiler emits editable text, frames, and rectangles, plus labeled placeholders for optional image slots. It does not flatten screens into images or invent document assets. Final text shaping and actual Figma font metrics remain native runtime checks.

The compiled Companion verifier counts renderer-owned layout property occurrences in the actual model-facing Compose JSON Schemas. The existing `compose_design_program` schema has 22 occurrences (`width`: 10, `height`: 10, `fontSize`: 1, `nodeId`: 1) from its renderer program tree; `compose_semantic_screen_v1` has 0 occurrences of the measured raw geometry and renderer identity fields. This verifies a smaller model contract, not fewer real provider repair calls; provider repair frequency has not been measured.

## Structural fixture gallery

The offline gallery is in `tests/fixtures/semantic-screen-gallery.ts`. Its six fixtures cover each of three distinct domains at both viewport profiles, with Persian RTL on mobile and English LTR on desktop. Each fixture has five semantic blocks and three Planner-owned regions.

| Domain / profile              | Screen kind and layout family        | Ordered structure                                 | Planner regions                             |
| ----------------------------- | ------------------------------------ | ------------------------------------------------- | ------------------------------------------- |
| Residential / mobile / fa-IR  | analytics / analytics / split intent | hero → metrics → timeline → actions → navigation  | heading → building-summary → primary-action |
| Residential / desktop / en-US | analytics / analytics / split intent | hero → metrics → timeline → actions → navigation  | heading → building-summary → primary-action |
| Apparel / mobile / fa-IR      | catalog / commerce / columns intent  | search → collection → tabs → detail → list        | heading → discovery → product-review        |
| Apparel / desktop / en-US     | catalog / commerce / columns intent  | search → collection → tabs → detail → list        | heading → discovery → product-review        |
| Healthcare / mobile / fa-IR   | form / focused-form / stack intent   | profile → form → state → messages → chart-summary | heading → appointment → next-action         |
| Healthcare / desktop / en-US  | form / focused-form / stack intent   | profile → form → state → messages → chart-summary | heading → appointment → next-action         |

`tests/semantic-screen-compiler.test.ts` snapshots these structures and checks deterministic digests, unique output IDs, exact planned region mapping, the existing `parseDesignProgram`, and `compileDesignProgram`. It exercises all 15 block types, long Persian copy, request-size rejection, and a missing-region rejection.

Automated structure checks do not prove aesthetic quality. A future visual review must inspect hierarchy, spacing, wrapping and clipping, editable text, touch targets, visual differentiation, RTL order/shaping, placeholder disclosure, mobile density, and desktop use of available width for every approved fixture.

## Migration and compatibility

`VITE_PR2_SEMANTIC_COMPILER` is the single build-time switch. Normal `npm run build` resolves it to OFF. `npm run build:pr2-semantic-compiler` opts in only newly created Universal tasks; task creation pins `semanticCompilerMode`. Resume uses that saved mode, while missing/legacy values remain on the existing program Composer. The PR-2 flag state contributes to the build identity, and the compiled verifier asserts opt-in/off identities differ. The semantic manifest version, source spec, compiler version/digest, and block count are checkpointed without replacing existing program, root, receipt, or History ownership.

The provider-facing Compose and Repair parameters are generated from the same Zod action schemas used by the runtime parser. The compiled Companion verification dynamically checks this equality and exercises valid and wrong-screen-ID calls without sending any provider request.

## Verification evidence and limits

The focused offline integration test reaches the existing task owner's renderer interface and intentionally returns `offline_native_boundary_blocked` there. It verifies the compiled program and semantic source were checkpointed before dispatch; the test asserts no mock page mutation and does not synthesize a native ACK or readback.

During development, a separate in-memory Figma mock execution attached a temporary mock root, then failed geometry verification because that mock kept HUG Auto Layout containers at one pixel instead of settling native content bounds. This is a synthetic mock observation only. It is not evidence of a Desktop result, and it does not establish the cause of the historical PR-1 timeout. No renderer behavior was changed to work around it. The downstream native result remains unknown until the authorized live gate is available.

Build commands:

```text
npm run verify:pr2-build
npm run verify:pr2-opt-in
```

The verifier checks that `manifest.json` points to the verified UI/plugin outputs, UI/plugin source build identity, default-off versus explicit opt-in UI bundle state, compiled Companion tool schemas, compiled lifecycle tool allowlists, and the compiled Companion response parser. It makes no provider or Figma request and does not inspect Figma Desktop's active development registration.

Latest offline evidence for this source state:

- `npx vitest run --maxWorkers=1 --hookTimeout=30000` — 53 files passed; 912 passed, 2 skipped. It ran against the existing PR-1 smoke-enabled test bundle; these are compiled/mock tests, not Desktop acceptance.
- `npx vitest run tests/semantic-screen-compiler.test.ts tests/universal-design-chat.test.ts -t 'semantic screen compiler|pins semantic mode' --maxWorkers=1` — 2 files passed; 5 passed, 109 skipped.
- `npm run typecheck -- --pretty false` and `npm run lint` — passed.
- `npm run verify:pr2-opt-in` — compiled UI/plugin/Companion passed with the semantic mode enabled for newly created Universal tasks; schema/parser checks passed; no provider request was sent.
- `npm run verify:pr2-build` — compiled UI/plugin/Companion passed with the normal feature flag disabled; schema/parser checks passed; no provider request was sent. This was the final build state.
- The verified opt-in build ID was `git-e87603c282e6-bd6bdc21ee23983b4bda0a54cdff18a9821c4b344125d3e423aa5dfe6c7dd2c3`; the default-off build ID was `git-e87603c282e6-73b3cda7c881d36469b9db3d23c7ef4910b1d722817bc7c6a45cb15ad7c5f4ad`.
- `npx vitest run tests/plugin-runtime-compatibility.test.ts --maxWorkers=1 --hookTimeout=30000` — 1 compiled-runtime file passed; 6 passed, 2 skipped.
- `npx prettier --check src/shared/semantic-screen.ts tests/fixtures/semantic-screen-gallery.ts tests/semantic-screen-compiler.test.ts scripts/verify-pr2-build.mjs docs/phase-2/pr2-engineering-notes.md package.json` — passed. The repository-wide format check has a pre-existing 291-file failure surface; unrelated files were not formatted.

### One controlled provider-integration procedure (gated)

This procedure is not executable until PR-1 passes its authorized Desktop native gate and the user separately authorizes a genuine provider request. It is one task run, not a retry loop:

1. Build the opt-in pair with `npm run build:pr2-semantic-compiler` and `npm run build:companion`; confirm the output build identity.
2. In a newly authorized disposable Figma Design file, load that matching UI/plugin pair. Verify the loaded build IDs and semantic opt-in mode in the existing Safe Diagnostics before starting a new one-screen Universal task. Never use Test Shop or an existing user root.
3. Submit one fixed English/mobile one-screen brief (for example: a residential activity overview with a hero, two metrics, a short maintenance timeline, and a primary review action; sample content explicitly illustrative). Do not repeat the task if any stage fails.
4. Export Safe Diagnostics and verify the same task/screen identity across the provider request, `compose_semantic_screen_v1` receipt, parser result, compiler version/digest, existing DesignProgram preflight, and native task trace. If native dispatch is reached, also verify the real ACK, task-scoped readback, and checkpoint completion required by PR-1.
5. Record only sanitized structural evidence. Stop at the first missing or rejected boundary; do not infer provider or Desktop success from the schema verifier or mock tests.

## Later acceptance gates

1. Resolve and pass the existing PR-1 live native gate on its authorized disposable Figma Design file. Do not use Test Shop.
2. Only after that gate passes, authorize a genuine provider request if provider acceptance is wanted; record the provider contract/parser/compiler evidence without persisting raw prompts or credentials.
3. Build the opt-in UI/plugin pair, verify the loaded build identities, run the approved gallery fixtures in one authorized disposable file, and capture actual native ownership, ACK, readback, and checkpoint evidence for each screen.
4. Review the actual rendered layouts visually in Persian RTL and English LTR at mobile and desktop sizes. A passing parser, test, build, or local mock is not visual acceptance.
