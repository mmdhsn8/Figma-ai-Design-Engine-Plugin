import { describe, expect, it, vi } from "vitest";
import { compileDesignProgram } from "../src/shared/design-program-adapter";
import { parseDesignProgram } from "../src/shared/design-program";
import { programTextAutoResize } from "../src/shared/program-text-layout";
import {
  PR1_NATIVE_SMOKE_VERSION,
  pr1NativeSmokeExpectedStructure,
  pr1NativeSmokeFixtureDigest,
  pr1NativeSmokeProgram,
  pr1NativeSmokeProgramMatchesFixture,
  pr1NativeSmokeRequiresFontReadiness,
  type Pr1NativeSmokeFixtureId,
} from "../src/shared/pr1-native-smoke-fixtures";
import { createPr1NativeSmokeTask } from "../src/ui/pr1-native-smoke";
import { runUniversalDesignTask } from "../src/ui/universal-design-task";
import { createMockApi } from "./figma-mock";
import { createFigmaToolExecutor } from "../src/plugin/figma-tool-executor";
import { renderDesignProgramLocal } from "../src/plugin/design-program-spike";
import { UIToPluginSchema, type PluginToUIMessage } from "../src/shared/messages";
import { FW7_BUILD_ID } from "../src/shared/fw7-feature";
import { checkpointJson, checkpointRevision } from "../src/shared/chat-checkpoint-wire";
import { ChatTaskSchema } from "../src/shared/chat-task";
import { auditDesignProgramContrast } from "../src/shared/design-program-quality";

function textNodes(fixture: Pr1NativeSmokeFixtureId) {
  const program = pr1NativeSmokeProgram(fixture, `project-test-${fixture}`);
  const found: Array<{ id: string; text: string; widthMode: string; heightMode: string; autoResize: string | undefined }> = [];
  const visit = (node: (typeof program.screens)[number]["root"]) => {
    if (node.type === "text")
      found.push({ id: node.id, text: node.text, widthMode: node.width.mode, heightMode: node.height.mode,
        autoResize: programTextAutoResize(node.width.mode, node.height.mode) });
    if (node.type === "container") node.children.forEach(visit);
  };
  visit(program.screens[0]!.root);
  return found;
}

describe("PR-1 deterministic native smoke fixtures", () => {
  it("keeps fixture digests stable when task-specific program identities change", () => {
    for (const fixture of ["minimal", "persian-dashboard"] as const) {
      const digest = pr1NativeSmokeFixtureDigest(fixture);
      const first = pr1NativeSmokeProgram(fixture, "project-smoke-task-alpha");
      const second = pr1NativeSmokeProgram(fixture, "project-smoke-task-beta");
      expect(digest).toBe(fixture === "minimal" ? "pr1v1-fbb1b75b1c4d2464" : "pr1v1-c755016b4bd52176");
      expect(pr1NativeSmokeFixtureDigest(fixture)).toBe(digest);
      expect(first.id).not.toBe(second.id);
      expect(first.screens).toHaveLength(1);
      expect(pr1NativeSmokeProgramMatchesFixture(fixture, first)).toBe(true);
      expect(pr1NativeSmokeRequiresFontReadiness(fixture)).toBe(true);
    }
    expect(PR1_NATIVE_SMOKE_VERSION).toBe("pr1-native-smoke-v1");
  });

  it("provides a minimal editable root and a Persian RTL scroll dashboard with layout/text modes", () => {
    const minimal = pr1NativeSmokeExpectedStructure("minimal");
    const dashboard = pr1NativeSmokeExpectedStructure("persian-dashboard");
    expect(minimal).toMatchObject({ topLevelScreens: 1, viewport: { width: 390, height: 844 }, scroll: "none", editableTextCount: 1 });
    expect(minimal.nodeTypes).toMatchObject({ container: 1, text: 1, rectangle: 1 });
    expect(Object.values(minimal.nodeTypes).reduce((sum, count) => sum + count, 0)).toBe(3);
    expect(dashboard).toMatchObject({ topLevelScreens: 1, viewport: { width: 390, height: 844 }, scroll: "vertical" });
    expect(dashboard.nodeTypes.container).toBeGreaterThan(8);
    expect(dashboard.nodeTypes.text).toBeGreaterThan(10);
    expect(dashboard.nodeTypes.rectangle).toBeGreaterThan(5);
    expect(dashboard.nodeTypes.ellipse).toBeGreaterThan(1);
    expect(Object.values(dashboard.nodeTypes).reduce((sum, count) => sum + count, 0)).toBe(66);

    const nodes = textNodes("persian-dashboard");
    const multiline = nodes.find(({ id }) => id === "notice-copy");
    const shortNavigation = nodes.find(({ id }) => id === "nav-home-label");
    expect(multiline).toMatchObject({ widthMode: "fill", heightMode: "hug", autoResize: "height" });
    expect(shortNavigation).toMatchObject({ text: "خانه", widthMode: "hug", heightMode: "hug", autoResize: "width-and-height" });
    expect(nodes.some(({ widthMode }) => widthMode === "fixed")).toBe(true);
    expect(nodes.some(({ widthMode }) => widthMode === "fill")).toBe(true);
    expect(nodes.some(({ widthMode }) => widthMode === "hug")).toBe(true);
  });

  it("passes the actual DesignProgram parser/compiler contracts and seeds the existing Universal task owner", () => {
    for (const fixture of ["minimal", "persian-dashboard"] as const) {
      const program = pr1NativeSmokeProgram(fixture, `project-pr1-${fixture}`);
      const parsed = parseDesignProgram(program);
      expect(parsed.success, parsed.success ? "" : JSON.stringify(parsed.findings)).toBe(true);
      expect(auditDesignProgramContrast(program), fixture).toEqual([]);
      const compiled = compileDesignProgram(program);
      expect(compiled.success, compiled.success ? "" : JSON.stringify(compiled.findings)).toBe(true);
      if (compiled.success) {
        expect(compiled.batch.screens).toHaveLength(1);
        expect(compiled.batch.screens[0]?.width).toBe(390);
        expect(compiled.batch.screens[0]?.height).toBe(844);
      }
    }

    const task = createPr1NativeSmokeTask({
      taskId: "pr1-smoke-test-task-001",
      chatId: "chat-pr1-smoke-test-001",
      documentId: "test-file-page-01",
      pageId: "page:01",
      fixture: "minimal",
    });
    expect(task.pr1NativeSmoke).toMatchObject({
      version: "pr1-native-smoke-v1",
      fixture: "minimal",
      providerRequests: 0,
      status: "authorized",
      pageId: "page:01",
      disposableFileConfirmed: true,
    });
    expect(task.executionRoute).toBe("universal-design-v1");
    expect(task.universalScreens?.[0]).toMatchObject({ screenId: "screen-01", status: "program_saved", renderAttempts: 0 });
  });

  it("runs each deterministic fixture through the existing task owner, Figma renderer, native inspection and checkpoint confirmation", async () => {
    for (const fixture of ["minimal", "persian-dashboard"] as const) {
      const taskId = `pr1-native-${fixture}-01`;
      const mock = createMockApi({ simulateFill: true });
      const sentinel = mock.api.createFrame() as unknown as { id: string; name: string; width: number; height: number; resize(width: number, height: number): void; getPluginData(key: string): string; setPluginData(key: string, value: string): void };
      sentinel.name = "Unrelated sentinel";
      sentinel.resize(123, 45);
      sentinel.setPluginData("fad.tool.task-id.v1", "unrelated-task-01");
      const sentinelBefore = { id: sentinel.id, name: sentinel.name, width: sentinel.width, height: sentinel.height,
        owner: sentinel.getPluginData("fad.tool.task-id.v1"), parent: (sentinel as unknown as { parent: { id: string } }).parent.id };
      const documentId = `${mock.api.fileKey}-${mock.page.id.replaceAll(":", "_")}`;
      const task = createPr1NativeSmokeTask({ taskId, chatId: `chat-${taskId}`, documentId,
        pageId: mock.page.id, fixture });
      const pluginMessages: PluginToUIMessage[] = [];
      const executor = createFigmaToolExecutor(mock.api, (message) => pluginMessages.push(message));
      const checkpointWrites: Array<{ revision: { hash: string; bytes: number }; status: string }> = [];
      let renderedNativeNodeCount = 0;
      const provider = vi.fn(async () => { throw new Error("The provider route must not run in the PR-1 fixture."); });

      try { await runUniversalDesignTask(task, {
        model: provider,
        save: async (snapshot) => {
          const parsed = ChatTaskSchema.parse(snapshot);
          const serialized = checkpointJson(parsed);
          const revision = checkpointRevision(serialized);
          checkpointWrites.push({ revision, status: parsed.status });
          return { revision };
        },
        progress: () => undefined,
        assertAuthorized: async () => undefined,
        renderProgram: async (program, requestId, expectedRootNodeId, _contextTicket, taskGeneration) => {
          const result = await renderDesignProgramLocal(mock.api, program, {
            taskId, documentId, pageId: mock.page.id, executor, requestId, expectedRootNodeId,
            lookupNode: (nodeId) => mock.api.getNodeByIdAsync(nodeId),
          });
          if (!result.success) throw new Error(`Existing native renderer rejected ${fixture}: ${result.code}`);
          renderedNativeNodeCount = result.registeredRefs;
          const root = result.roots[0]!;
          return {
            type: "design-program-render-result", requestId, taskId, taskGeneration, success: true,
            screenId: root.screenId, nativeRootNodeId: root.nodeId, rootRef: root.ref,
            nativeParentNodeId: mock.page.id, nativeBatchId: result.batchId,
            adoptionOperationIds: result.operationIds, programFingerprint: result.fingerprint,
            nativeNodeCount: result.registeredRefs, geometryVersion: result.geometryVersion,
            geometryRepairs: result.geometryRepairs, geometryDurationMs: result.timingsMs.geometry,
            uiBuildId: FW7_BUILD_ID, pluginBuildId: FW7_BUILD_ID,
          };
        },
        inspectProgram: async (request) => {
          const parsed = UIToPluginSchema.parse(request);
          if (parsed.type !== "task-native-inspect") throw new Error("The Universal owner issued a non-inspection request.");
          await executor(parsed);
          const response = [...pluginMessages].reverse().find((message) => message.type === "task-native-inspection-result" &&
            message.requestId === parsed.requestId);
          if (!response || response.type !== "task-native-inspection-result")
            throw new Error("The production plugin executor did not return native readback evidence.");
          return response;
        },
        signal: new AbortController().signal,
        isCurrent: () => true,
        timingEvidence: "mock",
        maxConcurrentModelCalls: 1,
      }); } catch (error) {
        const parsed = ChatTaskSchema.safeParse(task);
        throw new Error(JSON.stringify({ error: error instanceof Error ? error.message : String(error),
          issues: parsed.success ? [] : parsed.error.issues.map(({ code, path, message }) => ({ code, path, message })),
          screen: task.universalScreens?.map(({ status, errorCode, findings }) => ({ status, errorCode, findings })) }), { cause: error });
      }

      const root = mock.page.children.find((node) => node.getPluginData("fad.tool.task-id.v1") === taskId);
      expect(root).toBeDefined();
      expect(root?.parent?.id).toBe(mock.page.id);
      expect(mock.page.children.filter((node) => node.getPluginData("fad.multi-screen.screen-id") === "screen-01")).toHaveLength(1);
      const expected = pr1NativeSmokeExpectedStructure(fixture);
      const fixtureNodeCount = Object.values(expected.nodeTypes).reduce((sum, count) => sum + count, 0);
      const ownedNodes = mock.nodes.filter((node) => node.getPluginData("fad.tool.task-id.v1") === taskId);
      expect(ownedNodes).toHaveLength(renderedNativeNodeCount);
      expect(renderedNativeNodeCount).toBe(fixtureNodeCount + 2); // renderer's viewport and content wrappers
      expect(ownedNodes.filter(({ type }) => type === "TEXT")).toHaveLength(expected.editableTextCount);
      expect(root).toMatchObject({ width: 390, height: 844 });
      expect(pluginMessages.some((message) => message.type === "task-native-inspection-result" && message.success)).toBe(true);
      expect(task.universalScreens?.[0]).toMatchObject({ status: "verified", nativeRootNodeId: root?.id,
        nativeParentNodeId: mock.page.id, nativeAttachmentStatus: "verified" });
      expect(pluginMessages.some((message) => message.type === "task-native-inspection-result" &&
        message.success && message.nativePageId === mock.page.id)).toBe(true);
      expect(task.universalScreens?.[0]?.nativeReadbackRevision).toMatch(/^v1-[a-f0-9]{1,8}$/u);
      expect(task.status).toBe("completed");
      expect(task.lifecycle).toBe("TASK_COMPLETED");
      expect(task.universalMetrics).toMatchObject({ planRequests: 0, programRequests: 0, repairRequests: 0,
        providerRounds: 0, timingEvidence: "mock" });
      expect(provider).not.toHaveBeenCalled();
      expect({ id: sentinel.id, name: sentinel.name, width: sentinel.width, height: sentinel.height,
        owner: sentinel.getPluginData("fad.tool.task-id.v1"), parent: (sentinel as unknown as { parent: { id: string } }).parent.id })
        .toEqual(sentinelBefore);
      if (fixture === "persian-dashboard") {
        expect(root).toMatchObject({ overflowDirection: "VERTICAL" });
        expect(ownedNodes.find(({ name }) => name === "Notice body with wrapping"))
          .toMatchObject({ type: "TEXT", textAutoResize: "HEIGHT" });
        expect(ownedNodes.find(({ name }) => name === "Short home navigation label"))
          .toMatchObject({ type: "TEXT", textAutoResize: "WIDTH_AND_HEIGHT", characters: "خانه" });
      }
      expect(checkpointWrites.length).toBeGreaterThanOrEqual(3);
      expect(new Set(checkpointWrites.map(({ revision }) => `${revision.hash}/${revision.bytes}`)).size).toBeGreaterThan(1);
      expect(checkpointWrites.at(-1)?.status).toBe("completed");
      task.pr1NativeSmoke!.status = "completed";
      const finalSnapshot = ChatTaskSchema.parse(task);
      checkpointWrites.push({ revision: checkpointRevision(checkpointJson(finalSnapshot)), status: finalSnapshot.status });
      expect(checkpointWrites.at(-1)?.revision).toEqual(checkpointRevision(checkpointJson(finalSnapshot)));
    }
  }, 30_000);
});
