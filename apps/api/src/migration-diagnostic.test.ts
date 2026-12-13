import { expect, it } from "vitest";
import { migrationDiagnostic } from "./migration-diagnostic.js";

it("distinguishes migration failures without disclosing database details", () => {
  expect(migrationDiagnostic({code:"28P01"})).toContain("password");
  expect(migrationDiagnostic({code:"42501"})).toContain("permissions");
  expect(migrationDiagnostic({code:"3D000"})).toContain("database name");
  for (const code of ["28P01", "42501", "3D000", "synthetic-private"]) {
    expect(migrationDiagnostic({code, message:"synthetic-private"})).not.toContain("synthetic-private");
  }
});
