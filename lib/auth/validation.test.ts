import { describe, expect, it } from "vitest";
import { MIN_PASSWORD_LENGTH, validateCredentials, validateNewPassword } from "./validation";

describe("validateCredentials", () => {
  it("accepts an email and a password", () => {
    expect(validateCredentials("ana@example.com", "secret")).toBeNull();
  });

  it.each([
    ["", "secret"],
    ["   ", "secret"],
    ["ana@example.com", ""],
  ])("asks for both fields (%j, %j)", (email, password) => {
    expect(validateCredentials(email, password)).toBe("Ingresa tu email y contraseña.");
  });
});

describe("validateNewPassword", () => {
  it("requires at least 8 characters", () => {
    expect(MIN_PASSWORD_LENGTH).toBe(8);
    expect(validateNewPassword("1234567", "1234567")).toBe(
      "La contraseña debe tener al menos 8 caracteres.",
    );
  });

  it("requires a matching confirmation", () => {
    expect(validateNewPassword("12345678", "12345679")).toBe("Las contraseñas no coinciden.");
  });

  it("accepts a long enough, confirmed password", () => {
    expect(validateNewPassword("12345678", "12345678")).toBeNull();
  });
});
