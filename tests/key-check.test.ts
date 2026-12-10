import { describe, expect, it } from "vitest";
import { describeKeyProblem } from "@/lib/db/supabase-store";

const jwt = (claims: object) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`;
const url = "https://abc123.supabase.co";

describe("describeKeyProblem", () => {
  it("accepts the right service key", () => expect(describeKeyProblem(url, jwt({ role: "service_role", ref: "abc123" }))).toBeNull());
  it("accepts new secret keys", () => expect(describeKeyProblem(url, "sb_secret_xyz")).toBeNull());
  it("spots the anon key", () => expect(describeKeyProblem(url, jwt({ role: "anon", ref: "abc123" }))).toMatch(/role "anon"/));
  it("spots another project's key", () => expect(describeKeyProblem(url, jwt({ role: "service_role", ref: "other" }))).toMatch(/project other/));
  it("spots the publishable key", () => expect(describeKeyProblem(url, "sb_publishable_x")).toMatch(/publishable/));
  it("spots a cut-off key", () => expect(describeKeyProblem(url, "eyJabc")).toMatch(/not a Supabase key/));
});
