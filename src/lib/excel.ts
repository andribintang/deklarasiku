// Ekspor & impor Excel memakai exceljs (pengganti paket xlsx 0.18 yang punya celah keamanan dan tidak lagi diperbarui di npm).
// Library dimuat saat dibutuhkan saja agar halaman lain tetap ringan.

export interface Col {
  key: string;
  label: string;
  get?: (row: any) => unknown;
}

const loadExcel = async () => (await import('exceljs')).default;

function download(data: ArrayBuffer | Uint8Array, filename: string) {
  const blob = new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Nilai sel: angka & tanggal tetap, sisanya teks. Teks yang diawali = + - @ diberi tanda kutip agar tidak dijalankan sebagai rumus. */
function cellValue(v: unknown) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number' || typeof v === 'boolean' || v instanceof Date) return v;
  const s = String(v);
  return s !== '-' && /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
}

/** Ekspor satu atau beberapa sheet ke file .xlsx */
export async function exportExcel(filename: string, sheets: { name: string; columns: Col[]; rows: any[] }[]) {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  const used = new Set<string>();
  for (const s of sheets) {
    let name = (s.name || 'Sheet').replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet';
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${name.slice(0, 28)} ${i}`;
    used.add(name.toLowerCase());
    const ws = wb.addWorksheet(name);
    ws.columns = s.columns.map((c) => ({ header: c.label, key: c.key, width: Math.max(10, c.label.length + 2) }));
    ws.getRow(1).font = { bold: true };
    for (const r of s.rows) ws.addRow(s.columns.map((c) => cellValue(c.get ? c.get(r) : r[c.key])));
  }
  download(await wb.xlsx.writeBuffer(), filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

/** Pisah satu baris CSV (mendukung tanda kutip dan pemisah , atau ;). */
function splitCsvLine(line: string, sep: string) {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

function rowsToObjects(rows: unknown[][]) {
  const [head, ...body] = rows;
  if (!head) return [];
  const keys = head.map((h) => String(h ?? '').trim());
  return body
    .filter((r) => r.some((v) => v !== null && v !== undefined && String(v).trim() !== ''))
    .map((r) => {
      const o: Record<string, unknown> = {};
      keys.forEach((k, i) => {
        if (!k || k === '__proto__' || k === 'constructor' || k === 'prototype') return;
        const v = r[i];
        if (v !== null && v !== undefined && v !== '') o[k] = v;
      });
      return o;
    });
}

/** Isi sel exceljs → nilai sederhana (rumus diambil hasilnya, teks kaya digabung). */
function plain(v: any): unknown {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'object' || v instanceof Date) return v;
  if ('result' in v) return plain(v.result);
  if ('richText' in v) return v.richText.map((t: any) => t.text).join('');
  if ('text' in v) return v.text;
  return null;
}

/** Baca sheet pertama file .xlsx / .csv menjadi daftar objek {judul kolom: nilai}. */
export async function readSheet(file: File): Promise<Record<string, unknown>[]> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.csv')) {
    const text = (await file.text()).replace(/^﻿/, '');
    const lines = text.split(/\r?\n/);
    const sep = (lines[0].match(/;/g) || []).length > (lines[0].match(/,/g) || []).length ? ';' : ',';
    return rowsToObjects(lines.map((l) => splitCsvLine(l, sep)));
  }
  if (!name.endsWith('.xlsx')) throw new Error('Format file harus .xlsx atau .csv (file .xls lama: simpan ulang sebagai .xlsx)');
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const rows: unknown[][] = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const vals: unknown[] = [];
    row.eachCell({ includeEmpty: true }, (cell, col) => {
      vals[col - 1] = plain(cell.value);
    });
    rows.push(vals);
  });
  return rowsToObjects(rows);
}
