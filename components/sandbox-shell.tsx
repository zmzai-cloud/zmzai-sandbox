"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { BookOpen, History, KeyRound, PanelsTopLeft, Search, UserRound } from "lucide-react";
import { CommandPalette, Logo, type AppPaletteItem } from "@zmzai/theme";
import type { SandboxRun } from "@/lib/sandbox-types";

type SessionUser = { id: string; name: string; email: string };
const nav = [
  { label: "工作台", href: "/", icon: PanelsTopLeft, keywords: "run task 提交 任务" },
  { label: "运行历史", href: "/runs", icon: History, keywords: "runs history 归档" },
  { label: "API 密钥", href: "/keys", icon: KeyRound, keywords: "keys token sandbox_key" },
  { label: "API 文档", href: "/docs", icon: BookOpen, keywords: "docs api quickstart" },
];

export const apiBase = "https://sandbox.zmzai.cloud";
const initialSession = {
  user: null as SessionUser | null,
  loading: true,
  login: (process.env.NEXT_PUBLIC_AUTH_URL ?? "https://auth.zmzai.cloud") + "/login",
};
function useWorkspaceState() {
  const [session, setSession] = useState(initialSession);
  const [runs, setRuns] = useState<SandboxRun[]>([]);
  const [loadingRuns, setLoadingRuns] = useState(true);
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const options = { cache: "no-store", signal: controller.signal } as const;
    async function load() {
      setError("");
      try {
        const response = await fetch("/api/session", options);
        if (!response.ok && response.status !== 401) throw new Error();
        const { user, loginUrl } = await response.json();
        setSession({ user: user ?? null, login: loginUrl || initialSession.login, loading: false });
        if (!user) {
          setRuns([]);
          return;
        }
        const result = await fetch("/api/runs", options);
        if (!result.ok) throw new Error();
        const { runs: history } = (await result.json()) as { runs: SandboxRun[] };
        // A new submission can finish before the initial history request.
        setRuns((current) => {
          const existing = new Set(current.map((run) => run.id));
          return [...current, ...history.filter((item) => !existing.has(item.id))];
        });
      } catch {
        if (!controller.signal.aborted) setError("无法获取账号或运行记录");
      } finally {
        if (!controller.signal.aborted) {
          setSession((current) => ({ ...current, loading: false }));
          setLoadingRuns(false);
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);
  return { ...session, runs, setRuns, loadingRuns, error, reload: () => retry((n) => n + 1) };
}
const Workspace = createContext<ReturnType<typeof useWorkspaceState> | null>(null);
export function useWorkspace() {
  const state = useContext(Workspace);
  if (!state) throw new Error("Missing SandboxShell");
  return state;
}

export const draftKey = "sandbox:pending-task";

export function signIn(login: string) {
  const task = document.querySelector<HTMLTextAreaElement>("#task")?.value;
  try {
    if (task) sessionStorage.setItem(draftKey, task);
    else sessionStorage.removeItem(draftKey);
  } catch {
    /* private browsing may disable storage */
  }
  const target = new URL(login, location.origin);
  target.searchParams.set("next", location.href);
  location.assign(target);
}

export function isActive(run: SandboxRun) {
  return !run.archived && !["succeeded", "failed", "cancelled"].includes(run.status);
}

export function SandboxShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const state = useWorkspaceState();
  const { user, login, runs, loading } = state;
  const [open, setOpen] = useState(false);
  const activeCount = runs.filter(isActive).length;
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  const items: AppPaletteItem[] = [
    ...nav.map(({ label, href, keywords }) => ({ label, keywords, group: "导航", run: () => router.push(href) })),
    ...runs.map((run) => ({
      label: run.task,
      group: "运行历史",
      keywords: run.id,
      run: () => router.push("/runs?run=" + encodeURIComponent(run.id)),
    })),
    {
      label: "复制 API 地址",
      hint: apiBase,
      group: "操作",
      run: () => void navigator.clipboard?.writeText(apiBase),
    },
  ];
  return (
    <Workspace.Provider value={state}>
      <header className="topbar">
        <div className="bar-inner">
          <Link href="/" className="brand">
            <Logo size={36} alt="ZMZAI" />
            Sandbox
          </Link>
          <nav aria-label="主导航">
            {nav.map(({ label, href, icon: Icon }) => (
              <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>
                <Icon size={17} />
                {label}
                {href === "/runs" && activeCount > 0 && (
                  <span className="active-count" aria-label={activeCount + " 个运行中"}>
                    {activeCount}
                  </span>
                )}
              </Link>
            ))}
          </nav>
          <div className="bar-actions">
            <button
              className="search-button"
              type="button"
              aria-label="搜索页面和运行记录"
              onClick={() => setOpen(true)}
            >
              <Search size={16} />
              <span>搜索</span>
              <kbd>⌘ K</kbd>
            </button>
            {user ? (
              <span title={user.email} className="account">
                <span>{user.name.slice(0, 1)}</span>
                {user.name}
              </span>
            ) : (
              <button type="button" className="login" disabled={loading} onClick={() => signIn(login)}>
                <UserRound size={16} />
                登录
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="workspace">
        {state.error && (
          <p className="notice" role="alert">
            {state.error}
            <button onClick={state.reload}>重试</button>
          </p>
        )}
        {children}
      </main>
      <CommandPalette
        open={open}
        onClose={() => setOpen(false)}
        items={items}
        placeholder="搜索页面、历史任务或操作…"
      />
    </Workspace.Provider>
  );
}
