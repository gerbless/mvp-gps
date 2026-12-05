// Messages that sign-out and password changes send back to the person's home screen.
export function HomeNotices({
  error,
  notice,
}: {
  error?: string | string[];
  notice?: string | string[];
}) {
  return (
    <>
      {error === "signout" && (
        <p role="alert" className="text-destructive text-sm">
          No pudimos cerrar la sesión. Intenta de nuevo.
        </p>
      )}
      {notice === "password" && (
        <p role="status" className="text-sm">
          Tu contraseña se actualizó.
        </p>
      )}
    </>
  );
}
