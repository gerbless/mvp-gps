import { roleLayout } from "@/components/role-area";

export default function DriverLayout({ children }: LayoutProps<"/conductor">) {
  return roleLayout("conductor", children);
}
