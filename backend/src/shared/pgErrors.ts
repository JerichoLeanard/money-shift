interface PgDatabaseError {
  code?: string;
  constraint?: string;
}

export function isPgUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    (err as PgDatabaseError).code === "23505"
  );
}

export function isPgForeignKeyViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    (err as PgDatabaseError).code === "23503"
  );
}
