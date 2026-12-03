// Safe CSV sanitization and download utilities (mitigates CWE-1236 Formula Injection)

const FORMULA_TRIGGER_RE = /^[\s\u0000-\u001F]*[=+\-@\t\r]/;

/**
 * Neutraliza fórmulas em células CSV (CWE-1236), escapa aspas duplas e envolve em aspas.
 */
export function sanitizeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = FORMULA_TRIGGER_RE.test(raw) ? `'${raw}` : raw;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

/**
 * Monta conteúdo CSV completo com UTF-8 BOM para compatibilidade com Excel em PT-BR.
 */
export function buildCsvContent(
  headers: string[],
  rows: unknown[][],
  delimiter: string = ';'
): string {
  const headerLine = headers.map((h) => sanitizeCsvCell(h)).join(delimiter);
  const dataLines = rows.map((row) =>
    row.map((cell) => sanitizeCsvCell(cell)).join(delimiter)
  );
  return `\uFEFF${[headerLine, ...dataLines].join('\r\n')}`;
}

/**
 * Dispara o download de um arquivo CSV seguro e libera o ObjectURL após o uso.
 */
export function downloadCsv(
  filename: string,
  headers: string[],
  rows: unknown[][],
  delimiter: string = ';'
): void {
  const content = buildCsvContent(headers, rows, delimiter);
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}
