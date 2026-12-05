import { roleHome } from "@/components/role-area";

export default function OpsHome({ searchParams }: PageProps<"/ops">) {
  return roleHome("operaciones", searchParams);
}
