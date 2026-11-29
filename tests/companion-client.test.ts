import { describe, expect, it, vi } from "vitest";
import { MAX_SECTION_BYTES } from "../src/shared/generation-limits";
import { captureUniversalProviderEvidence, UNIVERSAL_MODEL_CONTRACT_VERSION } from "../src/shared/chat-tools";
import {
  CompanionClientError,
  type CompanionStatus,
  disconnectLocalSession,
  discoverAuthorizedModels,
  discoverAuthorizedModelCatalog,
  getCompanionHealth,
  getCompanionStatus,
  generateAuthorizedDesign,
  pollLocalPairing,
  reopenChatGPTSignIn,
  reopenLocalApproval,
  restoreLocalCompanionSession,
  restoreLocalSession,
  requestLocalPairing,
  runSmokeRequest,
  reviewAuthorizedVisual,
  streamAuthorizedChat,
} from "../src/ui/companion-client";
import { ONE_PIXEL_PNG } from "./visual-fixtures";
import { FW5_VISUAL_REVIEW_RUBRIC } from "../src/shared/fw5-provider-visual-review";
import type { VisualReviewGrantV1, VisualReviewRequestV1 } from "../src/shared/fw5-visual-qa";
import { createFW5VisualReviewAdapter } from "../src/ui/fw5-visual-review-adapter";
import type { ChatTask } from "../src/shared/chat-task";

describe("Figma UI companion client", () => {
  it("builds a one-image scoped request and maps only typed, correlated provider issues", async () => {
    const image = new Uint8Array(Buffer.from(ONE_PIXEL_PNG, "base64"));
    const review: VisualReviewRequestV1 = {
      version: 1,
      requestId: "fw5_review_capture_01",
      taskId: "task-fw5-review-001",
      taskGeneration: "generation-task-fw5-review-001",
      screenId: "screen-01",
      documentId: "document-1",
      pageId: "page-1",
      rootId: "review-root-1",
      programFingerprint: "dpv1-0123456789abcdef",
      readbackRevision: "v1-01234567",
      receiptId: "fw5-capture-receipt-01",
      imageRevision: 1,
      viewport: { width: 390, height: 844 },
      scrollIntent: "none",
      nodes: [{ nodeId: "review-root-1", type: "FRAME", bounds: { x: 0, y: 0, width: 390, height: 844 }, visible: true }],
      program: { programId: "review-program", programRevision: 1, screenId: "screen-01", viewport: { width: 390, height: 844 }, language: "en", direction: "ltr", scrollIntent: "none", nodes: [] },
      pngBytes: image,
    };
    const grant: VisualReviewGrantV1 = {
      version: 1, authorized: true, recipient: "authorized-image-provider", authorizationId: "fw5_review_auth_01",
      taskId: review.taskId, taskGeneration: review.taskGeneration, screenId: review.screenId, documentId: review.documentId,
      pageId: review.pageId, rootId: review.rootId, programFingerprint: review.programFingerprint,
      readbackRevision: review.readbackRevision, receiptId: review.receiptId, imageRevision: 1,
      provider: "openai-responses", model: "account-model", sessionId: "0123456789abcdef", accountScope: "a".repeat(64), consentImageCount: 1,
    };
    let transport: Record<string, unknown> | undefined;
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      expect(input).toBe("http://localhost:1455/v1/visual-review");
      transport = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return Response.json({
        version: 1,
        requestId: review.requestId,
        model: "account-model",
        capability: { status: "supported", provenance: "provider_result", model: "account-model" },
        response: {
          verdict: "findings", confidence: 0.91,
          findings: [{ issueCode: "text_clipped", severity: "warning", confidence: 0.9,
            imageLocation: { x: 0.1, y: 0.2, width: 0.3, height: 0.1 }, matchedNativeNodeId: "review-root-1",
            nodePath: "frame", evidence: "Text appears clipped at the lower edge.", proposedAction: "none", recheckRequired: true }],
        },
      });
    });
    const result = await reviewAuthorizedVisual("paired-local-token", review, grant, fetcher);
    expect(result).toMatchObject({ kind: "vision", verdict: "findings", taskId: review.taskId, rootId: review.rootId,
      findings: [{ nodeId: "review-root-1", evidence: "Text appears clipped at the lower edge.", imageLocation: { x: 0.1 }, safeToAutoRepair: false }] });
    expect(transport).toMatchObject({ provider: "openai-responses", consentImageCount: 1, contentType: "image/png", rubric: FW5_VISUAL_REVIEW_RUBRIC, byteLength: image.byteLength });
    expect(transport?.pngBase64).toBe(ONE_PIXEL_PNG);
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("requires affirmative one-image consent and revalidates task, model, session, and root around transport", async () => {
    const image = new Uint8Array(Buffer.from(ONE_PIXEL_PNG, "base64"));
    const request = {
      version: 1 as const, requestId: "fw5_review_capture_01", taskId: "task-fw5-review-001", taskGeneration: "generation-task-fw5-review-001",
      screenId: "screen-01" as const, documentId: "document-1", pageId: "page-1", rootId: "review-root-1",
      programFingerprint: "dpv1-0123456789abcdef", readbackRevision: "v1-01234567", receiptId: "fw5-capture-receipt-01",
      imageRevision: 1 as const, viewport: { width: 390, height: 844 }, scrollIntent: "none" as const,
      nodes: [{ nodeId: "review-root-1", type: "FRAME" as const, bounds: { x: 0, y: 0, width: 390, height: 844 }, visible: true }],
      program: { programId: "review-program", programRevision: 1, screenId: "screen-01" as const, viewport: { width: 390, height: 844 },
        language: "en", direction: "ltr" as const, scrollIntent: "none" as const, nodes: [] },
      pngBytes: image,
    } satisfies VisualReviewRequestV1;
    const identity = {
      taskId: request.taskId, taskGeneration: request.taskGeneration, imageRevision: 1 as const, screenId: request.screenId,
      documentId: request.documentId, pageId: request.pageId, rootId: request.rootId, programFingerprint: request.programFingerprint,
      readbackRevision: request.readbackRevision, receiptId: request.receiptId,
    };
    const task = {
      id: request.taskId, documentId: request.documentId,
      universalScreens: [{ screenId: request.screenId, status: "rendered", rootRef: "review-root-ref", nativeRootNodeId: request.rootId,
        nativePageId: request.pageId, fingerprint: request.programFingerprint }],
    } as unknown as ChatTask;
    const status = {
      companion: "connected", auth: "ready", authLabel: "Ready", planUseAuthorized: true, modelCount: 1,
      sessionId: "0123456789abcdef", accountScope: "a".repeat(64),
    } satisfies CompanionStatus;
    const prompts: string[] = [];
    let inspections = 0;
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({
      version: 1, requestId: request.requestId, model: "account-model",
      capability: { status: "supported", provenance: "provider_result", model: "account-model" },
      response: { verdict: "pass", confidence: 0.92, findings: [] },
    }));
    const adapter = createFW5VisualReviewAdapter({
      enabled: true, mode: "review+bounded-repair", token: "paired-local-token", model: "account-model",
      models: [{ slug: "account-model", displayName: "Account Model", imageInput: "supported" }],
      session: { sessionId: status.sessionId!, accountScope: status.accountScope! },
      task, assertCurrent: vi.fn(), getStatus: async () => status,
      inspectRoot: async () => {
        inspections++;
        return {
          type: "task-native-inspection-result", success: true, taskId: request.taskId, nativePageId: request.pageId,
          expectedRootStatus: "present", geometry: { receipt: request.readbackRevision },
          nodes: [{ ref: "review-root-ref", id: request.rootId, parentId: undefined }],
        } as unknown as Extract<import("../src/shared/messages").PluginToUIMessage, { type: "task-native-inspection-result" }>;
      },
      confirm: (message) => { prompts.push(message); return true; },
      fetcher,
    });
    const grant = await adapter.authorize(identity);
    expect(grant).toMatchObject({ provider: "openai-responses", model: "account-model", consentImageCount: 1, imageRevision: 1 });
    expect(prompts[0]).toContain("This authorization covers only this one image");
    expect(prompts[0]).toContain("the initial screenshot");
    const result = await adapter.reviewer!.review(request, grant!, new AbortController().signal);
    expect(result).toMatchObject({ verdict: "pass", rootId: request.rootId });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(inspections).toBe(2);

    const denied = createFW5VisualReviewAdapter({
      enabled: true, mode: "review", token: "paired-local-token", model: "account-model", models: [{ slug: "account-model", displayName: "Account Model", imageInput: "supported" }],
      session: { sessionId: status.sessionId!, accountScope: status.accountScope! }, task, assertCurrent: vi.fn(), getStatus: async () => status,
      inspectRoot: async () => { throw new Error("No transmission follows denied consent."); }, confirm: () => false, fetcher,
    });
    await expect(denied.authorize(identity)).resolves.toBeUndefined();
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("discovers the local companion and starts approval without exposing a terminal code", async () => {
    const healthFetcher = vi.fn<typeof fetch>(async () => Response.json({ companion: "running" }));
    expect(await getCompanionHealth(healthFetcher)).toBe(true);
    expect(healthFetcher).toHaveBeenCalledWith(
      "http://localhost:1455/v1/health",
      expect.objectContaining({ method: "GET", mode: "cors", credentials: "omit" }),
    );
    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json({ attemptId: "a".repeat(43), expiresInMs: 90_000, approvalOpened: true }),
    );
    const attempt = await requestLocalPairing("v".repeat(43), fetcher);
    expect(attempt).toEqual({
      attemptId: "a".repeat(43),
      expiresInMs: 90_000,
      approvalOpened: true,
    });
    expect(fetcher).toHaveBeenCalledWith(
      "http://localhost:1455/v1/pairing/attempt",
      expect.objectContaining({
        mode: "cors",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        body: JSON.stringify({ verifier: "v".repeat(43) }),
      }),
    );
  });

  it("rejects malformed local pairing proofs before issuing a network request", async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(requestLocalPairing("too-short", fetcher)).rejects.toMatchObject({
      category: "pairing_failed",
    } satisfies Partial<CompanionClientError>);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("polls an attempt with its verifier and validates approved session credentials", async () => {
    const pendingFetch = vi.fn<typeof fetch>(async () => Response.json({ status: "pending" }));
    expect(await pollLocalPairing("a".repeat(43), "v".repeat(43), pendingFetch)).toEqual({
      status: "pending",
    });
    const approvedFetch = vi.fn<typeof fetch>(async () =>
      Response.json({
        status: "approved",
        sessionToken: "s".repeat(43),
        restoreTicket: "FADP1T:" + "A".repeat(64),
        restoreAvailable: true,
      }),
    );
    expect(await pollLocalPairing("a".repeat(43), "v".repeat(43), approvedFetch)).toEqual({
      status: "approved",
      sessionToken: "s".repeat(43),
      restoreTicket: "FADP1T:" + "A".repeat(64),
      restoreAvailable: true,
    });
  });

  it("restores a saved pairing after a plugin UI remount without starting OAuth", async () => {
    const ticket = "FADP1T:" + "A".repeat(64);
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ sessionToken: "s".repeat(43) }))
      .mockResolvedValueOnce(
        Response.json({
          companion: "connected",
          auth: "scope_granted",
          authLabel: "Ready",
          planUseAuthorized: true,
          modelCount: 0,
        }),
      );

    await expect(restoreLocalCompanionSession(ticket, fetcher)).resolves.toMatchObject({
      token: "s".repeat(43),
      status: { auth: "scope_granted", planUseAuthorized: true },
    });
    expect(fetcher.mock.calls.map(([url]) => String(url))).toEqual([
      "http://localhost:1455/v1/pairing/restore",
      "http://localhost:1455/v1/status",
    ]);
    expect(fetcher).not.toHaveBeenCalledWith(
      expect.stringContaining("/v1/auth/start"),
      expect.anything(),
    );
  });

  it("rejects malformed or forged restore tickets before sending them", async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(restoreLocalSession("not-a-ticket", fetcher)).rejects.toMatchObject({
      category: "pairing_failed",
    } satisfies Partial<CompanionClientError>);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("reopens the system approval page only for a pending local proof", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ opened: true }));
    await expect(
      reopenLocalApproval("a".repeat(43), "v".repeat(43), fetcher),
    ).resolves.toBeUndefined();
    expect(fetcher).toHaveBeenCalledWith(
      "http://localhost:1455/v1/pairing/open",
      expect.objectContaining({
        body: JSON.stringify({ attemptId: "a".repeat(43), verifier: "v".repeat(43) }),
      }),
    );
  });

  it("offers a separate user-triggered retry for a pending ChatGPT browser flow", async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json({
        status: {
          companion: "connected",
          auth: "signing_in",
          authLabel: "Signing in",
          planUseAuthorized: false,
          modelCount: 0,
        },
      }),
    );
    expect(await reopenChatGPTSignIn("s".repeat(43), fetcher)).toMatchObject({
      auth: "signing_in",
    });
    expect(fetcher).toHaveBeenCalledWith(
      "http://localhost:1455/v1/auth/open",
      expect.objectContaining({ body: "{}" }),
    );
  });

  it("treats the health probe as offline when loopback is unavailable", async () => {
    const offline = vi.fn<typeof fetch>(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(getCompanionHealth(offline)).rejects.toMatchObject({
      category: "connection_failed",
    });
  });

  it("can clear only the local pairing session", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ disconnected: true }));
    await expect(disconnectLocalSession("s".repeat(43), fetcher)).resolves.toBeUndefined();
    expect(fetcher).toHaveBeenCalledWith(
      "http://localhost:1455/v1/pairing/disconnect",
      expect.objectContaining({ body: "{}" }),
    );
  });

  it("validates status payloads and maps server errors to safe categories", async () => {
    const badStatus = vi.fn<typeof fetch>(async () =>
      Response.json({ auth: "ready", token: "secret" }),
    );
    await expect(getCompanionStatus("x".repeat(40), badStatus)).rejects.toMatchObject({
      category: "unknown",
    });

    const denied = vi.fn<typeof fetch>(async () =>
      Response.json({ error: "plan_use_scope_missing" }, { status: 403 }),
    );
    await expect(discoverAuthorizedModels("x".repeat(40), denied)).rejects.toMatchObject({
      category: "plan_use_scope_missing",
    });

    const verified = vi.fn<typeof fetch>(async () =>
      Response.json({
        companion: "connected",
        auth: "ready",
        authLabel: "Ready",
        planUseAuthorized: true,
        modelCount: 1,
        inferenceVerifiedModel: "account-model",
      }),
    );
    await expect(getCompanionStatus("x".repeat(40), verified)).resolves.toMatchObject({
      inferenceVerifiedModel: "account-model",
    });
  });

  it("preserves the official model slug/display-name shape", async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json({ models: [{ slug: "model-slug", displayName: "Model Display Name" }] }),
    );
    expect(await discoverAuthorizedModels("x".repeat(40), fetcher)).toEqual([
      { slug: "model-slug", displayName: "Model Display Name" },
    ]);
  });

  it("returns the authenticated catalog and its same-response status together", async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json({
        models: [{ slug: "provider/model-a", displayName: "Model A" }],
        status: {
          companion: "connected",
          auth: "scope_granted",
          authLabel: "Scope granted",
          planUseAuthorized: true,
          modelCount: 1,
        },
      }),
    );
    await expect(discoverAuthorizedModelCatalog("s".repeat(40), fetcher)).resolves.toMatchObject({
      models: [{ slug: "provider/model-a" }],
      status: { auth: "scope_granted", modelCount: 1 },
    });
  });

  it("bounds local Companion requests and distinguishes timeout from caller cancellation", async () => {
    vi.useFakeTimers();
    try {
      const hanging = vi.fn<typeof fetch>(
        async (_input, init) =>
          await new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener(
              "abort",
              () => reject(new DOMException("Aborted", "AbortError")),
              { once: true },
            );
          }),
      );
      const timedOut = getCompanionHealth(hanging);
      const timeoutAssertion = expect(timedOut).rejects.toMatchObject({
        category: "request_timed_out",
      });
      await vi.advanceTimersByTimeAsync(20_001);
      await timeoutAssertion;

      const controller = new AbortController();
      const cancelled = discoverAuthorizedModels("s".repeat(40), hanging, controller.signal);
      controller.abort();
      await expect(cancelled).rejects.toMatchObject({ category: "request_cancelled" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("sends only the selected account-visible model through the smoke action", async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json({
        success: true,
        completed: true,
        text: "OK",
        status: {
          companion: "connected",
          auth: "ready",
          authLabel: "Ready",
          planUseAuthorized: true,
          modelCount: 1,
          inferenceVerifiedModel: "account-model",
        },
        diagnostic: {
          model: "account-model",
          stage: "stream",
          outcome: "completed",
          terminalEvent: "response.completed",
          lastEvent: "response.completed",
          eventCount: 2,
          responseBytes: 128,
        },
      }),
    );
    await expect(
      runSmokeRequest("session-bearer", "account-model", fetcher),
    ).resolves.toMatchObject({
      text: "OK",
      status: { inferenceVerifiedModel: "account-model" },
      diagnostic: { model: "account-model", terminalEvent: "response.completed" },
    });
    const options = fetcher.mock.calls[0]?.[1];
    expect(options?.method).toBe("POST");
    expect(new Headers(options?.headers).get("authorization")).toBe("Bearer session-bearer");
    expect(options?.body).toBe(JSON.stringify({ model: "account-model" }));
  });

  it("maps structured capability errors and exposes only sanitized streaming diagnostics", async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json(
        {
          error: "unsupported_capability",
          diagnostic: {
            model: "gpt-5.6-luna",
            stage: "http",
            outcome: "http_error",
            httpStatus: 400,
            errorCode: "subscription_sharing_unsupported_capability",
            errorParam: "text.format",
          },
          ignoredSensitiveMessage: "this field must not become the displayed diagnostic",
        },
        { status: 400 },
      ),
    );
    await expect(runSmokeRequest("session-bearer", "gpt-5.6-luna", fetcher)).rejects.toMatchObject({
      category: "unsupported_capability",
      diagnostic: {
        model: "gpt-5.6-luna",
        httpStatus: 400,
        errorCode: "subscription_sharing_unsupported_capability",
        errorParam: "text.format",
      },
    });
  });

  it("streams one selected screen from the companion and verifies completion metadata", async () => {
    const designRequest = {
      prompt: "Create a two-screen English dashboard for a small team.",
      target: "desktop" as const,
      screenCount: 2,
      language: "en" as const,
      style: "calm and editorial",
      projectType: "dashboard" as const,
      theme: "light" as const,
    };
    const designText = '{"screens":[]}';
    const fetcher = vi.fn<typeof fetch>(
      async () =>
        new Response(designText, {
          headers: {
            "Content-Type": "application/json",
            "X-FAD-Request-Id": "req-design",
            "X-FAD-Model": "account-model",
            "X-FAD-Completed": "response.completed",
            "X-FAD-Response-Bytes": String(new TextEncoder().encode(designText).byteLength),
          },
        }),
    );
    await expect(
      generateAuthorizedDesign(
        "session-bearer",
        "req-design",
        "account-model",
        designRequest,
        [],
        fetcher,
        undefined,
        ["home"],
        undefined,
        [],
        undefined,
        undefined,
        { id: "identity", sequence: 0 },
      ),
    ).resolves.toBe(designText);
    const [url, options] = fetcher.mock.calls[0]!;
    expect(url).toBe("http://localhost:1455/v1/design");
    expect(options?.method).toBe("POST");
    expect(new Headers(options?.headers).get("authorization")).toBe("Bearer session-bearer");
    expect(JSON.parse(String(options?.body))).toEqual({
      requestId: "req-design",
      model: "account-model",
      request: designRequest,
      screenIds: ["home"],
      section: { id: "identity", sequence: 0 },
    });

    const oversizedSection = vi.fn<typeof fetch>(
      async () =>
        new Response("{}", {
          headers: {
            "Content-Type": "application/json",
            "X-FAD-Request-Id": "req-section-large",
            "X-FAD-Model": "account-model",
            "X-FAD-Completed": "response.completed",
            "X-FAD-Response-Bytes": String(MAX_SECTION_BYTES + 1),
          },
        }),
    );
    await expect(
      generateAuthorizedDesign(
        "session-bearer",
        "req-section-large",
        "account-model",
        designRequest,
        [],
        oversizedSection,
        undefined,
        ["home"],
        undefined,
        [],
        undefined,
        undefined,
        { id: "identity", sequence: 0 },
      ),
    ).rejects.toMatchObject({ category: "response_too_large" });

    const mismatched = vi.fn<typeof fetch>(
      async () =>
        new Response("{}", {
          headers: {
            "Content-Type": "application/json",
            "X-FAD-Request-Id": "other-request",
            "X-FAD-Model": "account-model",
            "X-FAD-Completed": "response.completed",
            "X-FAD-Response-Bytes": "2",
          },
        }),
    );
    await expect(
      generateAuthorizedDesign(
        "session-bearer",
        "req-design",
        "account-model",
        designRequest,
        [],
        mismatched,
      ),
    ).rejects.toMatchObject({ category: "response_incomplete" });
  });

  it("preserves bounded validation issues returned by the companion", async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json(
        {
          error: "invalid_design_request",
          issues: [
            "screenNames: Enter the same number of screen names as the selected screen count.",
          ],
          ignored: "untrusted detail",
        },
        { status: 400 },
      ),
    );
    await expect(
      generateAuthorizedDesign(
        "session-bearer",
        "req-invalid-contract",
        "account-model",
        {
          prompt: "Create a mobile app with two screens.",
          target: "mobile",
          screenCount: 2,
          language: "en",
          style: "",
          projectType: "product",
          theme: "auto",
        },
        [],
        fetcher,
      ),
    ).rejects.toMatchObject({
      category: "invalid_design_request",
      validationIssues: [
        "screenNames: Enter the same number of screen names as the selected screen count.",
      ],
    });
  });

  it("retries one clean SSE EOF for the same screen without accepting partial output", async () => {
    const designRequest = {
      prompt: "Create a three-screen English storefront.",
      target: "mobile" as const,
      screenCount: 3,
      screenNames: ["Home", "Products", "Cart"],
      language: "en" as const,
      style: "",
      projectType: "storefront" as const,
      theme: "auto" as const,
    };
    const designText = '{"projectName":"Store","screens":[{"id":"home","children":[]}]}';
    const success = () =>
      new Response(designText, {
        headers: {
          "Content-Type": "application/json",
          "X-FAD-Request-Id": "req-home",
          "X-FAD-Model": "account-model",
          "X-FAD-Completed": "response.completed",
          "X-FAD-Response-Bytes": String(new TextEncoder().encode(designText).byteLength),
        },
      });
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json(
          {
            error: "response_incomplete",
            diagnostic: {
              model: "account-model",
              stage: "stream",
              outcome: "stream_ended_without_terminal",
              httpStatus: 200,
              lastEvent: "response.output_text.delta",
              eventCount: 2_331,
              responseBytes: 625_484,
              generatedBytes: 8_590,
            },
          },
          { status: 502 },
        ),
      )
      .mockImplementationOnce(async () => success());
    const onRetry = vi.fn();

    await expect(
      generateAuthorizedDesign(
        "session-bearer",
        "req-home",
        "account-model",
        designRequest,
        [],
        fetcher,
        undefined,
        ["home"],
        onRetry,
      ),
    ).resolves.toBe(designText);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenCalledOnce();
    expect(fetcher.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
      {
        requestId: "req-home",
        model: "account-model",
        request: designRequest,
        screenIds: ["home"],
      },
      {
        requestId: "req-home",
        model: "account-model",
        request: designRequest,
        screenIds: ["home"],
      },
    ]);
  });

  it("stops after one clean-EOF retry when the retry also ends incomplete", async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json(
        {
          error: "response_incomplete",
          diagnostic: {
            model: "account-model",
            stage: "stream",
            outcome: "stream_ended_without_terminal",
            httpStatus: 200,
          },
        },
        { status: 502 },
      ),
    );

    await expect(
      generateAuthorizedDesign(
        "session-bearer",
        "req-one-eof-retry",
        "account-model",
        {
          prompt: "Create a mobile storefront.",
          target: "mobile",
          screenCount: 1,
          language: "en",
          style: "",
          projectType: "storefront",
          theme: "auto",
        },
        [],
        fetcher,
        undefined,
        ["home"],
      ),
    ).rejects.toMatchObject({
      category: "response_incomplete",
      diagnostic: { outcome: "stream_ended_without_terminal" },
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("retries a stream timeout once for the same screen request", async () => {
    const designRequest = {
      prompt: "Create a mobile storefront.",
      target: "mobile" as const,
      screenCount: 1,
      language: "en" as const,
      style: "",
      projectType: "storefront" as const,
      theme: "auto" as const,
    };
    const designText = '{"projectName":"Store","screens":[{"id":"home","children":[]}]}';
    const timeoutResponse = () =>
      Response.json(
        {
          error: "request_timed_out",
          diagnostic: {
            model: "account-model",
            stage: "stream",
            outcome: "timed_out",
            httpStatus: 200,
            timeoutKind: "idle",
            elapsedMs: 300_000,
            idleMs: 15,
            lastDeltaAgeMs: 15,
          },
        },
        { status: 502 },
      );
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(timeoutResponse())
      .mockResolvedValueOnce(
        new Response(designText, {
          headers: {
            "Content-Type": "application/json",
            "X-FAD-Request-Id": "req-timeout-home",
            "X-FAD-Model": "account-model",
            "X-FAD-Completed": "response.completed",
            "X-FAD-Response-Bytes": String(new TextEncoder().encode(designText).byteLength),
          },
        }),
      );

    await expect(
      generateAuthorizedDesign(
        "session-bearer",
        "req-timeout-home",
        "account-model",
        designRequest,
        [],
        fetcher,
        undefined,
        ["home"],
      ),
    ).resolves.toBe(designText);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
      {
        requestId: "req-timeout-home",
        model: "account-model",
        request: designRequest,
        screenIds: ["home"],
      },
      {
        requestId: "req-timeout-home",
        model: "account-model",
        request: designRequest,
        screenIds: ["home"],
      },
    ]);
  });

  it("bounds timeout retries and does not retry after cancellation", async () => {
    const timeoutResponse = () =>
      Response.json(
        {
          error: "request_timed_out",
          diagnostic: {
            model: "account-model",
            stage: "stream",
            outcome: "timed_out",
            httpStatus: 200,
            timeoutKind: "idle",
          },
        },
        { status: 502 },
      );
    const designRequest = {
      prompt: "Create a mobile storefront.",
      target: "mobile" as const,
      screenCount: 1,
      language: "en" as const,
      style: "",
      projectType: "storefront" as const,
      theme: "auto" as const,
    };
    const fetcher = vi.fn<typeof fetch>(async () => timeoutResponse());

    await expect(
      generateAuthorizedDesign(
        "session-bearer",
        "req-timeout-limit",
        "account-model",
        designRequest,
        [],
        fetcher,
        undefined,
        ["home"],
      ),
    ).rejects.toMatchObject({ category: "request_timed_out" });
    expect(fetcher).toHaveBeenCalledTimes(2);

    const controller = new AbortController();
    const cancelledFetcher = vi.fn<typeof fetch>(async () => timeoutResponse());
    await expect(
      generateAuthorizedDesign(
        "session-bearer",
        "req-timeout-cancelled",
        "account-model",
        designRequest,
        [],
        cancelledFetcher,
        controller.signal,
        ["home"],
        () => controller.abort(),
      ),
    ).rejects.toMatchObject({ category: "request_cancelled" });
    expect(cancelledFetcher).toHaveBeenCalledOnce();

    for (const stage of ["http", "stream"]) {
      const headerTimeoutFetcher = vi.fn<typeof fetch>(async () =>
        Response.json(
          {
            error: "request_timed_out",
            diagnostic: {
              model: "account-model",
              stage,
              outcome: "timed_out",
              timeoutKind: "overall",
            },
          },
          { status: 502 },
        ),
      );
      await expect(
        generateAuthorizedDesign(
          "session-bearer",
          "req-header-timeout",
          "account-model",
          designRequest,
          [],
          headerTimeoutFetcher,
        ),
      ).rejects.toMatchObject({ category: "request_timed_out" });
      expect(headerTimeoutFetcher).toHaveBeenCalledOnce();
    }
  });

  it("accepts multi-megabyte streamed JSON split at arbitrary byte boundaries", async () => {
    const content = JSON.stringify({ copy: "طراحی چندصفحه‌ای ".repeat(150_000) });
    const bytes = new TextEncoder().encode(content);
    expect(bytes.byteLength).toBeGreaterThan(2 * 1_024 * 1_024);
    const sizes = [1, 2, 17, 4_097, 63_000];
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        let offset = 0;
        let index = 0;
        while (offset < bytes.length) {
          const end = Math.min(bytes.length, offset + sizes[index++ % sizes.length]!);
          controller.enqueue(bytes.slice(offset, end));
          offset = end;
        }
        controller.close();
      },
    });
    const fetcher = vi.fn<typeof fetch>(
      async () =>
        new Response(stream, {
          headers: {
            "Content-Type": "application/json",
            "X-FAD-Request-Id": "req-large",
            "X-FAD-Model": "account-model",
            "X-FAD-Completed": "response.completed",
            "X-FAD-Response-Bytes": String(bytes.byteLength),
          },
        }),
    );
    await expect(
      generateAuthorizedDesign(
        "session-bearer",
        "req-large",
        "account-model",
        {
          prompt: "Create a large multi-screen design with realistic content.",
          target: "mobile",
          screenCount: 2,
          language: "en",
          style: "",
          projectType: "auto",
          theme: "auto",
        },
        [],
        fetcher,
      ),
    ).resolves.toBe(content);
  });

  it("reports user cancellation separately from a connection failure", async () => {
    const controller = new AbortController();
    const fetcher = vi.fn<typeof fetch>(
      async (_input, init) =>
        await new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            {
              once: true,
            },
          );
        }),
    );
    const pending = runSmokeRequest("x".repeat(40), "account-model", fetcher, controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ category: "request_cancelled" });
  });

  it("streams a validated function call with the trusted logical action and preserves continuation items", async () => {
    const requestId = "chat-request-123";
    const callId = "call_12345678";
    const functionCall = {
      type: "function_call" as const,
      call_id: callId,
      name: "create_frame" as const,
      arguments: JSON.stringify({
        ref: "home",
        name: "Home",
        parent: { kind: "page" },
        size: { width: 390, height: 844 },
      }),
    };
    const call = {
      callId,
      name: functionCall.name,
      action: {
        tool: "create_frame",
        ref: "home",
        name: "Home",
        parent: { kind: "page" },
        size: { width: 390, height: 844 },
        cornerRadius: 0,
      },
      functionCall,
    };
    const functionCallOutput = {
      type: "function_call_output",
      call_id: callId,
      output: JSON.stringify({ success: true, logicalRef: "home" }),
    };
    const encoder = new TextEncoder();
    const frames = [
      `event: delta\ndata: ${JSON.stringify({ requestId, delta: "Creating a frame…" })}\n\n`,
      `event: tool_calls\ndata: ${JSON.stringify({ requestId, calls: [call], functionCallItems: [functionCall] })}\n\n`,
    ];
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const bytes = encoder.encode(frames.join(""));
        controller.enqueue(bytes.slice(0, 43));
        controller.enqueue(bytes.slice(43));
        controller.close();
      },
    });
    const fetcher = vi.fn<typeof fetch>(
      async () =>
        new Response(stream, {
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "X-FAD-Request-Id": requestId,
            "X-FAD-Model": "account-model",
          },
        }),
    );
    const deltas: string[] = [];
    const input = [{ role: "user" as const, content: "Create a home frame." }];

    await expect(
      streamAuthorizedChat(
        "session-bearer",
        requestId,
        "account-model",
        input,
        "UNPLANNED",
        fetcher,
        undefined,
        (delta) => deltas.push(delta),
      ),
    ).resolves.toEqual({
      kind: "tool_calls",
      calls: [call],
      functionCallItems: [functionCall],
      text: "",
    });
    expect(deltas).toEqual(["Creating a frame…"]);
    const options = fetcher.mock.calls[0]?.[1];
    expect(new Headers(options?.headers).get("authorization")).toBe("Bearer session-bearer");
    expect(JSON.parse(String(options?.body))).toMatchObject({
      requestId,
      model: "account-model",
      input,
      lifecycle: "UNPLANNED",
    });
    expect(JSON.parse(JSON.stringify([...input, functionCall, functionCallOutput])).at(-1)).toEqual(
      functionCallOutput,
    );
  });

  it("returns safe tool validation details for a bounded correction turn", async () => {
    const requestId = "chat-validation-call";
    const issues = [
      {
        toolName: "create_rectangle",
        callId: "call_badargs_123",
        stage: "arguments_schema",
        errorCode: "invalid_format",
        fieldPaths: ["arguments.fill"],
      },
    ];
    const fetcher = vi.fn<typeof fetch>(
      async () =>
        new Response(`event: tool_validation\ndata: ${JSON.stringify({ requestId, issues })}\n\n`, {
          headers: {
            "Content-Type": "text/event-stream",
            "X-FAD-Request-Id": requestId,
            "X-FAD-Model": "account-model",
          },
        }),
    );

    await expect(
      streamAuthorizedChat(
        "session-bearer",
        requestId,
        "account-model",
        [{ role: "user", content: "Create a card" }],
        "UNPLANNED",
        fetcher,
      ),
    ).resolves.toEqual({ kind: "tool_validation", issues });
  });

  it("accepts versioned sanitized Universal provider evidence across the Companion-to-UI SSE boundary", async () => {
    const requestId = "universal-evidence-call";
    const issues = [{
      toolName: "compose_design_program",
      stage: "arguments_schema" as const,
      errorCode: "too_big",
      fieldPaths: ["arguments.program.screens"],
    }];
    const providerEvidence = captureUniversalProviderEvidence("UNIVERSAL_COMPOSING", [{
      type: "function_call",
      call_id: "private-call-id-should-not-be-captured",
      name: "compose_design_program",
      arguments: JSON.stringify({
        screenId: "screen-01",
        program: { screens: [{ id: "screen-01", title: "Private title" }, { id: "screen-02", title: "Private title 2" }] },
      }),
    }], issues)!;
    expect(providerEvidence).toMatchObject({
      contractVersion: UNIVERSAL_MODEL_CONTRACT_VERSION,
      phase: "UNIVERSAL_COMPOSING",
      expectedTool: "compose_design_program",
      actualTools: ["compose_design_program"],
      observedCalls: [{ programScreenCount: 2, screenIds: ["screen-01", "screen-02"] }],
    });
    expect(JSON.stringify(providerEvidence)).not.toContain("Private title");
    expect(JSON.stringify(providerEvidence)).not.toContain("private-call-id");
    const fetcher = vi.fn<typeof fetch>(
      async () => new Response(`event: tool_validation\ndata: ${JSON.stringify({ requestId, issues, providerEvidence })}\n\n`, {
        headers: { "Content-Type": "text/event-stream", "X-FAD-Request-Id": requestId, "X-FAD-Model": "account-model" },
      }),
    );
    await expect(streamAuthorizedChat(
      "session-bearer", requestId, "account-model", [{ role: "user", content: "create 2 random screen" }],
      "UNIVERSAL_COMPOSING", fetcher,
    )).resolves.toEqual({ kind: "tool_validation", issues, providerEvidence });
  });

  it("accepts structural provider evidence for a successful Universal tool call", async () => {
    const requestId = "universal-success-evidence";
    const functionCall = {
      type: "function_call" as const,
      call_id: "classify_call_0001",
      name: "classify_canvas_intent" as const,
      arguments: JSON.stringify({ intent: "create" }),
    };
    const calls = [{
      callId: functionCall.call_id,
      name: functionCall.name,
      action: { tool: "classify_canvas_intent", intent: "create" },
      functionCall,
    }];
    const providerEvidence = captureUniversalProviderEvidence("UNIVERSAL_CLASSIFY", [functionCall], [])!;
    expect(providerEvidence).toMatchObject({
      contractVersion: UNIVERSAL_MODEL_CONTRACT_VERSION,
      phase: "UNIVERSAL_CLASSIFY",
      expectedTool: "classify_canvas_intent",
      actualTools: ["classify_canvas_intent"],
      issues: [],
    });
    const fetcher = vi.fn<typeof fetch>(async () => new Response(`event: tool_calls\ndata: ${JSON.stringify({
      requestId,
      calls,
      functionCallItems: [functionCall],
      providerEvidence,
    })}\n\n`, {
      headers: { "Content-Type": "text/event-stream", "X-FAD-Request-Id": requestId, "X-FAD-Model": "account-model" },
    }));
    await expect(streamAuthorizedChat(
      "session-bearer", requestId, "account-model", [{ role: "user", content: "Create a screen" }],
      "UNIVERSAL_CLASSIFY", fetcher,
    )).resolves.toMatchObject({ kind: "tool_calls", providerEvidence });
  });

  it("rejects a streamed function call whose continuation identity does not match", async () => {
    const requestId = "chat-request-mismatch";
    const functionCall = {
      type: "function_call" as const,
      call_id: "call_12345678",
      name: "get_document_context" as const,
      arguments: "{}",
    };
    const call = {
      callId: functionCall.call_id,
      name: functionCall.name,
      action: { tool: "get_document_context" },
      functionCall,
    };
    const payload = {
      requestId,
      calls: [call],
      functionCallItems: [{ ...functionCall, call_id: "call_87654321" }],
    };
    const fetcher = vi.fn<typeof fetch>(
      async () =>
        new Response(`event: tool_calls\ndata: ${JSON.stringify(payload)}\n\n`, {
          headers: {
            "Content-Type": "text/event-stream",
            "X-FAD-Request-Id": requestId,
            "X-FAD-Model": "account-model",
          },
        }),
    );

    await expect(
      streamAuthorizedChat(
        "session-bearer",
        requestId,
        "account-model",
        [{ role: "user", content: "Inspect" }],
        "UNPLANNED",
        fetcher,
      ),
    ).rejects.toMatchObject({ category: "response_invalid" });
  });

  it("returns completed conversational text and reports actual model progress", async () => {
    const requestId = "chat-request-done";
    const frames = [
      `event: progress\ndata: ${JSON.stringify({ requestId, elapsedMs: 150, eventCount: 2 })}\n\n`,
      `event: delta\ndata: ${JSON.stringify({ requestId, delta: "Hello from the model." })}\n\n`,
      `event: done\ndata: ${JSON.stringify({ requestId, text: "Hello from the model.", timing: { upstreamHeadersMs: 124000, upstreamFirstDeltaMs: 124500, upstreamTotalMs: 124813 } })}\n\n`,
    ];
    const fetcher = vi.fn<typeof fetch>(
      async () =>
        new Response(frames.join(""), {
          headers: {
            "Content-Type": "text/event-stream",
            "X-FAD-Request-Id": requestId,
            "X-FAD-Model": "account-model",
          },
        }),
    );
    const progress: number[] = [];
    const deltas: string[] = [];

    await expect(
      streamAuthorizedChat(
        "session-bearer",
        requestId,
        "account-model",
        [{ role: "user", content: "Say hello" }],
        "UNPLANNED",
        fetcher,
        undefined,
        (delta) => deltas.push(delta),
        (elapsedMs) => progress.push(elapsedMs),
      ),
    ).resolves.toEqual({ kind: "done", text: "Hello from the model.", timing: { companionHeadersMs: expect.any(Number), upstreamHeadersMs: 124000, upstreamFirstDeltaMs: 124500, upstreamTotalMs: 124813 } });
    expect(deltas.join("")).toBe("Hello from the model.");
    expect(progress).toEqual([150]);
  });

  it("preserves safe correlated terminal diagnostics for an incomplete chat response", async () => {
    const requestId = "chat-request-incomplete";
    const diagnostic = {
      model: "account-model",
      stage: "stream",
      outcome: "incomplete",
      httpStatus: 200,
      lastEvent: "response.incomplete",
      eventCount: 3,
      incompleteReason: "max_output_tokens",
      responseStatus: "incomplete",
      outputItemTypes: ["message"],
      outputItemCount: 1,
      functionCallCount: 0,
      chatState: "incomplete",
    } as const;
    const fetcher = vi.fn<typeof fetch>(
      async () =>
        new Response(
          `event: error\ndata: ${JSON.stringify({
            requestId,
            error: "response_incomplete",
            message: "The model hit its output-token limit before finishing.",
            diagnostic,
          })}\n\n`,
          {
            headers: {
              "Content-Type": "text/event-stream",
              "X-FAD-Request-Id": requestId,
              "X-FAD-Model": "account-model",
            },
          },
        ),
    );
    await expect(
      streamAuthorizedChat(
        "session-bearer",
        requestId,
        "account-model",
        [{ role: "user", content: "Create a page." }],
        "UNPLANNED",
        fetcher,
      ),
    ).rejects.toMatchObject({
      category: "response_incomplete",
      diagnostic: {
        incompleteReason: "max_output_tokens",
        responseStatus: "incomplete",
        outputItemTypes: ["message"],
        functionCallCount: 0,
        chatState: "incomplete",
      },
    });
  });

  it("distinguishes local network interruption from a clean SSE EOF", async () => {
    const requestId = "chat-network-fail-01";
    const input = [{ role: "user" as const, content: "Continue the saved stage." }];
    const interrupted = vi.fn<typeof fetch>(async () => {
      throw new TypeError("private socket detail");
    });
    const interruption = await streamAuthorizedChat(
      "session-bearer",
      requestId,
      "account-model",
      input,
      "EXECUTING_STAGE",
      interrupted,
    ).catch((error: unknown) => error);
    expect(interruption).toMatchObject({
      category: "connection_failed",
      diagnostic: {
        requestId,
        requestPhase: "companion_http",
        terminationReason: "local_network_interruption",
        outcome: "transport_error",
      },
    });
    expect(JSON.stringify(interruption)).not.toContain("private socket detail");

    const eof = vi.fn<typeof fetch>(
      async () =>
        new Response("", {
          headers: {
            "Content-Type": "text/event-stream",
            "X-FAD-Request-Id": requestId,
            "X-FAD-Model": "account-model",
          },
        }),
    );
    await expect(
      streamAuthorizedChat(
        "session-bearer",
        requestId,
        "account-model",
        input,
        "EXECUTING_STAGE",
        eof,
      ),
    ).rejects.toMatchObject({
      category: "response_incomplete",
      diagnostic: {
        requestId,
        requestPhase: "companion_sse",
        terminationReason: "stream_eof",
        outcome: "stream_ended_without_terminal",
      },
    });
  });

  it("propagates user cancellation through the SSE reader without retrying", async () => {
    const requestId = "chat-user-stop-01";
    const controller = new AbortController();
    const fetcher = vi.fn<typeof fetch>(
      async () =>
        new Response(new ReadableStream<Uint8Array>({}), {
          headers: {
            "Content-Type": "text/event-stream",
            "X-FAD-Request-Id": requestId,
            "X-FAD-Model": "account-model",
          },
        }),
    );
    const pending = streamAuthorizedChat(
      "session-bearer",
      requestId,
      "account-model",
      [{ role: "user", content: "Continue the saved stage." }],
      "EXECUTING_STAGE",
      fetcher,
      controller.signal,
    );
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    await new Promise((resolve) => setTimeout(resolve, 0));
    controller.abort("user_stop");

    await expect(pending).rejects.toMatchObject({
      category: "request_cancelled",
      diagnostic: {
        requestId,
        requestPhase: "companion_sse",
        terminationReason: "user_cancelled",
        cancellationOrigin: "user_stop",
        outcome: "cancelled",
      },
    });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("rejects oversized local companion responses before parsing them", async () => {
    const fetcher = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ models: [], unused: "x".repeat(1_100_100) }), {
          headers: { "Content-Type": "application/json" },
        }),
    );
    await expect(discoverAuthorizedModels("x".repeat(40), fetcher)).rejects.toMatchObject({
      category: "response_too_large",
    });
  });
});
