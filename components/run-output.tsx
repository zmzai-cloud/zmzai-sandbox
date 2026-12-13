"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Eye, FileText, Folder, Maximize2, Minimize2, SquareTerminal, X } from "lucide-react";
import type { SandboxRun, RunStatus } from "@/lib/sandbox-types";
import { isActive, useWorkspace } from "./sandbox-shell";
import { CopyButton } from "./workspace-ui";

function formatBytes(bytes: number) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatDuration(from: string, to: string) {
  const ms = Math.max(0, new Date(to).getTime() - new Date(from).getTime());
  if (ms < 1_000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`;
}

const statusLabels: Record<RunStatus, string> = {
  queued: "排队中",
  planning: "规划中",
  running: "执行中",
  cancellation_requested: "正在取消",
  cleanup_pending: "等待清理",
  succeeded: "已完成",
  failed: "失败",
  cancelled: "已取消",
};

const statusClass: Record<RunStatus, string> = {
  queued: "status-queued",
  planning: "status-running",
  running: "status-running",
  cancellation_requested: "status-waiting",
  cleanup_pending: "status-waiting",
  succeeded: "status-succeeded",
  failed: "status-failed",
  cancelled: "status-cancelled",
};

function formatTime(value: string) {
  return new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

export function formatDate(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function RunStatusBadge({ run }: { run?: SandboxRun }) {
  return (
    <span className={"run-status " + (run ? statusClass[run.status] : "")}>
      <i />
      {run ? statusLabels[run.status] : "待运行"}
    </span>
  );
}

function Files({ run }: { run?: SandboxRun }) {
  const [preview, setPreview] = useState<{ path: string; text: string }>();
  const popup = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  async function open(url: string, path: string) {
    const controller = new AbortController();
    request.current = controller;
    setPreview({ path, text: "正在读取文件…" });
    popup.current?.showModal();
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error();
      const text = await response.text();
      setPreview({ path, text: text.length > 64000 ? text.slice(0, 64000) + "\n… 请下载查看完整内容。" : text });
    } catch {
      if (!controller.signal.aborted) setPreview({ path, text: "无法读取文件，临时文件可能已清理。" });
    }
  }
  const files = run?.deliverables?.length
    ? run.deliverables
    : run?.artifacts.map((path) => ({ path, bytes: 0, contentType: "", tooLarge: false }));
  if (!files?.length || !run)
    return (
      <p className="quiet">{run && !isActive(run) ? "本次运行没有生成文件。" : "运行生成的文件将显示在这里。"}</p>
    );
  return (
    <>
      {run.archived && <p className="quiet">已归档，仅保留文件信息。</p>}
      {files.map((file) => {
        const url = "/api/runs/" + run.id + "/artifacts/" + file.path.split("/").map(encodeURIComponent).join("/");
        return (
          <div className="file-row" key={file.path}>
            <FileText size={17} />
            <code>{file.path}</code>
            <small>{formatBytes(file.bytes)}</small>
            {!run.archived &&
              (file.tooLarge ? (
                <span>文件过大</span>
              ) : (
                <>
                  {/^text\/|json|javascript|xml|csv|markdown|svg/.test(file.contentType) && (
                    <button type="button" onClick={() => void open(url, file.path)}>
                      <Eye size={15} />
                      预览
                    </button>
                  )}
                  <a href={url + "?download=1"}>
                    <Download size={15} />
                    下载
                  </a>
                </>
              ))}
          </div>
        );
      })}
      <dialog
        ref={popup}
        className="preview"
        aria-label="文件预览"
        onClose={() => {
          request.current?.abort();
          setPreview(undefined);
        }}
      >
        <div className="spread">
          <strong>{preview?.path}</strong>
          <button type="button" className="tool" aria-label="关闭预览" onClick={() => popup.current?.close()}>
            <X size={18} />
          </button>
        </div>
        <pre>{preview?.text}</pre>
      </dialog>
    </>
  );
}

function Logs({ run, loading }: { run?: SandboxRun; loading: boolean }) {
  const scroll = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  useEffect(() => {
    if (scroll.current && follow.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [run?.events.length]);
  return (
    <div
      className="logs"
      role="log"
      aria-label="运行日志"
      ref={scroll}
      onScroll={(e) => {
        const el = e.currentTarget;
        follow.current = el.scrollTop + el.clientHeight >= el.scrollHeight - 20;
      }}
    >
      {run?.events.length ? (
        run.events.map((item) => (
          <div key={item.id} className="line">
            <time>{formatTime(item.at)}</time>
            <span data-kind={item.kind}>{item.kind}</span>
            <div>{item.message}</div>
          </div>
        ))
      ) : (
        <div className="prompt">
          <b aria-hidden="true">❯</b>
          {loading ? "正在读取记录…" : run ? (isActive(run) ? "正在等待输出…" : "没有日志。") : "等待任务运行…"}
          <i aria-hidden="true" />
        </div>
      )}
    </div>
  );
}

export function RunOutput({ run, loading }: { run?: SandboxRun; loading: boolean }) {
  const { setRuns } = useWorkspace();
  const [files, setFiles] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!expanded) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) setExpanded(false);
    };
    const siblings = Array.from(
      document.querySelectorAll<HTMLElement>(".topbar,.page-title,.composer,.history,.footnote"),
    );
    siblings.forEach((el) => (el.inert = true));
    window.addEventListener("keydown", escape);
    return () => {
      document.body.style.overflow = previous;
      siblings.forEach((el) => (el.inert = false));
      window.removeEventListener("keydown", escape);
    };
  }, [expanded]);

  async function cancel() {
    if (!run) return;
    setCancelling(true);
    setError("");
    try {
      const response = await fetch("/api/runs/" + run.id + "/cancel", { method: "POST" });
      if (!response.ok) throw new Error();
      const data = await response.json();
      setRuns((current) => current.map((item) => (item.id === run.id && isActive(item) ? data.run : item)));
    } catch {
      setError("取消请求失败，请重试");
    } finally {
      setCancelling(false);
    }
  }
  const expandLabel = expanded ? "退出全屏" : "全屏查看";
  return (
    <section className={"terminal" + (expanded ? " expanded" : "")} aria-label="运行结果">
      <div className="terminal-bar spread">
        <div className="tabs">
          <button type="button" aria-pressed={!files} onClick={() => setFiles(false)}>
            <SquareTerminal size={17} />
            运行日志
          </button>
          <button type="button" aria-pressed={files} onClick={() => setFiles(true)}>
            <Folder size={17} />
            产物<span>{run?.deliverables?.length || run?.artifacts.length || 0}</span>
          </button>
        </div>
        <div className="tools">
          {!loading && <RunStatusBadge run={run} />}
          {!files && !!run?.events.length && <CopyButton text={run.events.map((e) => e.message).join("\n")} />}
          <button
            type="button"
            className="tool"
            aria-label={expandLabel}
            title={expandLabel}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        </div>
      </div>
      {run && (
        <div className="run-info">
          <details>
            <summary>{run.task}</summary>
            <p>{run.task}</p>
          </details>
          <div className="run-meta">
            <span>{run.model === "direct" ? "直接执行 " + (run.command?.program ?? "") : run.model}</span>
            <span>{run.provider === "demo" ? "演示环境" : "OpenSandbox"}</span>
            {run.exitCode != null && <span>退出码 {run.exitCode}</span>}
            {run.startedAt && run.finishedAt && <span>耗时 {formatDuration(run.startedAt, run.finishedAt)}</span>}
            {run.archived && <span>已归档 · 只读</span>}
            {isActive(run) && ["queued", "planning", "running"].includes(run.status) && (
              <button type="button" disabled={cancelling} onClick={cancel}>
                取消运行
              </button>
            )}
            {error && <span role="alert">{error}</span>}
          </div>
          <small>{run.id}</small>
        </div>
      )}
      {files ? (
        <div className="files">
          <Files run={run} />
        </div>
      ) : (
        <Logs run={run} loading={loading} />
      )}
    </section>
  );
}
