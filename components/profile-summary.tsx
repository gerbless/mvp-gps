import type { ProfileResult, UserRole } from "@/lib/auth/profile";

const ROLE_LABELS: Record<UserRole, string> = {
  operaciones: "Operaciones",
  cliente: "Cliente",
  conductor: "Conductor",
};

const NOTICES = {
  missing: "Tu cuenta aún no tiene un rol asignado. Pide ayuda a Operaciones.",
  inactive: "Tu cuenta está desactivada. Pide ayuda a Operaciones.",
  unavailable: "No pudimos leer tu perfil. Vuelve a cargar esta página en unos minutos.",
};

export function ProfileSummary({ result }: { result: ProfileResult }) {
  if (result.status !== "ok") {
    return (
      <p role="alert" className="text-destructive text-sm">
        {NOTICES[result.status]}
      </p>
    );
  }
  return (
    <p className="text-sm">
      {result.profile.fullName} · {ROLE_LABELS[result.profile.role]}
    </p>
  );
}
