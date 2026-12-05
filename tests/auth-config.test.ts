import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { MIN_PASSWORD_LENGTH } from "../lib/auth/validation";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const { auth } = ts.parseConfigFileTextToJson(
  "config.jsonc",
  read("../supabase/config.jsonc"),
).config;

describe("Supabase Auth configuration", () => {
  it("only lets invited people in", () => {
    expect(auth.enable_signup).toBe(false);
    expect(auth.enable_anonymous_sign_ins).toBe(false);
    expect(auth.email.enabled).toBe(true);
  });

  it("demands the same password length as the application", () => {
    expect(auth.minimum_password_length).toBe(MIN_PASSWORD_LENGTH);
  });

  it("protects password changes from a borrowed session", () => {
    expect(auth.email.require_current_password).toBe(true);
    expect(auth.email.secure_password_change).toBe(true);
  });

  it("allows both local host names as redirect targets", () => {
    expect(auth.additional_redirect_urls).toEqual([
      "http://127.0.0.1:3000",
      "http://localhost:3000",
    ]);
  });

  it("sends invitations to the confirmation route with a token hash", () => {
    expect(auth.email.template.invite.content_path).toBe("./supabase/templates/invite.html");
    expect(read("../supabase/templates/invite.html")).toContain(
      "{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite",
    );
  });

  it("sends password links to the same route", () => {
    expect(auth.email.template.recovery.content_path).toBe("./supabase/templates/recovery.html");
    expect(read("../supabase/templates/recovery.html")).toContain(
      "{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery",
    );
  });
});
