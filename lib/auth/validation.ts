// Must match `auth.minimum_password_length` in supabase/config.jsonc.
export const MIN_PASSWORD_LENGTH = 8;

export function validateCredentials(email: string, password: string): string | null {
  if (!email.trim() || !password) {
    return "Ingresa tu email y contraseña.";
  }
  return null;
}

export function validateNewPassword(password: string, confirmation: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  }
  if (password !== confirmation) {
    return "Las contraseñas no coinciden.";
  }
  return null;
}

export function validatePasswordChange(
  current: string,
  password: string,
  confirmation: string,
): string | null {
  if (!current) {
    return "Ingresa tu contraseña actual.";
  }
  return validateNewPassword(password, confirmation);
}
