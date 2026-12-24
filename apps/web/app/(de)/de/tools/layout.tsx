import { ToolTextRoute } from "@/components/tool/ToolTextRoute";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <ToolTextRoute lang="de">{children}</ToolTextRoute>;
}
