import mongoose from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createExecRun } from "@/lib/exec-api";
import {
  cancelPersistedAgentRun, claimAgentSubmission, claimSubmission, existingAgentSubmission,
  existingSubmission, persistedRun, persistedRuns, persistRun, requestPersistedCancellation,
} from "@/lib/persistent-runs";
import { cancelRun, updateRun } from "@/lib/sandbox-store";
import type { SandboxRun } from "@/lib/sandbox-types";
import { useTemporaryMongo } from "./temporary-mongo";

useTemporaryMongo();
afterEach(() => { vi.unstubAllEnvs(); });

const runs = mongoose.model("ZmzaiSandboxRun");

function sampleRun(fields: Partial<SandboxRun> = {}): SandboxRun {
  return {
    id: crypto.randomUUID(), userId: crypto.randomUUID(), task: "echo 1", model: "test",
    status: "running", createdAt: new Date().toISOString(), provider: "demo",
    events: [], artifacts: [], ...fields,
  };
}

function expectExpiry(expiresAt: Date, start: number, hours: number) {
  const baseTime = expiresAt.getTime() - hours * 3_600_000;
  expect(baseTime).toBeGreaterThanOrEqual(start);
  expect(baseTime).toBeLessThanOrEqual(Date.now());
}

async function expectRunExpiry(runId: string, start: number, hours: number) {
  const stored = await runs.collection.findOne({ runId });
  expect(stored?.expiresAt).toBeInstanceOf(Date);
  expectExpiry(stored!.expiresAt, start, hours);
}

describe("Mongo run retention", () => {
  it("installs the TTL index on the absolute expiration time", async () => {
    await runs.init();
    expect(await runs.collection.indexes()).toContainEqual(
      expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 }),
    );
  });

  it.each([
    [undefined, 24], ["1.5", 1.5], ["-1", 24], ["invalid", 24],
  ] as const)("round-trips a consumer run with SANDBOX_RUN_TTL_HOURS=%s (%s hours)", async (value, hours) => {
    vi.stubEnv("SANDBOX_RUN_TTL_HOURS", value);
    const run = sampleRun();
    const start = Date.now();
    await persistRun(run);
    expect(await persistedRun(run.id)).toEqual(run);
    expect(await persistedRuns(run.userId)).toEqual([run]);
    await expectRunExpiry(run.id, start, hours);
  });

  it("disables consumer writes at zero but keeps developer idempotency for 24 hours", async () => {
    vi.stubEnv("SANDBOX_RUN_TTL_HOURS", "0");
    const run = sampleRun({ ownerSandboxKeyId: "key_1" });
    await persistRun(run);
    expect(await persistedRun(run.id)).toBeUndefined();
    const start = Date.now();
    await claimSubmission("key_1", "request_1", "hash", run.id);
    const submission = await existingSubmission("key_1", "request_1");
    expect(submission?.runId).toBe(run.id);
    expectExpiry(submission!.expiresAt, start, 24);
  });

  it("keeps internal Agent runs and requests for 7 days even at zero", async () => {
    vi.stubEnv("SANDBOX_RUN_TTL_HOURS", "0");
    const run = sampleRun({ taskRunId: "task_1", requestId: "request_1" });
    const start = Date.now();
    await persistRun(run);
    await claimAgentSubmission("task_1", "request_1", "hash", run.id);
    expect(await persistedRun(run.id)).toEqual(run);
    const submission = await existingAgentSubmission("task_1", "request_1");
    expect(submission?.runId).toBe(run.id);
    await expectRunExpiry(run.id, start, 7 * 24);
    expectExpiry(submission!.expiresAt, start, 7 * 24);
  });
});

describe("Mongo cancellation", () => {
  it("writes direct execution and cancellation through the in-memory store", async () => {
    vi.stubEnv("SANDBOX_RUN_TTL_HOURS", "2");
    const run = createExecRun(
      { userId: "user_1", keyId: "key_1", name: "tester" },
      { language: "javascript", code: "1", timeoutMs: 1000, inputFiles: [] },
      crypto.randomUUID(),
    );
    const read = () => persistedRun(run.id, "key_1");
    await expect.poll(read).toMatchObject({ status: "queued", model: "direct" });
    cancelRun(run.id);
    await expect.poll(read).toMatchObject({ status: "cancellation_requested" });

    const start = Date.now();
    updateRun(run.id, "cancelled", "cancelled");
    expect(updateRun(run.id, "succeeded", "late result", 0)?.status).toBe("cancelled");
    await expect.poll(read).toMatchObject({ status: "cancelled", finishedAt: expect.any(String) });
    await expectRunExpiry(run.id, start, 2);
  });

  it("scopes an archived developer cancellation to its key", async () => {
    vi.stubEnv("SANDBOX_RUN_TTL_HOURS", "24");
    const run = sampleRun({ ownerSandboxKeyId: "key_1" });
    await persistRun(run);
    expect(await persistedRun(run.id, "other")).toBeUndefined();
    expect(await requestPersistedCancellation(run.id, "other")).toBeUndefined();
    expect(await cancelPersistedAgentRun(run.id)).toBeUndefined();
    const pending = await requestPersistedCancellation(run.id, "key_1");
    expect(pending?.status).toBe("cancellation_requested");
    expect(await persistedRun(run.id, "key_1")).toEqual(pending);
    expect(await requestPersistedCancellation(run.id, "key_1")).toEqual(pending);
  });

  it("finalizes an Agent run without in-memory state exactly once", async () => {
    const run = sampleRun({ taskRunId: "task_2", requestId: "request_2" });
    await persistRun(run);
    const cancelled = await cancelPersistedAgentRun(run.id);
    expect(cancelled).toMatchObject({
      status: "cancelled", finishedAt: expect.any(String), events: [{ kind: "status", sequence: 1 }],
    });
    expect(await cancelPersistedAgentRun(run.id)).toEqual(cancelled);
    expect(await persistedRun(run.id)).toEqual(cancelled);
  });
});
