import Link from "next/link";
import { AuthUnavailable } from "@/components/auth-unavailable";
import { HomeNotices } from "@/components/home-notices";
import { ProfileSummary } from "@/components/profile-summary";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { signOut } from "@/lib/auth/actions";
import { AREAS } from "@/lib/auth/areas";
import { requireRole } from "@/lib/auth/guard";
import type { UserRole } from "@/lib/auth/profile";

// The frame of a role area. Its pages still guard themselves.
export async function roleLayout(role: UserRole, children: React.ReactNode) {
  const access = await requireRole(role);
  if (access.status === "unavailable") {
    return <AuthUnavailable />;
  }
  const { label, links } = AREAS[role];

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
        <p className="font-medium">LogiTrack · {label}</p>
        <nav aria-label="Principal" className="flex flex-wrap items-center gap-2">
          {links.map((link) => (
            <Link key={link.href} href={link.href} className={buttonVariants({ variant: "ghost" })}>
              {link.label}
            </Link>
          ))}
          <form action={signOut}>
            <Button type="submit" variant="outline">
              Cerrar sesión
            </Button>
          </form>
        </nav>
      </header>
      {children}
    </div>
  );
}

export async function roleHome(
  role: UserRole,
  searchParams: Promise<Record<string, string | string[] | undefined>>,
) {
  const access = await requireRole(role);
  if (access.status === "unavailable") {
    return <AuthUnavailable />;
  }
  const { error, notice } = await searchParams;

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Inicio</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <HomeNotices error={error} notice={notice} />
          <p className="text-muted-foreground text-sm">Sesión iniciada como {access.user.email}.</p>
          <ProfileSummary result={{ status: "ok", profile: access.profile }} />
        </CardContent>
      </Card>
    </main>
  );
}
