# PR-5 — One controlled live session

Use this checklist only after Figma Desktop and one explicitly authorized, blank disposable Figma Design target are available. Keep `Test Shop — Phase 1 Storefront` closed. Never point a smoke task at a non-empty or unidentified page.

## Gate A: read-only preflight, once

1. In PowerShell at the repository root, run `npm run build:pr1-native-smoke`. Record the emitted build ID. This is a separate smoke build identity from the normal production-default build.
2. In Figma Desktop, reload the development plugin registered from this checkout's `manifest.json`. Open **More → Activity & Diagnostics**. Confirm that the foreground file/page is the authorized blank disposable target; do not assume manifest registration proves which build is loaded.
3. Use a fresh empty Chat and click **Run minimal fixture** once. The existing flow sends the correlated `protocol_probe`, read-only `eligibility`, and fixture `font_readiness` phases before it shows the one-root confirmation dialog. Check the displayed target scope and loaded UI/plugin IDs. **To finish Gate A without a write, cancel that dialog.** A passing probe is not permission to mutate.
4. Gate A passes only with matching observed loaded IDs, one correlated plugin receipt and response, read-only eligibility for the authorized blank page, and no canvas change. If any boundary fails, stop immediately. From **More → Activity & Diagnostics**, download the **Safe Diagnostics JSON once**; correlate the `smoke_preflight_*` events by request ID and record the first missing event. Do not retry blindly or send a full chat export.

## Gates B and C: only after Gate A and separate mutation authorization

5. After Gate A passes, obtain explicit authorization for the one-root write. Run **Run minimal fixture** once; its fresh preflight is required immediately before dispatch. Confirm only the named blank disposable target. Record the single root ID, ACK, complete geometry readback, durable completed checkpoint, and zero provider calls. If the result is ambiguous, keep the root/task and stop; Resume may reconcile read-only, never create a duplicate automatically.
6. Only after B passes, move to a different authorized blank page or fresh disposable file and a new empty Chat. Click **Run Persian dashboard** once and confirm that distinct target. Review Persian readability, mixed-script text, clipping, wrapping, RTL alignment, and actual native editability in Figma. Export Safe Diagnostics once if it fails. Do not use the minimal fixture page for C.

## Later gates and stop behavior

7. Do not run HUG comparison (D), provider-backed generation (E), live recovery/multi-screen work (F), or native visual acceptance (G) until upstream live gates pass. Obtain separate authorization before any paid provider call. The first real failure ends the session; export once, capture the first missing boundary, preserve all roots and checkpoints, and fix only the evidenced cause before a single targeted retest.
8. For task-level data, use the task workspace's **Safe diagnostics → Download JSON** control. For preflight events, use the **More → Activity & Diagnostics → Safe Diagnostics** download. These are sanitized. Do not use chat export or recovery JSON as diagnostics; those can contain prompts or user copy.

## Restore production defaults

After the live session, run `npm run build`, then `npm run verify:pr2-build`. Confirm the output reports PR-2 disabled and PR-4 default-off. This restores the normal development bundle; it does not change task mode or migrate stored checkpoints. Do not commit or push without approval.
