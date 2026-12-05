import { roleLayout } from "@/components/role-area";

export default function OpsLayout({ children }: LayoutProps<"/ops">) {
  return roleLayout("operaciones", children);
}
