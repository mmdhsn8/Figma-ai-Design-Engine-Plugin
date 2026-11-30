# Product Recovery PR-1 — Native Renderer Foundation

## Status

- **Implementation:** COMPLETE (offline source, fixture, UI gate and regressions)
- **Offline tests:** PASS for the opt-in build, focused existing PR-1 fixture/runtime regressions, typecheck and lint. The full suite and phase-5 verifier were not rerun after the staged preflight edits; results are recorded in [native-smoke-evidence.json](native-smoke-evidence.json).
- **Real Figma Desktop:** LIVE BLOCKED at the historical read-only preflight in the user-reported disposable `PR1 Native Smoke Test` file. The UI reported “The native smoke preflight timed out; no canvas content was changed.” The user reports the timeout repeated after plugin reload.
- **Acceptance:** LIVE BLOCKED. The new staged preflight has not been run in Desktop. No live UI/plugin identities, native root, ACK, readback, or checkpoint have been collected.
- **Protected document:** `Test Shop — Phase 1 Storefront` was not opened or modified.

The historical incident's last observable live boundary was the UI preflight timeout; plugin request receipt, font-list API call, response dispatch, and response validation were not observed. Its exact Desktop cause remains unconfirmed. The staged preflight now separates those boundaries in the opt-in build and passes compiled regressions. This does not resolve the historical timeout or satisfy the real Desktop acceptance gates below.

## Production ownership and dependency map

```text
Activity & Diagnostics developer control
  -> App.startPr1NativeSmoke (explicit confirmation for each new run)
  -> pr1NativeSmokePreflightBridge / protocol_probe (existing correlated channel; build flags only; no document/font reads)
  -> eligibility phase (read-only document/page identity, protected-title and blank-page checks)
  -> font_readiness phase only if the checked-in fixture requires a Persian-capable font; target identity is rechecked
  -> createPr1NativeSmokeTask (fixed one-screen DesignProgram + existing ChatTask)
  -> existing chatTaskBridge checkpoint save + read-after-write confirmation
  -> existing runUniversalDesignTask (the task/checkpoint owner)
  -> existing renderDesignProgramBridge (UI build identity, strict progress/ACK validation)
  -> plugin main design-program-render (scope + fixture guard)
  -> renderDesignProgramLocal (parse, compile, load fonts, native render, geometry settle,
     existing task-scoped adoption/receipt)
  -> correlated design-program-render-result ACK + UI ACK confirmation
  -> existing task-native-inspect bridge (same task/root/page/fingerprint)
  -> Universal readback verification + checkpoint save
  -> final ChatTask status/checkpoint confirmation
```

| Boundary | Verified owner and contract |
| --- | --- |
| Task state | `runUniversalDesignTask` in `src/ui/universal-design-task.ts` mutates the active `ChatTask`; the PR-1 route stores its fixture metadata in that same task. `ChatHistory` remains the conversation index, not a second task ledger. |
| Durable checkpoint | `chatTaskBridge` first completes the UI/plugin runtime handshake, canonicalizes task JSON, and sends byte count plus hash. The plugin controller routes to `handleChatTaskStorage`, which writes through `figma.clientStorage` and confirms the same revision by reading it back. The UI bridge reconciles an ambiguous write with a confirming read before allowing later native work. |
| Renderer entry | `design-program-render` is dispatched by the existing UI render bridge. Plugin `main.ts` validates it and calls `renderDesignProgramLocal`; the native writer remains `renderer.ts` and its task-scoped Figma tool executor. |
| Stable identities | The task ID is unique per confirmed run (`pr1-…`); the only screen is `screen-01`; the program/batch ID is `project-${taskId}`; UI request ID is the task owner's `${taskId}_render_screen-01_1`; generation comes from the saved job manifest. The renderer fingerprint is `dpv1-…`. The render receipt is `nrr-…`; native geometry readback has a separate `v1-…` revision. |
| Root ownership | The plugin verifies the current document/page and protected title before dispatch, tags/adopts the rendered subtree using the existing task identity, and records the existing page-scoped root receipt `fad.program-root.v1:${taskId}:screen-01`. A successful ACK must identify the expected screen, root, page parent, batch, fingerprint, build pair, and complete adoption operation list. |
| Lifecycle | The task saves its program before rendering, checkpoints the attached/ACKed root, performs `task-native-inspect`, validates complete geometry and ownership, then saves the verified screen. The task owner refuses `completed` unless every screen is verified and has a native readback revision. The UI then writes the smoke status `completed` through the same checkpoint bridge. |
| Progress and compatibility | Plugin render progress uses the shared strict message schemas and request/task/screen/generation identity. Render ACKs carry UI/plugin build IDs; the UI validates and confirms ACK acceptance back to the controller. The checkpoint bridge performs its own compatible build handshake. The PR-1 preflight reports the loaded UI/plugin IDs before confirmation. |
| Fonts and text | Preflight checks the local font list for the shared Persian-capable families. The normal renderer independently resolves and loads required fonts before changing native text. `programTextAutoResize` maps width/height modes to `HEIGHT` or `WIDTH_AND_HEIGHT`; Auto Layout sizing and settled geometry are verified by the existing renderer/readback functions. No font is downloaded or bundled. |
| Failure evidence | Native bridge failures retain structured codes and bounded attachment evidence where available; the task owner records first-failure stage/codes in the current task trace. Safe Diagnostics remains at More → Activity & Diagnostics → Download JSON. PR-1 metadata adds only fixture/version/digest/page/status/zero-provider structural fields. It does not export prompt, layer text, credentials, raw checkpoint JSON, or images. |
| Resume and ambiguity | Retry/Resume routes an existing smoke `ChatTask` back through `runUniversalDesignTask` using the saved expected root ID and receipt. The renderer reconciles that root from plugin-owned evidence and fails closed if it is missing, moved, or mismatched. Attached roots are retained on failure. A stop can fence later task/checkpoint commits; already-dispatched Figma writes cannot be claimed cancellable. A crash around final storage confirmation remains ambiguous until the existing bridge's read-after-write reconciliation succeeds. |

## Developer entrypoint and safety behavior

The UI control is shown only in Activity & Diagnostics when `VITE_PR1_NATIVE_SMOKE=pr1-native-smoke-v1` is present in the loaded build. Normal `npm run build` clears this flag; `npm run build:pr1-native-smoke` is the explicit opt-in build. Opening Chat or loading the plugin does not render a fixture.

Preflight uses the existing strict UIToPlugin/PluginToUI message schemas and FW7 diagnostics. The same request ID correlates the sequential `protocol_probe`, `eligibility`, and (when needed) `font_readiness` phases. All phases share the original 4,000 ms overall budget; each phase receives only the remaining time, so the staged path does not extend the historical timeout. FW7 stage names are `smoke_preflight_protocol_probe`, `smoke_preflight_eligibility`, and `smoke_preflight_font_readiness`; the font API event is `figma-api / list_available_fonts_async` within the last stage. No retries are automatic.

The protocol probe returns only the UI/plugin build identities and smoke flag. It does not read the document or page and does not call font APIs. Eligibility reads the current document/page identity and title, checks that the document matches the current Chat scope, rejects the protected Test Shop title, and requires zero top-level page children. Font readiness runs only when `pr1NativeSmokeRequiresFontReadiness(fixture)` is true; both checked-in PR-1 fixtures currently require it because they contain Persian native text. It rechecks that the document and page are unchanged and still blank before calling `figma.listAvailableFontsAsync()`. The plugin repeats the blank-page guard immediately before a new native fixture dispatch. Resume is allowed only when the page contains exactly the expected existing frame and its task identity, program fingerprint, and page-scoped root receipt match; the existing renderer then reconciles that root. A failed phase prevents later phases, confirmation, checkpoint creation, and new canvas writes.

Each new run requires a new empty Chat, a read-only preflight, and a positive confirmation naming the active document/page and stating that exactly one root will be written. The plugin independently checks its feature flag, build ID, current page and document, protected title, fixture digest and normalized native tree before calling the renderer. A renamed document can bypass the title check, so the modal's explicit disposable-file confirmation remains required. The dashboard control remains locked until the minimal fixture completes in the current plugin session and must use another authorized blank page or file.

The smoke path never calls Companion. Its Universal `model` dependency throws if called; the fixture program is pre-seeded as `program_saved`, and the UI refuses the route if FW5 visual review is enabled. Resume reuses the same task, never generates a new task ID or implicitly starts a new run.

## Windows Desktop acceptance procedure

1. Keep `Test Shop — Phase 1 Storefront` closed. Confirm `PR1 Native Smoke Test` is a blank disposable Figma Design page that is authorized for one root write. Do not run the test if the target page contains any existing nodes.
2. In PowerShell at the project root, run `npm run build:pr1-native-smoke`, reload the registered development plugin from this checkout's `manifest.json`, then open More → Activity & Diagnostics. The first hidden preflight phase verifies the loaded UI/plugin build identities before document inspection.
3. Click **Run minimal fixture** once. Review the confirmation's document/page and approve only this blank disposable target. Let the staged protocol probe, read-only eligibility check, font-readiness check, and fixture run finish. Verify the native root, ACK, readback, and completed checkpoint.
4. If any phase blocks, stop the run and download Safe Diagnostics JSON once from More → Activity & Diagnostics. Match the request ID and first missing `smoke_preflight_*` stage across UI and plugin events. Do not retry the same request or fixture blindly.
5. Only after the minimal fixture completes, use a different explicitly authorized blank page or fresh disposable file and a new empty Chat for **Run Persian dashboard**. Approve the target separately and verify its native root, ACK, readback, and completed checkpoint. Stop and collect its Safe Diagnostics once if a phase fails.
6. For the normal product build after acceptance work, run `npm run build`; this turns the developer entrypoint back off.

The current offline regression does not assert Desktop visual appearance, installed font coverage, Figma autosave state, live frame IDs, or loaded runtime IDs. Record a Desktop result only after observing it in the authorized file. One live minimal and dashboard pass is the hard gate; three consecutive runs and a reopen/reconcile pass provide the stronger recommended baseline.

## Phase 2 handoff — proven contract only

Offline work now exercises the fixture through the shared DesignProgram parser/compiler, existing Universal task owner, local native renderer, Figma API mock, native inspection executor and checkpoint revision calculation. Existing compiled-artifact tests exercise the general emitted plugin/controller and UI ACK/readback/checkpoint protocols. The fixture digest is independent of runtime task IDs. The trace receipt ID and geometry receipt are now kept in their distinct schema fields so successful readback can be checkpointed.

Still unproven until Desktop acceptance: real Figma font availability/rendering for Persian, native text bounds and wrapping on the active Figma version, actual scroll/Auto Layout geometry, loaded build identities, live root ID/page relation, real controller ACK delivery, and clientStorage read-after-write in Desktop. Phase 2 must not start on the premise that arbitrary model-generated layouts are accepted; it may use only the one-screen renderer contract above until those live gates pass.
