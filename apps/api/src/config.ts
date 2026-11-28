export function readDatabaseUrl(value: string | undefined, name = "DATABASE_URL"): string {
  try {
    if (value !== undefined) {
      const url = new URL(value);
      if (
        (url.protocol === "postgres:" || url.protocol === "postgresql:") &&
        url.hostname && url.pathname.length > 1
      ) {
        decodeURI(value);
        return value;
      }
    }
  } catch {
    // Parse errors may include credentials from the original URL.
  }
  throw new Error(`${name} deve ser uma URL PostgreSQL com host e banco de dados.`);
}

export function readApiPort(value: string | undefined): number {
  if (value === undefined) return 3000;
  if (/^\d{1,5}$/.test(value)) {
    const port = Number(value);
    if (port >= 1 && port <= 65_535) return port;
  }
  throw new Error("API_PORT deve ser um inteiro entre 1 e 65535.");
}
