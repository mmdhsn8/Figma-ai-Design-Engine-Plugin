# PR-3 — Reliable execution and recovery

## Scope and current topology

`runUniversalDesignTask` in `src/ui/universal-design-task.ts` owns each task's screen state transitions. Its injected `save` dependency is the single task-checkpoint writer; `App.tsx` sends `chat-task-save` through `src/ui/chat-task-bridge.ts`, where the plugin storage result is correlated and confirmed before the task owner proceeds. A validated `DesignProgramV1` and incremented render attempt are checkpointed before a new native render request is sent. Figma canvas writes and UI storage writes are separate systems; there is no transaction spanning them.

For a native screen, root evidence has distinct owners:

| Evidence | Location | Authority |
| --- | --- | --- |
| Page-scoped root receipt | Figma page plugin data, keyed by task and screen | Candidate root lookup; must agree with node identity |
| Native ownership and geometry | Root plugin data (task, screen batch, fingerprint, built marker, geometry receipt) plus native tree | Figma-side identity and renderer readback |
| Adoption receipt | Existing task-scoped tool state and matching node plugin data | Confirms every root-subtree node was adopted for this task |
| Screen/task completion | Serialized `ChatTask` checkpoint | Canonical UI task state; `verified` requires successful native inspection and a confirmed save |
| FW7/Safe Diagnostics and React live progress | Bounded event traces or transient UI state | Observability only; never proves root ownership or completion |

The UI render bridge in `src/ui/design-program-bridge.ts` registers its listener before dispatch. Messages correlate by request ID, task ID, task generation, screen, page-scoped document ID, program fingerprint/batch, and UI/plugin build IDs. A valid render result is followed by task checkpoint persistence and a separate `task-native-inspect` readback. A late result is diagnostic; it does not change another task or bypass readback/checkpoint validation. The plugin heartbeat map is transient and only blocks recovery when an earlier request on the same task/screen/page has not produced a complete receipt.

`documentId` is currently page-scoped: `src/plugin/main.ts` derives it from the file key and active page ID. Generic native dispatch checks that scope before and during execution. Page switching therefore fails closed. Legacy/Semantic route mode and compiler metadata remain pinned in the existing task/manifest; recovery uses the already-saved compiled `DesignProgramV1` and makes no provider request.

## Recovery change

An ambiguous checkpoint has `status: rendering`: the render attempt and saved program were persisted, but a complete UI result may not have been checkpointed. Previously, Resume incremented and dispatched another render until `renderAttempts` reached three, then failed before the existing renderer could inspect the page. Progress carrying an attached root was transient and was not a substitute for durable ownership evidence.

Resume now sends a deterministic `design-program-render` request with `reconcileOnly: true`, using the existing typed UI↔plugin protocol and matching production build identity. This route compiles the saved program, verifies a unique page-receipted root with matching task, screen, batch, fingerprint, built marker, geometry receipt, complete native geometry, instance ownership, and persisted per-node adoption state. It does not call `renderMultiScreenDesign`, write node/page plugin data, register missing adoption state, or save changed task state in the plugin tool store. If the earlier plugin request is still active without a complete receipt, the plugin returns `native_reconciliation_busy` before inspection.

On success, the normal task owner records the recovered ownership receipt, durably checkpoints `rendered`, performs its separate native inspection, and durably checkpoints `verified`. Only after all screens are verified and saved may the task become `completed`. On missing, partial, conflicting, moved, unreceipted, or unadopted roots, reconciliation fails closed; the screen remains `rendering` with a specific error code, the task is non-success, the canvas is retained, and no new render is dispatched. This deliberately does not turn absence of a visible root into proof that an earlier operation cannot still attach one.

## State transition and invariant table

| Current checkpoint / event | Allowed next action | Persisted evidence | Failure behavior |
| --- | --- | --- | --- |
| `program_saved` | Save render attempt intent, then send one native render request | Valid program/fingerprint, target document/page scope, attempt number | Save/authorization failure sends no render |
| Intent checkpoint confirmed, pre-dispatch Stop or authorization failure | Restore the saved screen to `program_saved` and keep the prior attempt count | The task owner has not entered the UI bridge; no plugin request was sent | Resume may safely use the same next attempt; the checkpoint writer records this boundary |
| `rendering` on Resume | Read-only `reconcileOnly` request; never a new render | Existing attempt identity plus saved program | No root or incomplete receipt stays unresolved; no root creation/deletion |
| Unique owned root found | Verify same page, program geometry, instance ownership, task adoption receipts | Root ID, batch/fingerprint, deterministic root ref, complete operation IDs and node count | Any ambiguity, moved node, partial tree, missing geometry/adoption state fails closed |
| Reconciliation response received | Save screen as `rendered`; then request task-native inspection | Correlated result from matching UI/plugin builds; root identity receipt | Response alone is not `verified` or `completed` |
| Native inspection complete | Save `verified` and readback revision | Exact root/page/parent and geometry coverage | Incomplete or mismatched readback remains non-success |
| Every requested screen is verified | Save task `completed` | Each screen's root/adoption/readback evidence is in the checkpoint | Failed checkpoint write cannot display durable completion |
| Stop/timeout after dispatch | Keep attached/possible root; later Resume reconciles only | Persisted pre-dispatch intent and current attempt; plugin progress is diagnostic | No blind retry or automatic rollback; unresolved state retains the canvas |

## Stop points and recovery

| Stop point | Canvas expectation | Checkpoint expectation | Resume action |
| --- | --- | --- | --- |
| Before render intent save | No render request | Existing saved program/status | Save intent only after authorization and current scope checks |
| After intent save, before the UI bridge call begins | No plugin request was sent | Restore `program_saved`; retain the prior attempt count | Reuse the same next attempt after Resume |
| Once the UI bridge call begins, before a confirmed result | Zero, partial, or complete root is possible | `rendering`, attempt ID remains stable | Read-only reconciliation only; no automatic second render |
| During native font/render/geometry work | Figma operation may be non-interruptible | `rendering`; progress does not imply ownership | Existing plugin request blocks reconciliation until it has a complete receipt; otherwise fail closed |
| Root attached, response lost | Root remains; no deletion | `rendering`, possibly without root ID | Find only by page receipt and exact native identity, then read back |
| Result received, checkpoint write fails | Root remains | Prior checkpoint stays authoritative | Resume reconciles the exact root and retries task persistence through the existing owner |
| Screen checkpointed, later screen not started | Earlier verified roots remain | Earlier screen `verified`; later screens retain saved states | Continue in screen order; no already-verified root is rendered again |

Native rendering is sequential by screen in the task owner. Model planning/composition may be scheduled with bounded parallelism, but native screen dispatch and readback are handled in saved order. The existing render attempt limit remains in place for new renders; it is not increased or used to bypass reconciliation.

## Diagnostics and verification limits

Read-only recovery uses the existing `design-program-render` correlation and FW7/Safe Diagnostics path. The request and result carry the explicit `reconcileOnly` marker. New boundaries distinguish `ui_reconciliation_started`, `ui_reconciliation_received`, and `ui_reconciliation_failed`; progress/response events are also tagged as read-only reconciliation. Reconciliation results do not increment native render ACK counters.

Offline regressions exercise the Legacy lost-ACK recovery at the prior attempt cap, the no-root fail-closed path, the existing Semantic mode-pinning path, and a compiled UI bridge calling the emitted production plugin bundle. The compiled test confirms matching build IDs, unchanged canvas/plugin data and tool-state persistence, and no font API calls during reconciliation. The Semantic coverage does not prove native recovery geometry: a separate mocked HUG geometry case fails and remains a mock limitation. These tests use the Figma mock; they do not establish actual Desktop API, font, geometry, autosave, or checkpoint behavior.

## Acceptance status

- PR-1 remains **LIVE BLOCKED**. Its historical Desktop preflight timeout is not explained or cleared by this change.
- PR-2 remains offline-only; provider and Desktop acceptance are pending.
- PR-3 recovery implementation and compiled/offline verification are separate from live acceptance. The real Desktop gate remains blocked until PR-1 passes in an explicitly authorized disposable file and the loaded UI/plugin identities are observed.
- No Desktop file was opened or changed for this implementation. No provider call, commit, or push was made.
