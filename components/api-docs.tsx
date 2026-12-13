"use client";

import Link from "next/link";
import { ArrowUpRight, KeyRound } from "lucide-react";
import { apiBase } from "./sandbox-shell";
import { CopyButton, Title } from "./workspace-ui";

const endpoints = [
  {
    path: "/api/v1/runs",
    title: "提交自然语言任务",
    description: "将 model 换成 Relay 中可用的模型 ID。模型根据 task 生成代码，沙箱负责执行。",
    body: { task: "计算 1+1 并输出结果", model: "你的模型 ID" },
  },
  {
    path: "/api/v1/exec",
    title: "直接执行代码",
    description: "已有代码时可跳过模型规划。通过 inputFiles 附上输入文件，通过 timeoutMs 设置超时时间。",
    body: { language: "javascript", code: "console.log(6 * 7)", timeoutMs: 10000 },
  },
];

function example(path: string, body?: object) {
  const headers = ["curl " + apiBase + path, '-H "Authorization: Bearer $SANDBOX_KEY"'];
  if (body)
    headers.push(
      '-H "Idempotency-Key: $(uuidgen)"',
      '-H "Content-Type: application/json"',
      "-d '" + JSON.stringify(body) + "'",
    );
  return headers.join(" \\\n  ");
}

export function ApiDocs() {
  return (
    <>
      <Title title="API 文档" description="通过 HTTP 接入沙箱，提交任务或直接执行代码。" />
      <div className="docs">
        <div className="panel guide">
          <h2>准备密钥</h2>
          <p>
            创建 Sandbox 专用密钥，将它保存到环境变量 <code>SANDBOX_KEY</code>。每次新建运行都需传入唯一的{" "}
            <code>Idempotency-Key</code>（16 至 128
            个字符）。网络重试时，请复用原值和相同的请求内容，避免重复运行。
          </p>
          <Link href="/keys" className="primary">
            <KeyRound size={16} />
            管理密钥
          </Link>
        </div>
        {endpoints.map((endpoint) => {
          const command = example(endpoint.path, endpoint.body);
          return (
            <section className="panel guide" key={endpoint.path}>
              <h2>{endpoint.title}</h2>
              <p>{endpoint.description}</p>
              <div className="snippet">
                <div className="spread">
                  <code>
                    <b>POST</b> {endpoint.path}
                  </code>
                  <CopyButton text={command} />
                </div>
                <pre>
                  <code>{command}</code>
                </pre>
              </div>
            </section>
          );
        })}
        <section className="panel guide">
          <h2>读取输出与文件</h2>
          <p>
            使用相同的密钥，把 <code>:runId</code> 替换为返回的运行 ID。通过 SSE
            读取标准输出、错误、状态和产物事件。多轮规划会额外返回 <code>sandbox.step</code> 事件。
          </p>
          <div className="snippet">
            <div className="spread">
              <code>
                <b>GET</b> /api/v1/runs/:runId/events
              </code>
              <CopyButton text={example("/api/v1/runs/:runId/events")} />
            </div>
            <pre>{example("/api/v1/runs/:runId/events")}</pre>
          </div>
          <p>
            下载文件时，将 <code>:path</code> 替换为产物路径。
          </p>
          <code className="endpoint">GET /api/v1/runs/:runId/artifacts/:path</code>
        </section>
        <section className="panel guide">
          <h2>权限与计费</h2>
          <p>
            临时环境默认禁止外网访问，并限制资源使用。以 <code>zsk_</code> 开头的密钥仅适用于
            Sandbox，不能直接调用模型接口。模型用量和额度由{" "}
            <a href="https://relay.zmzai.cloud">
              Relay
              <ArrowUpRight size={14} />
            </a>{" "}
            管理。
          </p>
        </section>
      </div>
    </>
  );
}
