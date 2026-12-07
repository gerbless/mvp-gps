import type { UserRole } from "./profile";

type Area = { home: string; label: string; links: { href: string; label: string }[] };

// Navigation lists only screens that exist.
function area(home: string, label: string, own: Area["links"] = []): Area {
  return {
    home,
    label,
    links: [
      { href: home, label: "Inicio" },
      ...own,
      { href: `${home}/profile`, label: "Mi perfil" },
      { href: "/auth/change-password", label: "Cambiar contraseña" },
    ],
  };
}

export const AREAS: Record<UserRole, Area> = {
  operaciones: area("/ops", "Operaciones", [
    { href: "/ops/requests", label: "Solicitudes" },
    { href: "/ops/requests/new", label: "Nueva solicitud" },
    { href: "/ops/trips", label: "Viajes" },
    { href: "/ops/users", label: "Usuarios" },
    { href: "/ops/users/new", label: "Dar de alta un usuario" },
    { href: "/ops/clients", label: "Clientes" },
    { href: "/ops/drivers", label: "Conductores" },
    { href: "/ops/vehicles", label: "Vehículos" },
  ]),
  cliente: area("/cliente", "Cliente", [
    { href: "/cliente/requests", label: "Solicitudes" },
    { href: "/cliente/requests/new", label: "Nueva solicitud" },
  ]),
  conductor: area("/conductor", "Conductor"),
};
