import { roleHome } from "@/components/role-area";

export default function ClientHome({ searchParams }: PageProps<"/cliente">) {
  return roleHome("cliente", searchParams);
}
