import Link from "next/link";
import { AuthUnavailable } from "@/components/auth-unavailable";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AREAS } from "@/lib/auth/areas";
import { requireRole } from "@/lib/auth/guard";
import { listUsers, userState } from "@/lib/users/list";

export default async function UsersPage() {
  // A convenience only: the database function checks the caller again.
  const access = await requireRole("operaciones");
  if (access.status === "unavailable") {
    return <AuthUnavailable />;
  }
  const users = await listUsers(access.supabase);
  if (!users) {
    return <AuthUnavailable />;
  }

  return (
    <main className="flex flex-1 justify-center p-6">
      <Card className="w-full max-w-4xl">
        <CardHeader>
          <CardTitle>Usuarios</CardTitle>
          <CardDescription>
            <Link href="/ops/users/new" className="underline">
              Dar de alta un usuario
            </Link>
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-muted-foreground">
              <tr>
                {["Nombre", "Email", "Rol", "Organización", "Estado"].map((title) => (
                  <th key={title} scope="col" className="py-2 pr-4 font-medium">
                    {title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id} className="border-t">
                  <td className="py-2 pr-4">
                    <Link href={`/ops/users/${user.id}`} className="underline">
                      {user.full_name}
                    </Link>
                  </td>
                  <td className="py-2 pr-4">{user.email}</td>
                  <td className="py-2 pr-4">{AREAS[user.role].label}</td>
                  <td className="py-2 pr-4">{user.organization ?? "—"}</td>
                  <td className="py-2">{userState(user)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </main>
  );
}
