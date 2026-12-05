import { roleLayout } from "@/components/role-area";

export default function ClientLayout({ children }: LayoutProps<"/cliente">) {
  return roleLayout("cliente", children);
}
