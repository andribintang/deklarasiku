// Laporan per modul: perhitungan rekap, rincian, dan "Perlu Perhatian" (fungsi murni, tanpa akses database).
// Aturan total: hanya pengajuan berstatus Selesai (FINISH) dan item yang disetujui. Yang masih proses
// ditampilkan terpisah, yang ditolak tidak dihitung.
import type { ModuleKey } from './config.js';

export type ReportModule = Extract<ModuleKey, 'sparepart' | 'mediator' | 'service_activity'>;
export const REPORT_MODULES: ReportModule[] = ['sparepart', 'mediator', 'service_activity'];

/** Capaian revenue kegiatan servis di bawah angka ini (%) masuk Perlu Perhatian */
export const MIN_CAPAIAN = 80;

type Row = Record<string, any>;
export type Fmt = 'text' | 'money' | 'number' | 'percent' | 'date';
export interface ReportCol {
  key: string;
  label: string;
  fmt?: Fmt;
  /** 'sum' = dijumlahkan; fungsi = dihitung ulang dari semua baris (mis. persentase) */
  total?: 'sum' | ((rows: Row[]) => number | null);
  hidden?: boolean;
}
export interface ReportSheet {
  key: string;
  title: string;
  note?: string;
  cols: ReportCol[];
  rows: Row[];
}
export interface Kpi {
  label: string;
  value: number | null;
  fmt: Fmt;
}
export interface ReportData {
  docs: Row[];
  items: Row[];
}
export interface ReportResult {
  kpis: Kpi[];
  /** Pengajuan yang masih menunggu approval (di luar semua total) */
  waiting: { docs: number; total: number };
  /** sheets[0] = Rekap */
  sheets: ReportSheet[];
  detail: ReportSheet;
  attention: ReportSheet;
}

/** Baris yang ikut dihitung ke total laporan. Tanpa filter status (ALL) hanya pengajuan Selesai. */
export const countsInTotal = (row: Row, statusFilter = 'ALL') => statusFilter !== 'ALL' || row.status === 'FINISH';

const n = (v: unknown) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};
const t = (v: unknown) => String(v ?? '').trim();
const r2 = (x: number) => Math.round(x * 100) / 100;
const sum = (rows: Row[], f: string | ((r: Row) => unknown)) => r2(rows.reduce((s, r) => s + n(typeof f === 'string' ? r[f] : f(r)), 0));
const pct = (a: number, b: number) => (b ? r2((a / b) * 100) : null);
const ratio = (a: number, b: number) => (b ? r2(a / b) : null);
const isWaiting = (r: Row) => String(r.status).startsWith('WAITING');
const isDone = (r: Row) => r.status === 'FINISH';
const normPlat = (v: unknown) => t(v).toUpperCase().replace(/[^A-Z0-9]/g, '');

function groupBy(rows: Row[], key: (r: Row) => string): Row[][] {
  const m = new Map<string, Row[]>();
  for (const r of rows) {
    const k = key(r);
    const g = m.get(k);
    if (g) g.push(r);
    else m.set(k, [r]);
  }
  return [...m.values()];
}

/** Item yang disetujui digabung dengan data pengajuannya (cabang, nomor, tanggal, status). */
function join({ docs, items }: ReportData): Row[] {
  const byId = new Map(docs.map((d) => [d.id, d]));
  return items.flatMap((it) => {
    const d = byId.get(it.parent_id);
    if (!d || !n(it.is_approved) || !(isDone(d) || isWaiting(d))) return [];
    return [{ ...it, doc_id: d.id, no_dokumen: d.no_dokumen, tanggal: d.tanggal_dokumen, cabang_name: d.cabang_name, status: d.status, status_label: d.status_label, doc: d }];
  });
}

const DOC_COLS: ReportCol[] = [
  { key: 'tanggal', label: 'Tanggal', fmt: 'date' },
  { key: 'no_dokumen', label: 'No. Pengajuan' },
  { key: 'cabang_name', label: 'Cabang' },
];
const STATUS_COL: ReportCol = { key: 'status', label: 'Status' };
const ATTENTION_COLS: ReportCol[] = [{ key: 'masalah', label: 'Masalah' }, { key: 'keterangan', label: 'Keterangan' }, ...DOC_COLS, STATUS_COL];

const attentionSheet = (rows: Row[]): ReportSheet => ({ key: 'attention', title: 'Perlu Perhatian', cols: ATTENTION_COLS, rows });
const flag = (r: Row, masalah: string, keterangan: string): Row => ({
  doc_id: r.doc_id ?? r.id,
  no_dokumen: r.no_dokumen,
  tanggal: r.tanggal ?? r.tanggal_dokumen,
  cabang_name: r.cabang_name,
  status: r.status,
  status_label: r.status_label,
  masalah,
  keterangan,
});
const rp = (v: unknown) => `Rp ${n(v).toLocaleString('id-ID', { maximumFractionDigits: 2 })}`;
const docCount = (rows: Row[]) => new Set(rows.map((r) => r.doc_id)).size;
const waitingOf = (rows: Row[], f: string) => ({ docs: docCount(rows), total: sum(rows, f) });

// ------------------------------------------------------------------ Pembelian Spare Part
const vendorOf = (it: Row) => t(it.supplier) || t(it.doc.supplier) || '(Tanpa vendor)';
const vendorKey = (it: Row) => vendorOf(it).toUpperCase().replace(/\s+/g, ' ');

export const sparepartVendors = (data: ReportData) =>
  groupBy(join(data), vendorKey)
    .map((g) => vendorOf(g[0]))
    .sort((a, b) => a.localeCompare(b));

function sparepart(data: ReportData, vendor: string): ReportResult {
  const all = join(data)
    .map((it): Row => ({ ...it, vendor: vendorOf(it), vkey: vendorKey(it), apr: t(it.nomor_apr).toUpperCase(), nilai_het: r2(n(it.harga_het) * n(it.qty)) }))
    .filter((it) => !vendor || it.vkey === vendor.toUpperCase().replace(/\s+/g, ' '));
  const done = all.filter(isDone);
  // Diskon hanya dihitung dari item yang HET-nya terisi
  const costHet = (rows: Row[]) => sum(rows.filter((x) => x.nilai_het > 0), 'subtotal');
  const diskon = (rows: Row[]) => {
    const het = sum(rows, 'nilai_het');
    return pct(het - costHet(rows), het);
  };
  const aprCount = (rows: Row[]) => new Set(rows.filter((x) => x.apr).map((x) => `${x.vkey}|${x.apr}`)).size;

  const rekap = groupBy(done, (x) => x.vkey)
    .map((g) => ({
      vendor: g[0].vendor,
      apr: aprCount(g),
      qty: sum(g, 'qty'),
      nilai_het: sum(g, 'nilai_het'),
      cost_het: costHet(g),
      cost: sum(g, 'subtotal'),
      diskon: diskon(g),
      jual: sum(g, 'subtotal_jual'),
    }))
    .sort((a, b) => b.cost - a.cost);

  const parts = groupBy(done, (x) => t(x.part_number).toUpperCase().replace(/\s+/g, ''))
    .map((g) => {
      const byDate = [...g].sort((a, b) => t(b.tanggal).localeCompare(t(a.tanggal)) || b.doc_id - a.doc_id || b.id - a.id);
      const last = byDate[0];
      const cheapest = byDate.reduce((m, x) => (n(x.cost) < n(m.cost) ? x : m), last);
      return {
        part_number: last.part_number,
        description: last.description,
        qty: sum(g, 'qty'),
        cost_akhir: n(last.cost),
        vendor_akhir: last.vendor,
        cost_termurah: n(cheapest.cost),
        vendor_termurah: cheapest.vendor,
        selisih: r2(n(last.cost) - n(cheapest.cost)),
      };
    })
    .sort((a, b) => b.selisih - a.selisih || b.qty - a.qty);

  const attention: Row[] = [];
  for (const g of groupBy(all.filter((x) => !x.apr), (x) => `${x.doc_id}|${x.vkey}`)) attention.push(flag(g[0], 'Nomor APR kosong', `Vendor ${g[0].vendor}, ${g.length} item`));
  for (const x of all) {
    if (n(x.harga_het) > 0 && n(x.cost) > n(x.harga_het)) attention.push(flag(x, 'Cost di atas HET', `${x.part_number}: cost ${rp(x.cost)}, HET ${rp(x.harga_het)}`));
    if (n(x.harga_jual) < n(x.cost)) attention.push(flag(x, 'Harga jual di bawah cost', `${x.part_number}: jual ${rp(x.harga_jual)}, cost ${rp(x.cost)}`));
  }

  return {
    kpis: [
      { label: 'Total cost', value: sum(done, 'subtotal'), fmt: 'money' },
      { label: 'Total jual', value: sum(done, 'subtotal_jual'), fmt: 'money' },
      { label: 'Diskon dari HET', value: diskon(done), fmt: 'percent' },
      { label: 'Qty dibeli', value: sum(done, 'qty'), fmt: 'number' },
    ],
    waiting: waitingOf(all.filter(isWaiting), 'subtotal'),
    sheets: [
      {
        key: 'rekap',
        title: 'Rekap Vendor',
        note: 'Diskon = selisih cost terhadap nilai HET. Item tanpa HET tidak dihitung dalam diskon.',
        cols: [
          { key: 'vendor', label: 'Vendor' },
          { key: 'apr', label: 'APR', fmt: 'number', total: 'sum' },
          { key: 'qty', label: 'Qty', fmt: 'number', total: 'sum' },
          { key: 'nilai_het', label: 'Nilai HET', fmt: 'money', total: 'sum' },
          { key: 'cost', label: 'Total Cost', fmt: 'money', total: 'sum' },
          { key: 'diskon', label: 'Diskon %', fmt: 'percent', total: (rows) => pct(sum(rows, 'nilai_het') - sum(rows, 'cost_het'), sum(rows, 'nilai_het')) },
          { key: 'jual', label: 'Total Jual', fmt: 'money', total: 'sum' },
        ],
        rows: rekap,
      },
      {
        key: 'part',
        title: 'Per Part Number',
        note: 'Membandingkan cost pembelian terakhir dengan cost termurah pada periode yang dipilih.',
        cols: [
          { key: 'part_number', label: 'Part Number' },
          { key: 'description', label: 'Deskripsi' },
          { key: 'qty', label: 'Qty', fmt: 'number', total: 'sum' },
          { key: 'cost_akhir', label: 'Cost Terakhir', fmt: 'money' },
          { key: 'vendor_akhir', label: 'Vendor Terakhir' },
          { key: 'cost_termurah', label: 'Cost Termurah', fmt: 'money' },
          { key: 'vendor_termurah', label: 'Vendor Termurah' },
          { key: 'selisih', label: 'Selisih', fmt: 'money' },
        ],
        rows: parts,
      },
    ],
    detail: {
      key: 'rincian',
      title: 'Rincian',
      cols: [
        ...DOC_COLS,
        { key: 'vendor', label: 'Vendor' },
        { key: 'apr', label: 'Nomor APR' },
        { key: 'part_number', label: 'Part Number' },
        { key: 'description', label: 'Deskripsi' },
        { key: 'harga_het', label: 'HET', fmt: 'money' },
        { key: 'diskon', label: 'Diskon %', fmt: 'percent' },
        { key: 'cost', label: 'Cost', fmt: 'money' },
        { key: 'harga_jual', label: 'Harga Jual', fmt: 'money' },
        { key: 'qty', label: 'Qty', fmt: 'number', total: 'sum' },
        { key: 'subtotal', label: 'Subtotal Cost', fmt: 'money', total: 'sum' },
        { key: 'subtotal_jual', label: 'Subtotal Jual', fmt: 'money', total: 'sum' },
        STATUS_COL,
      ],
      rows: all,
    },
    attention: attentionSheet(attention),
  };
}

// ------------------------------------------------------------------ Fee Mediator
function mediator(data: ReportData, method: string): ReportResult {
  const all = join(data)
    .map((it): Row => ({
      ...it,
      mediator_id: it.doc.mediator_id,
      mediator: t(it.doc.nama_mediator) || '-',
      kategori: it.doc.nama_kategori || '-',
      metode: it.doc.payment_method || 'TRANSFER',
      transfer: it.doc.payment_method === 'CASH' ? 0 : n(it.nominal_fee),
      cash: it.doc.payment_method === 'CASH' ? n(it.nominal_fee) : 0,
    }))
    .filter((it) => !method || it.metode === method);
  const done = all.filter(isDone);
  const rekap = groupBy(done, (x) => t(x.mediator_id) || x.mediator.toUpperCase())
    .map((g) => ({
      mediator: g[0].mediator,
      unit: g.length,
      fee: sum(g, 'nominal_fee'),
      transfer: sum(g, 'transfer'),
      cash: sum(g, 'cash'),
      rata: ratio(sum(g, 'nominal_fee'), g.length),
    }))
    .sort((a, b) => b.fee - a.fee);

  const byDoc = groupBy(all, (x) => String(x.doc_id));
  // Rekening hanya dikirim server ke Finance & Super Admin
  const canSeeBank = data.docs.some((d) => 'bank_account_no' in d);
  const transfers = byDoc
    .filter((g) => isDone(g[0]) && g[0].metode !== 'CASH')
    .map((g) => ({
      doc_id: g[0].doc_id,
      no_dokumen: g[0].no_dokumen,
      tanggal_selesai: g[0].doc.finished_at,
      cabang_name: g[0].cabang_name,
      mediator: g[0].mediator,
      bank_name: g[0].doc.bank_name,
      bank_account_no: g[0].doc.bank_account_no,
      bank_account_name: g[0].doc.bank_account_name,
      nominal: sum(g, 'nominal_fee'),
    }));

  const attention: Row[] = [];
  for (const [x] of byDoc) {
    if (x.metode === 'CASH') attention.push(flag(x, 'Pembayaran cash', `${x.mediator}: ${t(x.doc.alasan_cash) || 'alasan tidak diisi'}`));
    else if (!n(x.doc.rekening_lengkap)) attention.push(flag(x, 'Rekening belum lengkap', x.mediator));
  }
  for (const g of groupBy(all.filter((x) => normPlat(x.plat_nomor)), (x) => normPlat(x.plat_nomor))) {
    if (g.length > 1) for (const x of g) attention.push(flag(x, 'Plat berulang', `${x.plat_nomor} muncul ${g.length} kali, invoice ${x.no_invoice}, mediator ${x.mediator}`));
  }

  const sheets: ReportSheet[] = [
    {
      key: 'rekap',
      title: 'Rekap Mediator',
      note: 'Selesai berarti sudah disetujui. Tanggal pembayaran belum dicatat di sistem.',
      cols: [
        { key: 'mediator', label: 'Mediator' },
        { key: 'unit', label: 'Unit', fmt: 'number', total: 'sum' },
        { key: 'fee', label: 'Total Fee', fmt: 'money', total: 'sum' },
        { key: 'transfer', label: 'Transfer', fmt: 'money', total: 'sum' },
        { key: 'cash', label: 'Cash', fmt: 'money', total: 'sum' },
        { key: 'rata', label: 'Rata-rata per Unit', fmt: 'money', total: (rows) => ratio(sum(rows, 'fee'), sum(rows, 'unit')) },
      ],
      rows: rekap,
    },
  ];
  if (canSeeBank && method !== 'CASH')
    sheets.push({
      key: 'transfer',
      title: 'Daftar Transfer',
      cols: [
        { key: 'no_dokumen', label: 'No. Pengajuan' },
        { key: 'tanggal_selesai', label: 'Tgl Disetujui', fmt: 'date' },
        { key: 'cabang_name', label: 'Cabang' },
        { key: 'mediator', label: 'Mediator' },
        { key: 'bank_name', label: 'Bank' },
        { key: 'bank_account_no', label: 'No. Rekening' },
        { key: 'bank_account_name', label: 'Pemilik Rekening' },
        { key: 'nominal', label: 'Nominal', fmt: 'money', total: 'sum' },
      ],
      rows: transfers,
    });

  return {
    kpis: [
      { label: 'Total fee', value: sum(done, 'nominal_fee'), fmt: 'money' },
      { label: 'Unit referensi', value: done.length, fmt: 'number' },
      { label: 'Dibayar cash', value: sum(done, 'cash'), fmt: 'money' },
      { label: 'Mediator', value: rekap.length, fmt: 'number' },
    ],
    waiting: waitingOf(all.filter(isWaiting), 'nominal_fee'),
    sheets,
    detail: {
      key: 'rincian',
      title: 'Rincian',
      cols: [
        ...DOC_COLS,
        { key: 'mediator', label: 'Mediator' },
        { key: 'kategori', label: 'Kategori Fee' },
        { key: 'plat_nomor', label: 'Plat Nomor' },
        { key: 'no_invoice', label: 'No. Invoice' },
        { key: 'metode', label: 'Pembayaran' },
        { key: 'nominal_fee', label: 'Nominal Fee', fmt: 'money', total: 'sum' },
        STATUS_COL,
      ],
      rows: all,
    },
    attention: attentionSheet(attention),
  };
}

// ------------------------------------------------------------------ Kegiatan Servis
/** Kolom ukuran kegiatan, dipakai di rekap kategori dan daftar kegiatan. Rasio hanya memakai kegiatan yang datanya terisi. */
const activityCols: ReportCol[] = [
  { key: 'ue_target', label: 'UE Target', fmt: 'number', total: 'sum' },
  { key: 'ue_aktual', label: 'UE Aktual', fmt: 'number', total: 'sum' },
  { key: 'rev_target', label: 'Revenue Target', fmt: 'money', total: 'sum' },
  { key: 'rev_aktual', label: 'Revenue Aktual', fmt: 'money', total: 'sum' },
  { key: 'capaian', label: 'Capaian %', fmt: 'percent', total: (rows) => pct(sum(rows, 'rev_aktual_bertarget'), sum(rows, 'rev_target')) },
  { key: 'biaya', label: 'Biaya', fmt: 'money', total: 'sum' },
  { key: 'laba', label: 'Laba Operasional', fmt: 'money', total: 'sum' },
  { key: 'biaya_ue', label: 'Biaya per UE', fmt: 'money', total: (rows) => ratio(sum(rows, 'biaya_ber_ue'), sum(rows, 'ue_aktual')) },
];
function measure(ds: Row[]) {
  const rev = (d: Row) => n(d.pendapatan_jasa) + n(d.pendapatan_part);
  const m = {
    ue_target: sum(ds, 'target_unit_entry'),
    ue_aktual: sum(ds, 'actual_unit_entry'),
    rev_target: sum(ds, 'target_revenue'),
    rev_aktual: sum(ds, rev),
    rev_aktual_bertarget: sum(ds.filter((d) => n(d.target_revenue) > 0), rev),
    biaya: sum(ds, 'total_pengeluaran'),
    biaya_ber_ue: sum(ds.filter((d) => n(d.actual_unit_entry) > 0), 'total_pengeluaran'),
  };
  return { ...m, capaian: pct(m.rev_aktual_bertarget, m.rev_target), biaya_ue: ratio(m.biaya_ber_ue, m.ue_aktual), laba: r2(m.rev_aktual - m.biaya) };
}

function serviceActivity(data: ReportData, kategori: string): ReportResult {
  const docs = data.docs.filter((d) => (isDone(d) || isWaiting(d)) && (!kategori || d.kategori_kegiatan === kategori));
  const done = docs.filter(isDone);
  const rekap = groupBy(done, (d) => t(d.kategori_kegiatan) || 'LAINNYA')
    .map((g) => ({ kategori: t(g[0].kategori_kegiatan) || 'LAINNYA', jumlah: g.length, ...measure(g) }))
    .sort((a, b) => b.rev_aktual - a.rev_aktual);
  const total = measure(done);

  const attention: Row[] = [];
  for (const d of docs) {
    const x = measure([d]);
    const kosong = [
      !x.ue_target && 'target unit',
      !x.rev_target && 'target revenue',
      !x.ue_aktual && 'actual unit',
      !x.rev_aktual && 'pendapatan',
    ].filter(Boolean);
    if (kosong.length) attention.push(flag(d, 'Data belum lengkap', `${d.nama_kegiatan}: ${kosong.join(', ')} belum diisi`));
    if (x.capaian !== null && x.rev_aktual > 0 && x.capaian < MIN_CAPAIAN)
      attention.push(flag(d, `Capaian di bawah ${MIN_CAPAIAN}%`, `${d.nama_kegiatan}: ${x.capaian.toLocaleString('id-ID')}% dari target ${rp(x.rev_target)}`));
    if (x.laba < 0) attention.push(flag(d, 'Laba negatif', `${d.nama_kegiatan}: ${rp(x.laba)}`));
  }

  const ids = new Set(docs.map((d) => d.id));
  const biaya = join(data)
    .filter((x) => ids.has(x.doc_id))
    .map((x) => ({ ...x, nama_kegiatan: x.doc.nama_kegiatan }));
  return {
    kpis: [
      { label: 'Revenue aktual', value: total.rev_aktual, fmt: 'money' },
      { label: 'Capaian target', value: total.capaian, fmt: 'percent' },
      { label: 'Total biaya', value: total.biaya, fmt: 'money' },
      { label: 'Laba operasional', value: total.laba, fmt: 'money' },
    ],
    waiting: { docs: docs.filter(isWaiting).length, total: sum(docs.filter(isWaiting), 'total_pengeluaran') },
    sheets: [
      {
        key: 'rekap',
        title: 'Rekap Kategori',
        note: 'Laba operasional = pendapatan dikurangi biaya kegiatan, belum dikurangi harga pokok part. Capaian dan Biaya per UE hanya memakai kegiatan yang target atau unitnya terisi.',
        cols: [{ key: 'kategori', label: 'Kategori Kegiatan' }, { key: 'jumlah', label: 'Kegiatan', fmt: 'number', total: 'sum' }, ...activityCols],
        rows: rekap,
      },
      {
        key: 'kegiatan',
        title: 'Per Kegiatan',
        cols: [
          { key: 'nama_kegiatan', label: 'Kegiatan' },
          ...DOC_COLS,
          { key: 'nama_pic', label: 'PIC', hidden: true },
          { key: 'lokasi_kegiatan', label: 'Lokasi', hidden: true },
          { key: 'nama_instansi_mitra', label: 'Instansi Mitra', hidden: true },
          ...activityCols,
        ],
        rows: done.map((d) => ({ ...d, doc_id: d.id, tanggal: d.tanggal_dokumen, ...measure([d]) })),
      },
    ],
    detail: {
      key: 'rincian',
      title: 'Rincian Biaya',
      cols: [
        ...DOC_COLS,
        { key: 'nama_kegiatan', label: 'Kegiatan' },
        { key: 'keterangan', label: 'Keterangan Biaya' },
        { key: 'nama_kategori', label: 'Kategori' },
        { key: 'no_akun', label: 'No. Akun' },
        { key: 'qty', label: 'Qty', fmt: 'number' },
        { key: 'harga', label: 'Harga', fmt: 'money' },
        { key: 'subtotal', label: 'Subtotal', fmt: 'money', total: 'sum' },
        STATUS_COL,
      ],
      rows: biaya,
    },
    attention: attentionSheet(attention),
  };
}

/** `extra` = filter khas modul: vendor (Spare Part), metode pembayaran (Fee Mediator), kategori kegiatan (Kegiatan Servis). */
export function buildReport(module: ReportModule, data: ReportData, extra = ''): ReportResult {
  if (module === 'sparepart') return sparepart(data, extra);
  if (module === 'mediator') return mediator(data, extra);
  return serviceActivity(data, extra);
}

/** Baris total sebuah sheet (key kolom -> nilai). */
export function sheetTotals(s: ReportSheet): Row {
  const out: Row = {};
  for (const c of s.cols) if (c.total) out[c.key] = c.total === 'sum' ? sum(s.rows, c.key) : c.total(s.rows);
  return out;
}

/**
 * Periode pembanding: bulan penuh -> bulan sebelumnya, tahun penuh -> tahun sebelumnya,
 * selain itu rentang dengan jumlah hari yang sama tepat sebelumnya. null bila rentang tidak lengkap.
 */
export function previousRange(from?: string, to?: string): { from: string; to: string } | null {
  if (!from || !to || from > to) return null;
  const d = (s: string) => new Date(`${s}T00:00:00Z`);
  const iso = (x: Date) => x.toISOString().slice(0, 10);
  const a = d(from);
  const b = d(to);
  const y = a.getUTCFullYear();
  const m = a.getUTCMonth();
  const day = 86400000;
  if (from.endsWith('-01-01') && to === `${y}-12-31`) return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
  if (a.getUTCDate() === 1 && iso(new Date(Date.UTC(y, m + 1, 0))) === to) return { from: iso(new Date(Date.UTC(y, m - 1, 1))), to: iso(new Date(Date.UTC(y, m, 0))) };
  const len = Math.round((b.getTime() - a.getTime()) / day) + 1;
  return { from: iso(new Date(a.getTime() - len * day)), to: iso(new Date(a.getTime() - day)) };
}
