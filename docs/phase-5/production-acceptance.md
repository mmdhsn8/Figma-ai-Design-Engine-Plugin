# PR-5 — Production acceptance ledger

## Release decision

**RELEASE CANDIDATE — LIVE BLOCKED.** The offline artifacts and integrations pass the checks listed below. No new Figma Desktop run or real provider request was performed. No later live gate is treated as passed because of mocks, build checks, or the static gallery.

## Baseline and environment

- Inspection date: 2026-12-03 (Asia/Tehran).
- Repository: `C:\Users\rayan-it\Desktop\figma ai engine v2\Figma Plugin Updated`.
- Branch / HEAD: `main` / `d03846db19ce8930159bb06f4f649db8909dfb88`.
- Initial `git status --short`: clean. PR-1 through PR-4 source and documentation were present before this work.
- Figma manifest: repository `manifest.json`; it points to `dist/plugin.js` and `dist/ui.html`. The compiled verifier found this checkout's manifest registered in Figma settings. That verifies a registration path, not which plugin build is currently loaded.
- Final on-disk default build identity: `git-d03846db19ce-504701db7c02a3320a870382f98aff5a7f70340f7458422e50bf4772335b2aa0`.
- Final default flags: PR-1 smoke **OFF**, PR-2 semantic compiler **OFF**, PR-4 professional visual compiler **OFF**. PR-2 and PR-4 remain opt-in for new tasks.
- Active Desktop UI identity, active plugin identity, actual document/page identity, and target authorization: **NOT OBSERVED**. The current desktop app inventory contained no Figma Desktop window.

## Gate ledger

Statuses are for live acceptance. Offline subchecks are recorded with their own provenance and do not promote a live gate.

| Gate | Status | Evidence and provenance |
| --- | --- | --- |
| A — Desktop communication and preflight | **BLOCKED — AWAITING LIVE ENVIRONMENT** | `P5-DESKTOP-01`: no Figma Desktop window or authorized blank disposable target was available. Active loaded UI/plugin identities and a new correlated probe were not observed. Historical PR-1 evidence remains a UI timeout after 4,000 ms; plugin receipt, font API start/completion, and correlated response were not observed, so the cause remains unconfirmed. Provenance: historical user-reported REAL FIGMA DESKTOP evidence in `docs/phase-1/native-smoke-evidence.json`, plus current desktop inventory. |
| B — Minimal native render | **BLOCKED** | Gate A has not passed. PR-1 fixture/runtime paths passed only in compiled mocks (`P5-PR1-MOCK-01`); there is no real root ID, ACK, native readback, or Desktop checkpoint. |
| C — Persian RTL native smoke | **BLOCKED** | Gates A–B have not passed. Mock fixture coverage is not native font, shaping, clipping, or visual evidence. A second authorized blank page/file is still required. |
| D — HUG geometry classification | **BLOCKED** | Gates A–C have not passed. The existing mock discrepancy remains unresolved: expected HUG heights included `-31`, while mock readback included `42`, `24`, and `48`, with `native_vertical_overflow` / `native_text_render_overflow`. No Desktop comparison exists, so neither mock nor renderer is classified as the cause. |
| E — Real provider to Figma | **BLOCKED** | No authorized real provider session or spending approval was present, and no live Desktop target was available. Real provider calls: **0**. Synthetic provider fixtures in tests remain MOCK evidence. |
| F — Recovery and multi-screen correctness | **BLOCKED** | The 1/2/3/10-screen paths exercised by offline suites use synthetic providers and Figma mocks. No real interruption, plugin reload, Resume, root count, or multi-screen ordering was observed. |
| G — Visual review and release decision | **BLOCKED** | The PR-4 gallery was reviewed as a STATIC GALLERY over loopback HTTP (`P5-GALLERY-01`). It is not a Figma screenshot. No real Figma screens, editability, native contrast, or live performance were reviewed; the HUG blocker remains. |

## First missing boundary

The current first blocker is environmental: no active Figma Desktop surface and no named, authorized blank disposable page were available for this run. No new live request was sent. In the earlier user-reported PR-1 incident, the last observable event was the UI timeout; the first missing observable event was the correlated `pr1-native-smoke-preflight-result` within the shared 4,000 ms deadline. The evidence does not establish whether the plugin received the request, whether a Figma API call stalled, or why the response was absent.

The existing PR-1 flow stages `protocol_probe`, read-only `eligibility`, then fixture-specific `font_readiness` under one deadline and asks for explicit confirmation before writing. Both fixtures require a Persian-capable font. The historical deadline must not be extended without live stage timings.

## Evidence index

| ID | Provenance | Result |
| --- | --- | --- |
| `P5-BASELINE-01` | Repository inspection | Clean initial worktree; branch/HEAD, manifest, scripts, existing phase documents, feature flags, and source paths recorded above. |
| `P5-COMPILED-01` | COMPILED INTEGRATION | `npm run verify:phase5`: pass; companion boots on ephemeral loopback; plugin/UI artifacts match the default build; runtime compatibility file: 6 passed, 2 skipped. This is not Desktop acceptance. |
| `P5-MODES-01` | COMPILED INTEGRATION | `npm run verify:pr2-build`, `npm run verify:pr2-opt-in`, and `npm run verify:pr4-opt-in`: pass. Default-off, PR-2-only, and PR-2+PR-4 identities are distinct. |
| `P5-PR1-MOCK-01` | MOCK | `npm run build:pr1-native-smoke` followed by PR-1 fixture/runtime tests: 12 passed. No provider request or real Figma document was used. PR-1 smoke identity differs from default identity after the build-ID correction. |
| `P5-FULL-01` | MOCK / COMPILED INTEGRATION | `npm test`: 54 files passed; 925 passed, 2 skipped. Mock timing printed by the suite is not a product benchmark. |
| `P5-STATIC-01` | STATIC GALLERY | `docs/phase-4/gallery.html` served from `127.0.0.1` and visually inspected. The temporary server and tab were closed; no screenshot artifact was retained. |
| `P5-QUALITY-01` | Repository checks | Typecheck, lint, and `git diff --check` pass. |

## Safety and preservation

`Test Shop — Phase 1 Storefront` was not opened or used. No Figma document or canvas root was mutated, deleted, renamed, or reset. No live task checkpoint or History was accessed or lost. No real provider credentials, calls, purchases, or API costs were used. No commit or push was made.
