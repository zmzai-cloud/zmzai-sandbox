"use client";
import { useCallback, useEffect, useState } from "react";
import { KeyRound, Plus } from "lucide-react";
import { useWorkspace } from "./sandbox-shell";
import { CopyButton, LoginPrompt, Title } from "./workspace-ui";

type SandboxKey = {
  id: string;
  prefix: string;
  name: string;
  status: "active" | "revoked";
  createdAt: string;
  lastUsedAt: string | null;
  runCount?: number;
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric", year: "numeric" }).format(
    new Date(value),
  );
}

export function KeysManager() {
  const { user } = useWorkspace();
  const [keys, setKeys] = useState<SandboxKey[]>();
  const [name, setName] = useState("");
  const [newKey, setNewKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [listError, setListError] = useState(false);

  const refresh = useCallback(async () => {
    setListError(false);
    try {
      const response = await fetch("/api/keys", { cache: "no-store" });
      if (!response.ok) throw new Error();
      const data = await response.json();
      setKeys(data.keys);
    } catch {
      setListError(true);
    }
  }, []);
  useEffect(() => {
    if (user) void refresh();
  }, [user, refresh]);

  async function changeKey(key?: SandboxKey) {
    if (busy) return;
    if (key && !window.confirm("确认撤销 " + key.name + "（" + key.prefix + "）？此操作不可恢复。")) return;
    if (!key && (!name.trim() || newKey)) return;
    setBusy(true);
    setError("");
    try {
      const response = key
        ? await fetch("/api/keys/" + key.id, { method: "DELETE" })
        : await fetch("/api/keys", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: name.trim() }),
          });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || (!key && !data.key)) {
        setError(data.error || "操作失败，请重试");
        return;
      }
      if (!key) {
        setNewKey(data.key);
        setName("");
      }
      await refresh();
    } catch {
      setError("请求结果未知，请刷新密钥列表确认。");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Title title="API 密钥" description="管理 Sandbox 的访问凭据。模型用量和额度由 Relay 统一管理。" />
      {!user ? (
        <LoginPrompt>登录后创建和管理密钥</LoginPrompt>
      ) : (
        <>
          <section className="panel guide">
            {newKey ? (
              <div aria-live="polite">
                <h2>请保存密钥，明文只显示一次</h2>
                <code className="secret">{newKey}</code>
                <div className="key-actions">
                  <CopyButton text={newKey} label="复制密钥" />
                  <button className="primary" type="button" onClick={() => setNewKey("")}>
                    我已保存
                  </button>
                </div>
              </div>
            ) : (
              <>
                <h2>创建密钥</h2>
                <p>密钥只允许访问 Sandbox。请将它保存在服务端，避免写进前端代码、仓库或日志。</p>
                <form
                  className="key-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void changeKey();
                  }}
                >
                  <input
                    aria-label="密钥名称"
                    value={name}
                    maxLength={80}
                    disabled={busy}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="密钥名称，例如本地 Agent"
                  />
                  <button className="primary" disabled={busy || !name.trim()} type="submit">
                    <Plus size={16} />
                    创建密钥
                  </button>
                </form>
              </>
            )}
            {error && (
              <p className="warning" role="alert">
                {error}
              </p>
            )}
          </section>
          <section className="panel guide">
            <h2 className="spread">
              我的密钥<span className="counter">{keys?.length}</span>
            </h2>
            {listError ? (
              <div className="notice" role="alert">
                无法加载密钥
                <button type="button" onClick={refresh}>
                  重试
                </button>
              </div>
            ) : !keys ? (
              <p>加载中…</p>
            ) : !keys.length ? (
              <p>暂无密钥</p>
            ) : (
              keys.map((key) => (
                <article className="key-row spread" key={key.id}>
                  <div>
                    <strong>
                      <KeyRound size={15} />
                      {key.name}
                    </strong>
                    <code>{key.prefix}••••••••</code>
                    <p>
                      创建于 {formatDate(key.createdAt)} ·{" "}
                      {key.lastUsedAt ? "上次使用 " + formatDate(key.lastUsedAt) : "尚未使用"} · 运行{" "}
                      {key.runCount ?? 0} 次
                    </p>
                  </div>
                  <div className="key-actions">
                    {key.status === "active" ? (
                      <>
                        <span>有效</span>
                        <button
                          className="secondary"
                          type="button"
                          disabled={busy}
                          onClick={() => void changeKey(key)}
                        >
                          撤销
                        </button>
                      </>
                    ) : (
                      "已撤销"
                    )}
                  </div>
                </article>
              ))
            )}
          </section>
        </>
      )}
    </>
  );
}
