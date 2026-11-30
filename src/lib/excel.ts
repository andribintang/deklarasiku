import * as XLSX from 'xlsx';

export interface Col {
  key: string;
  label: string;
  get?: (row: any) => unknown;
}

/** Ekspor satu atau beberapa sheet ke file .xlsx */
export function exportExcel(filename: string, sheets: { name: string; columns: Col[]; rows: any[] }[]) {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const data = s.rows.map((r) => Object.fromEntries(s.columns.map((c) => [c.label, c.get ? c.get(r) : r[c.key]])));
    const ws = XLSX.utils.json_to_sheet(data, { header: s.columns.map((c) => c.label) });
    ws['!cols'] = s.columns.map((c) => ({ wch: Math.max(10, c.label.length + 2) }));
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}
