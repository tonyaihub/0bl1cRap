// Escape CSV formula injection vectors (=, +, -, @, \t, \r)
function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r;]/.test(str)) {
    str = `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportToCsv(filename: string, headers: { key: string; label: string }[], rows: Record<string, unknown>[]): void {
  const headerLine = headers.map((h) => escapeCsvCell(h.label)).join(';');
  const bodyLines = rows.map((row) => headers.map((h) => escapeCsvCell(row[h.key])).join(';'));
  const content = `\uFEFF${headerLine}\n${bodyLines.join('\n')}`;
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
