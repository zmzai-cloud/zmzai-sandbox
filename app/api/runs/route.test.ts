import { describe, expect, it, vi } from "vitest";

import { planTask } from "@/lib/agent-planner";
import { runAgentSandboxCommand } from "@/lib/opensandbox-provider";
import { getRun } from "@/lib/sandbox-store";
import { POST as cancel } from "./[runId]/cancel/route";
import { POST as submit } from "./route";

vi.mock("@/lib/relay-client", () => ({
  getSessionUser: async () => ({ id: "user_1", name: "tester" }),
  getRelayModels: async () => [{ model: "test" }],
}));
vi.mock("@/lib/agent-planner", () => ({
  planTask: vi.fn(),
  commandForAgent: () => "echo 1",
  imageForAgent: () => "test",
}));
vi.mock("@/lib/opensandbox-provider", () => ({ runAgentSandboxCommand: vi.fn() }));
vi.mock("@/lib/persistent-runs", () => ({ persistRun: vi.fn(async () => {}) }));

describe("console cancellation", () => {
  it.each(["planning", "provider success", "provider error"])("preserves cancellation across %s", async (stage) => {
    const pending = Promise.withResolvers<void>();
    vi.mocked(planTask).mockImplementationOnce(async () => {
      if (stage === "planning") await pending.promise;
      return { language: "shell", code: "echo 1", timeoutMs: 1000 };
    });
    vi.mocked(runAgentSandboxCommand).mockReset().mockImplementation(async () => {
      await pending.promise;
      if (stage === "provider error") throw new Error("provider failed");
      return { stdout: [], stderr: [], exitCode: 0, artifacts: [] };
    });

    const response = await submit(new Request("http://localhost/api/runs", {
      method: "POST", body: JSON.stringify({ model: "test", task: "echo 1" }),
    }));
    const { run } = await response.json();
    async function requestCancel() {
      const request = new Request(`http://localhost/api/runs/${run.id}/cancel`, { method: "POST" });
      const response = await cancel(request, { params: Promise.resolve({ runId: run.id }) });
      return (await response.json()).run;
    }
    expect((await requestCancel()).status).toBe("cancellation_requested");
    pending.resolve();

    await vi.waitFor(() => expect(getRun(run.id)?.status).toBe("cancelled"));
    expect(runAgentSandboxCommand).toHaveBeenCalledTimes(stage === "planning" ? 0 : 1);
    const terminal = structuredClone(getRun(run.id)!);
    expect(terminal.finishedAt).toBeDefined();
    expect(terminal.exitCode).toBeUndefined();
    expect(await requestCancel()).toEqual(terminal);
  });
});
