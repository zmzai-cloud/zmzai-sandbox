"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ChartColumn,
  ChevronDown,
  CodeXml,
  FileJson2,
  Layers,
  ListChecks,
  Play,
  RotateCw,
  ShieldCheck,
  SquarePen,
} from "lucide-react";
import { ModelSelector, type ModelSelectorData } from "@zmzai/theme";
import type { SandboxRun } from "@/lib/sandbox-types";
import { draftKey, isActive, signIn, useWorkspace } from "./sandbox-shell";
import { Title, LoginPrompt } from "./workspace-ui";
import { RunOutput, RunStatusBadge, formatDate } from "./run-output";

const examples = [
  {
    label: "数据分析",
    icon: ChartColumn,
    prompt:
      "用 Python 分析一周的订单量 [82, 95, 107, 86, 134, 156, 128]，输出日均订单量、峰值和每日环比变化，保存为 orders.csv。",
  },
  {
    label: "格式转换",
    icon: FileJson2,
    prompt:
      '用 JavaScript 把 [{"name":"Ada","score":95},{"name":"Lin","score":88}] 转成 Markdown 表格，打印结果并保存为 scores.md。',
  },
  {
    label: "算法验证",
    icon: CodeXml,
    prompt: "用 Python 实现二分查找，分别测试空数组、重复值、目标不存在和首尾元素，逐条输出预期结果和实际结果。",
  },
];

function Composer({ onCreated }: { onCreated: (run: SandboxRun) => void }) {
  const { user, login, loading } = useWorkspace();
  const editor = useRef<HTMLTextAreaElement>(null);
  const [task, setTask] = useState("");
  const [catalog, setCatalog] = useState<ModelSelectorData>();
  const [model, setModel] = useState("");
  const [modelError, setModelError] = useState("");
  const [attempt, retry] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    try {
      const draft = sessionStorage.getItem(draftKey);
      if (draft) setTask(draft);
      sessionStorage.removeItem(draftKey);
    } catch {
      /* sessionStorage is optional */
    }
  }, []);
  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    setModelError("");
    fetch("/api/models", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const { modelSelectorData: data, models } = (await response.json()) as {
          modelSelectorData: ModelSelectorData;
          models?: { model: string; availableChannels?: number }[];
        };
        const options = [...data.featured, ...data.channels.flatMap((channel) => channel.models)];
        const first = options.find(
          (item) => !models || models.some((m) => m.model === item.id && m.availableChannels !== 0),
        );
        if (!first) {
          setModelError("暂无可用模型");
          return;
        }
        setCatalog(data);
        setModel(first.id);
      })
      .catch(() => {
        if (!controller.signal.aborted) setModelError("无法加载模型");
      });
    return () => controller.abort();
  }, [user, attempt]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (loading || submitting) return;
    if (!user) return signIn(login);
    if (!model) return;
    if (task.trim().length < 3) {
      setError("请至少输入 3 个字符");
      editor.current?.focus();
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ task, model }),
      });
      if (response.status === 401) return signIn(login);
      const data = await response.json();
      if (!response.ok || !data.run) {
        setError(data.error || "创建任务失败");
        return;
      }
      onCreated(data.run);
      setTask("");
    } catch {
      setError("提交结果未知，请先检查运行历史，避免重复提交。");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={submit} className="panel composer">
      <div className="editor">
        <div className="spread">
          <label className="section-label" htmlFor="task">
            <SquarePen size={18} />
            任务描述
          </label>
          <span className="counter">{task.length} / 2000</span>
        </div>
        <textarea
          id="task"
          ref={editor}
          rows={3}
          maxLength={2000}
          readOnly={submitting}
          placeholder="描述你想完成的任务，例如用 Python 统计一组数据并导出 CSV 文件…"
          value={task}
          onChange={(e) => {
            setTask(e.target.value);
            setError("");
          }}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <div className="examples">
          <span>试一试</span>
          {examples.map(({ icon: Icon, label, prompt }) => (
            <button
              key={label}
              type="button"
              disabled={submitting}
              title={prompt}
              onClick={() => {
                const input = editor.current;
                if (!input) return;
                input.focus();
                const start = input.selectionStart,
                  end = input.selectionEnd;
                const next = task.slice(0, start) + prompt + task.slice(end);
                if (next.length > 2000) {
                  setError("剩余字数不足，请先删减任务内容");
                  return;
                }
                setError("");
                setTask(next);
                requestAnimationFrame(() => input.setSelectionRange(start, start + prompt.length));
              }}
            >
              <Icon size={15} />
              {label}
            </button>
          ))}
        </div>
        {error && (
          <p role="alert" className="warning">
            {error}
          </p>
        )}
      </div>
      <div className="controls spread">
        <div className="model">
          <Layers size={17} />
          {catalog ? (
            <ModelSelector
              data={catalog}
              searchable
              value={{ model }}
              onChange={(value) => setModel(value.model)}
            />
          ) : modelError ? (
            <button type="button" onClick={() => retry((n) => n + 1)}>
              {modelError}
              <RotateCw size={14} />
            </button>
          ) : user || loading ? (
            <span>加载中…</span>
          ) : (
            <button type="button" onClick={() => signIn(login)} title="登录后选择模型">
              选择模型
              <ChevronDown size={15} />
            </button>
          )}
        </div>
        <button className="primary" type="submit" disabled={loading || submitting || (!!user && !model)}>
          <Play size={15} fill="currentColor" />
          {submitting ? "正在提交" : user ? "开始运行" : "登录后运行"}
          {user && <kbd>⌘ ↵</kbd>}
        </button>
      </div>
    </form>
  );
}

export function ConsoleView({ mode, initialRunId }: { mode: "task" | "history"; initialRunId?: string | null }) {
  const { user, runs, setRuns, loadingRuns } = useWorkspace();
  const history = mode === "history";
  const [selectedId, select] = useState(initialRunId);
  const [streamError, setStreamError] = useState(false);
  const [retry, reconnect] = useState(0);
  const run = selectedId ? runs.find((item) => item.id === selectedId) : runs[0];
  const activeId = run && isActive(run) ? run.id : undefined;
  const output = useRef<HTMLDivElement>(null);
  useEffect(() => select(initialRunId), [initialRunId]);
  useEffect(() => {
    setStreamError(false);
    if (!activeId) return;
    const source = new EventSource("/api/runs/" + activeId + "/events");
    source.onmessage = (message) => {
      const { run } = JSON.parse(message.data) as { run: SandboxRun };
      setStreamError(false);
      setRuns((current) => current.map((item) => (item.id === run.id ? run : item)));
      if (!isActive(run)) source.close();
    };
    source.onerror = () => setStreamError(true);
    return () => source.close();
  }, [activeId, setRuns, retry]);
  function showOutput() {
    requestAnimationFrame(() => output.current?.scrollIntoView({ block: "nearest" }));
  }
  const detail = (
    <div ref={output} className="output-wrap">
      {streamError && (
        <p className="notice" role="alert">
          日志连接中断<button onClick={() => reconnect((n) => n + 1)}>重新连接</button>
        </p>
      )}
      {selectedId && !run && !loadingRuns ? (
        <p className="panel blank">未找到这次运行，记录可能已过期。</p>
      ) : (
        <RunOutput key={run?.id ?? "empty"} run={run} loading={loadingRuns} />
      )}
    </div>
  );
  if (!history)
    return (
      <>
        <Title title="代码沙箱" description="用自然语言描述任务，AI 会在隔离环境中生成并运行代码。" />
        <Composer
          onCreated={(newRun) => {
            setRuns((current) => [newRun, ...current.filter((r) => r.id !== newRun.id)]);
            select(newRun.id);
            showOutput();
          }}
        />
        {detail}
        <div className="footnote spread">
          <span>
            <ShieldCheck size={15} />
            临时环境默认禁网，运行结束后自动清理
          </span>
          <Link href="/runs">
            运行历史
            <ArrowRight size={14} />
          </Link>
        </div>
      </>
    );
  return (
    <>
      <Title title="运行历史" description="查看最近的任务、执行日志和生成的文件。" />
      {!user ? (
        <LoginPrompt>登录后查看运行历史</LoginPrompt>
      ) : loadingRuns ? (
        <div role="status" className="panel blank">
          正在读取记录…
        </div>
      ) : !runs.length ? (
        <div className="panel blank">
          <ListChecks size={30} />
          <h2>还没有运行记录</h2>
          <Link href="/" className="primary">
            新建任务
            <ArrowRight size={16} />
          </Link>
        </div>
      ) : (
        <div className="history-layout">
          <aside className="panel history">
            <h2 className="spread">
              最近运行<span className="counter">{runs.length}</span>
            </h2>
            <div className="history-list">
              {runs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={item.id === run?.id}
                  onClick={() => {
                    select(item.id);
                    window.history.replaceState(null, "", "/runs?run=" + encodeURIComponent(item.id));
                    if (window.innerWidth < 800) showOutput();
                  }}
                >
                  <span>{item.task}</span>
                  <small className="spread">
                    {formatDate(item.createdAt)}
                    {item.archived && " · 归档"}
                    <RunStatusBadge run={item} />
                  </small>
                </button>
              ))}
            </div>
          </aside>
          {detail}
        </div>
      )}
    </>
  );
}
