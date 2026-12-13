import { KeysManager } from "@/components/keys-manager";
import { SandboxShell } from "@/components/sandbox-shell";

export const metadata = { title: "Sandbox · API 密钥" };

export default function KeysPage() {
  return (
    <SandboxShell>
      <KeysManager />
    </SandboxShell>
  );
}
