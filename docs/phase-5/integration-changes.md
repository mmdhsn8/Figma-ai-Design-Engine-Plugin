# PR-5 — Integration changes and source map

## Changes made

### Build identity now distinguishes existing runtime modes

The mode matrix showed that `npm run build` and `npm run build:pr1-native-smoke` produced different bundles but shared the same build identity (`git-d03846db19ce-cf5bd3d2561cd2d7449f1ef5e5dd4d68d9144426e5f0b498861fad44217e969e`). The build identity input omitted the already-existing PR-1 smoke and diagnostics markers. Since UI/plugin compatibility handshakes use this identity, a mixed default/smoke bundle pair could appear compatible.

`scripts/build.mjs` now hashes the same existing diagnostics and PR-1/PR-2/PR-4 compile markers that it passes into Vite. The two build verifiers use matching default-off marker values, and `scripts/verify-pr2-build.mjs` asserts that the smoke and normal default identities differ. No new feature flag or task mode was added.

Observed IDs after the fix:

| Build | Identity | Verification |
| --- | --- | --- |
| Default PR-2/PR-4 off | `git-d03846db19ce-504701db7c02a3320a870382f98aff5a7f70340f7458422e50bf4772335b2aa0` | `npm run verify:pr2-build` |
| PR-1 native smoke | `git-d03846db19ce-7b599d9b76877f49e6d0e612f61f322f0d2ebe0357f96eb509d99bcd5ecc99e1` | `npm run build:pr1-native-smoke` plus focused mock runtime tests |
| PR-2 on, PR-4 off | `git-d03846db19ce-8010e1b79fd4f8aac3562fa9d1a1ce1cb0862d39ea7925b63ccb76e8c0aab19e` | `npm run verify:pr2-opt-in` |
| PR-2 and PR-4 on | `git-d03846db19ce-c8f4e9417735cbbe221bc57f155bfeae2cf6f3859191f21f5702d333b4b9c141` | `npm run verify:pr4-opt-in` |

### Phase 5 default-build verifier aligns with the build inputs

`scripts/verify-phase5-build.mjs` originally computed an identity without the empty PR-2/PR-4 marker names used by `scripts/build.mjs`; a fresh default build therefore failed its own identity assertion. The verifier now supplies the default-off values, including the PR-1 marker and diagnostics value. Plain `npm run verify:phase5` now passes against the default bundle without shell-specific environment setup.

### Corrected a stale malformed-checkpoint fixture

The controller-reload regression used `viewport.width: 401` while expecting a schema issue at `task.projectPlan.viewport.width`. The current mobile schema accepts widths from 320 through 430, so 401 was valid and the test observed a different cross-field issue. The fixture now uses 431, which violates the declared bound and exercises the intended sanitization assertion. Before: the focused runtime test failed at `tests/plugin-runtime-compatibility.test.ts:1270`. After: focused test passes, and the full suite passes.

No renderer, task coordinator, message protocol, checkpoint schema, recovery behavior, or persisted task mode was changed. No Figma canvas mutation or provider call was made.

## As-implemented request and state ownership map

| Boundary | Implemented path | Owner / evidence |
| --- | --- | --- |
| Provider transport and strict response parsing | `src/ui/companion-client.ts` (provider requests and bounded responses); `src/companion/server.ts` (tool contracts and server flow) | No real provider session was used in PR-5. Tests use synthetic responses. |
| Plan and one-screen Compose calls | `src/ui/universal-design-task.ts:1007` (task owner), plan validation around `:1606`, one-screen Compose scheduling around `:1896–2071` | The single task owner pins the mode and state in the existing `ChatTask`; V1/V2 Compose is selected by the saved mode. |
| V1/V2 semantic compile to `DesignProgramV1` | `src/shared/semantic-screen.ts:2078` (`compileSemanticScreen`) and `:2082` (`compileProfessionalVisualScreen`); `src/shared/design-program.ts:114` and `:470` (schema/parse) | Deterministic compiler output is schema-checked before dispatch. |
| Task-owned dispatch | `src/ui/App.tsx:1957`; `src/ui/universal-design-task.ts:1007` | `runUniversalDesignTask` is the authoritative coordinator and state-transition owner. It saves intent before dispatch. |
| UI/plugin render bridge and ACK | `src/ui/design-program-bridge.ts:380–709` | Listener is registered before dispatch; responses correlate by request/task/screen/generation/build identity. ACK alone does not complete the task. |
| Plugin message handler and renderer | `src/plugin/main.ts:160`, `:440`, `:644`; `src/plugin/design-program-spike.ts:59` | One plugin handler dispatches to the existing renderer. No parallel renderer was added. |
| Native readback | `src/ui/task-native-bridge.ts:21`; `src/plugin/figma-tool-executor.ts:1587`, `:1789`, `:4161` | Task-owned inspection returns native structure and geometry; incomplete readback remains unverified. |
| Durable checkpoint and confirmation | `src/ui/chat-task-bridge.ts:97–237`; `src/plugin/main.ts:335–363`; `src/plugin/chat-task-storage.ts:99` | The existing task owner waits for the correlated storage result; checkpoint state is canonical for task completion/resume. |
| PR-1 staged preflight | `src/ui/App.tsx:2062–2131`; `src/ui/design-program-bridge.ts:723–814`; `src/plugin/main.ts:160–305` | Protocol probe → read-only eligibility → fixture font readiness share the existing deadline. This flow has not been run in current Desktop. |

## Regression and validation evidence

- `npm test`: **54 test files passed; 925 passed, 2 skipped**. Includes mock recovery and multi-screen traces; those timings are not real performance measurements.
- `npm run verify:phase5`: **6 passed, 2 skipped** in `tests/plugin-runtime-compatibility.test.ts`; companion boot and emitted artifact identity passed.
- `npm run verify:pr2-build`: default flags passed; PR-2/PR-4 off.
- `npm run verify:pr2-opt-in`: PR-2 on / PR-4 off passed.
- `npm run verify:pr4-opt-in`: PR-2+PR-4 on passed.
- PR-1 focused fixture/runtime run: **2 files, 12 passed**, with synthetic Figma API mocks. Both smoke fixtures are font-dependent by design.
- `npm run typecheck -- --pretty false`, `npm run lint`, and `git diff --check`: pass.
- No real provider, Desktop, live readback, or native visual capture was performed.
