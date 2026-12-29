import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

import mongoose from "mongoose";
import { afterAll, beforeAll } from "vitest";

import { connectMongo } from "@/lib/mongo";

export function useTemporaryMongo() {
  let cleanup: (() => Promise<void>) | undefined;

  beforeAll(async () => {
    const directory = await mkdtemp(join(tmpdir(), "sandbox-mongo-"));
    const server = spawn("mongod", [
      "--dbpath", directory, "--bind_ip", "127.0.0.1", "--port", "0",
      "--nounixsocket", "--wiredTigerCacheSizeGB", "0.25",
    ], { env: { PATH: process.env.PATH, NODE_ENV: "test" }, stdio: ["ignore", "pipe", "inherit"] });
    const closed = new Promise<void>((resolve) => server.once("close", () => resolve()));
    cleanup = async () => {
      server.kill();
      await closed;
      await rm(directory, { recursive: true, force: true });
    };

    // Only use the socket announced by this child, never a configured server.
    const port = await new Promise<number>((resolve, reject) => {
      server.once("error", (error) => reject(new Error(`无法启动临时 mongod，请检查 PATH。 ${error.message}`)));
      server.once("exit", (code) => reject(new Error(`临时 mongod 在就绪前退出，退出码 ${code}`)));
      createInterface({ input: server.stdout }).on("line", (line) => {
        if (!line.includes('"Waiting for connections"')) return;
        const port = JSON.parse(line).attr?.port;
        if (Number.isInteger(port) && port > 0) resolve(port);
        else reject(new Error("临时 mongod 未返回有效端口"));
      });
    });
    process.env.MONGODB_URI = `mongodb://127.0.0.1:${port}/sandbox_test?directConnection=true`;
    await connectMongo();
  }, 20_000);

  afterAll(async () => {
    delete process.env.MONGODB_URI;
    try {
      await mongoose.disconnect();
    } finally {
      await cleanup?.();
    }
  });
}
