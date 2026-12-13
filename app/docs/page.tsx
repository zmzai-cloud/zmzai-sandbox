import { ApiDocs } from "@/components/api-docs";
import { SandboxShell } from "@/components/sandbox-shell";

export const metadata = { title: "Sandbox · API 文档" };

export default function DocsPage() {
  return (
    <SandboxShell>
      <ApiDocs />
    </SandboxShell>
  );
}
