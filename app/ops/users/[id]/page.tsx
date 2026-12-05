import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthUnavailable } from "@/components/auth-unavailable";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AREAS } from "@/lib/auth/areas";
import { logAuthFailure } from "@/lib/auth/errors";
import { requireRole } from "@/lib/auth/guard";
import { findUser, userState } from "@/lib/users/list";
import { AccountActions } from "./account-actions";
import { EditUserForm } from "./edit-user-form";

export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const access = await requireRole("operaciones");
  if (access.status === "unavailable") {
    return <AuthUnavailable />;
  }
  const { id } = await params;
  const user = await findUser(access.supabase, id);
  if (user === null) {
    return <AuthUnavailable />;
  }
  if (!user) {
    notFound();
  }

  let organizations: { id: string; name: string }[] = [];
  if (user.role === "cliente") {
    const read = await access.supabase.from("clients").select("id, name").order("name");
    if (read.error) {
      logAuthFailure("list-organizations", { name: read.error.code, status: read.status });
      return <AuthUnavailable />;
    }
    organizations = read.data;
  }

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{user.full_name}</CardTitle>
          <CardDescription>
            {user.email} · {AREAS[user.role].label} · {userState(user)}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <EditUserForm user={user} organizations={organizations} />
          <AccountActions id={user.id} active={user.active} passwordChosen={user.password_chosen} />
          <Link href="/ops/users" className="text-sm underline">
            Volver a la lista
          </Link>
        </CardContent>
      </Card>
    </main>
  );
}
