import { roleHome } from "@/components/role-area";

export default function DriverHome({ searchParams }: PageProps<"/conductor">) {
  return roleHome("conductor", searchParams);
}
