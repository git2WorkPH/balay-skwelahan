// Never print database errors, SQL, or connection strings.
export function migrationDiagnostic(error: unknown): string {
  const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
  switch (code) {
    case "28P01":
    case "28000":
      return "Check the migration role and password in DATABASE_URL.";
    case "42501":
      return "The migration role lacks permissions. Check that DATABASE_URL uses the database owner.";
    case "3D000":
      return "Check the database name in DATABASE_URL against the existing database.";
    case "ECONNREFUSED":
    case "ENOTFOUND":
      return "Check database readiness and the internal database hostname.";
    case "ENOENT":
      return "A migration file is missing. Rebuild the migration image.";
    default:
      return "Check database configuration, restricted role settings and schema compatibility.";
  }
}
