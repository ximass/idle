type CsvCell = [column: string, value: string];

function flatten(report: object, prefix: string, cells: CsvCell[]): void {
  const entries: [string, unknown][] = Object.entries(report);
  for (const [key, value] of entries) {
    const column = prefix + key;
    if (value === null) {
      cells.push([column, ""]);
    } else if (Array.isArray(value) || column === "configuration.baseSeed") {
      // A semente também é JSON para que texto arbitrário não seja interpretado como fórmula.
      cells.push([column, JSON.stringify(value)]);
    } else if (typeof value === "object") {
      flatten(value, `${column}.`, cells);
    } else {
      cells.push([column, String(value)]);
    }
  }
}

function escapeCsv(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

export function formatCsv(report: object): string {
  const cells: CsvCell[] = [];
  flatten(report, "", cells);
  const header = cells.map(([column]) => escapeCsv(column)).join(",");
  const row = cells.map(([, value]) => escapeCsv(value)).join(",");
  return `${header}\r\n${row}\r\n`;
}
