"use client";
import { Check, Copy, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { signIn, useWorkspace } from "./sandbox-shell";

export function Title({ title, description }: { title: string; description: string }) {
  return (
    <div className="page-title">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="blueprint" aria-hidden="true" />
    </div>
  );
}

export function CopyButton({ text, label }: { text: string; label?: string }) {
  const [status, setStatus] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(""), 2200);
    return () => clearTimeout(timer);
  }, [status]);
  const Icon = status === "已复制" ? Check : status ? TriangleAlert : Copy;
  return (
    <button
      type="button"
      disabled={!ready}
      className={label ? "secondary" : "tool"}
      title={status || label || "复制"}
      aria-label={status || label || "复制"}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setStatus("已复制");
        } catch {
          setStatus("复制失败，请手动复制");
        }
      }}
    >
      <Icon size={16} />
      {label && (status || label)}
      <span className="sr-only" role="status">
        {status}
      </span>
    </button>
  );
}

export function LoginPrompt({ children }: { children: string }) {
  const { login, loading } = useWorkspace();
  return (
    <div className="panel blank">
      {loading ? (
        "正在检查登录状态…"
      ) : (
        <>
          <h2>{children}</h2>
          <button type="button" className="primary" onClick={() => signIn(login)}>
            登录 ZMZAI
          </button>
        </>
      )}
    </div>
  );
}
