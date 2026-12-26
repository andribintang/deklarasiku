// Laporan per modul: perhitungan rekap, rincian, dan "Perlu Perhatian" (fungsi murni, tanpa akses database).
// Aturan total: hanya pengajuan berstatus Selesai (FINISH) dan item yang disetujui. Yang masih proses
// ditampilkan terpisah, yang ditolak tidak dihitung.
import { promoEnded, todayWIB, type ModuleKey } from './config.js';

export type ReportModule = Extract<ModuleKey, 'workshop' | 'third_party' | 'sparepart' | 'mediator' | 'service_activity' | 'cancel_invoice' | 'sparepart_stock' | 'promo'>;
export const REPORT_MODULES: ReportModule[] = ['workshop', 'third_party', 'sparepart', 'mediator', 'service_activity', 'cancel_invoice', 'sparepart_stock', 'promo'];

/** Capaian revenue kegiatan servis di bawah angka ini (%) masuk Perlu Perhatian */
export const MIN_CAPAIAN = 80;
/** Kategori pengeluaran bengkel yang naik lebih dari angka ini (%) dibanding periode sebelumnya masuk Perlu Perhatian */
export const MAX_KENAIKAN = 25;

export type Row = Record<string, any>;
/** duration = lama dalam jam; month = tanggal apa pun di bulan itu */
export type Fmt = 'text' | 'money' | 'number' | 'percent' | 'date' | 'month' | 'duration';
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

/** Promo yang berakhir dalam jumlah hari ini masuk Perlu Perhatian */
export const PROMO_SEGERA_BERAKHIR = 7;

/** Baris yang ikut dihitung ke total laporan. Tanpa filter status (ALL) hanya pengajuan Selesai. */
export const countsInTotal = (row: Row, statusFilter = 'ALL') => statusFilter !== 'ALL' || row.status === 'FINISH';

export const n = (v: unknown) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};
export const t = (v: unknown) => String(v ?? '').trim();
export const r2 = (x: number) => Math.round(x * 100) / 100;
export const sum = (rows: Row[], f: string | ((r: Row) => unknown)) => r2(rows.reduce((s, r) => s + n(typeof f === 'string' ? r[f] : f(r)), 0));
export const pct = (a: number, b: number) => (b ? r2((a / b) * 100) : null);
export const ratio = (a: number, b: number) => (b ? r2(a / b) : null);
export const isWaiting = (r: Row) => String(r.status).startsWith('WAITING');
export const isDone = (r: Row) => r.status === 'FINISH';
const normPlat = (v: unknown) => t(v).toUpperCase().replace(/[^A-Z0-9]/g, '');

export function groupBy(rows: Row[], key: (r: Row) => string): Row[][] {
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

export const DOC_COLS: ReportCol[] = [
  { key: 'tanggal', label: 'Tanggal', fmt: 'date' },
  { key: 'no_dokumen', label: 'No. Pengajuan' },
  { key: 'cabang_name', label: 'Cabang' },
];
export const STATUS_COL: ReportCol = { key: 'status', label: 'Status' };
const ATTENTION_COLS: ReportCol[] = [{ key: 'masalah', label: 'Masalah' }, { key: 'keterangan', label: 'Keterangan' }, ...DOC_COLS, STATUS_COL];

export const attentionSheet = (rows: Row[]): ReportSheet => ({ key: 'attention', title: 'Perlu Perhatian', cols: ATTENTION_COLS, rows });
export const flag = (r: Row, masalah: string, keterangan: string): Row => ({
  doc_id: r.doc_id ?? r.id,
  module: r.module,
  no_dokumen: r.no_dokumen,
  tanggal: r.tanggal ?? r.tanggal_dokumen,
  cabang_name: r.cabang_name,
  status: r.status,
  status_label: r.status_label,
  masalah,
  keterangan,
});
export const rp = (v: unknown) => `Rp ${n(v).toLocaleString('id-ID', { maximumFractionDigits: 2 })}`;
const docCount = (rows: Row[]) => new Set(rows.map((r) => r.doc_id)).size;
const waitingOf = (rows: Row[], f: string) => ({ docs: docCount(rows), total: sum(rows, f) });

// ------------------------------------------------------------------ Pengeluaran Bengkel
const kategoriOf = (it: Row) => t(it.nama_kategori) || '(Tanpa kategori)';
const uniqueSorted = (xs: string[]) => [...new Set(xs)].sort((a, b) => a.localeCompare(b));

export const workshopCategories = (data: ReportData) => uniqueSorted(join(data).map(kategoriOf));

function workshop(data: ReportData, kategori: string, before: ReportData | null): ReportResult {
  const prep = (d: ReportData) =>
    join(d)
      .map((it): Row => ({ ...it, kategori: kategoriOf(it) }))
      .filter((it) => !kategori || it.kategori === kategori);
  const all = prep(data);
  const done = all.filter(isDone);
  const old = before ? prep(before).filter(isDone) : [];
  const total = sum(done, 'subtotal');

  const kiniSet = new Set(done);
  const rekap = groupBy([...done, ...old], (x) => x.kategori)
    .map((g) => {
      const cur = g.filter((x) => kiniSet.has(x));
      const kini = sum(cur, 'subtotal');
      const lalu = sum(g, 'subtotal') - kini;
      return { no_akun: t(g[0].no_akun), kategori: g[0].kategori, item: cur.length, kini, lalu: r2(lalu), selisih: r2(kini - lalu), porsi: pct(kini, total) };
    })
    .sort((a, b) => b.kini - a.kini || b.lalu - a.lalu);

  // Satu kolom per kategori, satu baris per cabang
  const kategoris = rekap.filter((r) => r.item).map((r) => r.kategori);
  const perCabang = groupBy(done, (x) => t(x.cabang_name))
    .map((g) => ({
      cabang_name: g[0].cabang_name,
      ...Object.fromEntries(kategoris.map((k, i) => [`k${i}`, sum(g.filter((x) => x.kategori === k), 'subtotal')])),
      total: sum(g, 'subtotal'),
    }))
    .sort((a, b) => b.total - a.total);

  const attention: Row[] = [];
  for (const r of rekap) {
    const naik = r.lalu > 0 ? pct(r.selisih, r.lalu)! : 0;
    if (naik > MAX_KENAIKAN) attention.push({ masalah: `Kategori naik lebih dari ${MAX_KENAIKAN}%`, keterangan: `${r.kategori}: ${rp(r.lalu)} menjadi ${rp(r.kini)} (naik ${naik.toLocaleString('id-ID', { maximumFractionDigits: 1 })}%)` });
  }
  const itemKey = (x: Row) => [x.doc.cabang_id, t(x.tanggal_transaksi).slice(0, 10), t(x.item_keterangan).toUpperCase().replace(/\s+/g, ' ')].join('|');
  for (const g of groupBy(all, itemKey)) {
    const docs = groupBy(g, (x) => String(x.doc_id)).map(([x]) => x);
    if (docs.length > 1) for (const x of docs) attention.push(flag(x, 'Item sama di beberapa pengajuan', `${x.item_keterangan} ${rp(x.subtotal)}, juga di ${docs.filter((y) => y !== x).map((y) => y.no_dokumen).join(', ')}`));
  }

  const banding: ReportCol[] = before
    ? [{ key: 'lalu', label: 'Periode Sebelumnya', fmt: 'money', total: 'sum' }, { key: 'selisih', label: 'Selisih', fmt: 'money', total: 'sum' }]
    : [];
  return {
    kpis: [
      { label: 'Total pengeluaran', value: total, fmt: 'money' },
      { label: 'Pengajuan', value: docCount(done), fmt: 'number' },
      { label: 'Item', value: done.length, fmt: 'number' },
      { label: 'Rata-rata per pengajuan', value: ratio(total, docCount(done)), fmt: 'money' },
    ],
    waiting: waitingOf(all.filter(isWaiting), 'subtotal'),
    sheets: [
      {
        key: 'rekap',
        title: 'Rekap Kategori',
        cols: [
          { key: 'kategori', label: 'Kategori' },
          { key: 'no_akun', label: 'No. Akun' },
          { key: 'item', label: 'Item', fmt: 'number', total: 'sum' },
          { key: 'kini', label: 'Periode Ini', fmt: 'money', total: 'sum' },
          ...banding,
          { key: 'porsi', label: 'Porsi %', fmt: 'percent', total: (rows) => pct(sum(rows, 'kini'), total) },
        ],
        rows: rekap,
      },
      {
        key: 'cabang',
        title: 'Per Cabang',
        cols: [
          { key: 'cabang_name', label: 'Cabang' },
          { key: 'total', label: 'Total', fmt: 'money', total: 'sum' },
          ...kategoris.map((k, i): ReportCol => ({ key: `k${i}`, label: k, fmt: 'money', total: 'sum' })),
        ],
        rows: perCabang,
      },
    ],
    detail: {
      key: 'rincian',
      title: 'Rincian',
      cols: [
        ...DOC_COLS,
        { key: 'tanggal_transaksi', label: 'Tgl Transaksi', fmt: 'date' },
        { key: 'item_keterangan', label: 'Item' },
        { key: 'kategori', label: 'Kategori' },
        { key: 'no_akun', label: 'No. Akun' },
        { key: 'qty', label: 'Qty', fmt: 'number' },
        { key: 'harga', label: 'Harga', fmt: 'money' },
        { key: 'subtotal', label: 'Subtotal', fmt: 'money', total: 'sum' },
        { key: 'catatan', label: 'Catatan', hidden: true },
        STATUS_COL,
      ],
      rows: all,
    },
    attention: attentionSheet(attention),
  };
}

// ------------------------------------------------------------------ Jasa Pihak Ke-3
const jasaVendor = (it: Row) => (t(it.nama_vendor) || '(Tanpa vendor)').toUpperCase().replace(/\s+/g, ' ');

export const thirdPartyVendors = (data: ReportData) => uniqueSorted(join(data).map(jasaVendor));

function thirdParty(data: ReportData, vendor: string): ReportResult {
  const all = join(data)
    .map((it): Row => {
      // Item tanpa harga jual tidak ikut dihitung dalam margin
      const berjual = n(it.subtotal_jual) > 0;
      const margin = berjual ? r2(n(it.subtotal_jual) - n(it.subtotal_beli)) : null;
      return { ...it, vendor: jasaVendor(it), margin, margin_persen: berjual ? pct(margin!, n(it.subtotal_jual)) : null };
    })
    .filter((it) => !vendor || it.vendor === vendor);
  const done = all.filter(isDone);
  const measureJasa = (rows: Row[]) => {
    const jual = sum(rows, 'subtotal_jual');
    const margin = sum(rows, 'margin');
    return { pekerjaan: rows.length, beli: sum(rows, 'subtotal_beli'), jual, margin, margin_persen: pct(margin, jual) };
  };
  const rekap = groupBy(done, (x) => x.vendor)
    .map((g) => ({ vendor: g[0].vendor, ...measureJasa(g) }))
    .sort((a, b) => b.beli - a.beli);
  const total = measureJasa(done);

  const attention: Row[] = [];
  for (const x of all) {
    if (x.margin === null) attention.push(flag(x, 'Harga jual kosong', `${x.item_pekerjaan}, vendor ${x.vendor}, beli ${rp(x.subtotal_beli)}`));
    else if (x.margin < 0) attention.push(flag(x, 'Harga jual di bawah harga beli', `${x.item_pekerjaan}: jual ${rp(x.subtotal_jual)}, beli ${rp(x.subtotal_beli)}`));
    if (!t(x.no_work_order)) attention.push(flag(x, 'No. WO kosong', `${x.item_pekerjaan}, vendor ${x.vendor}`));
  }

  return {
    kpis: [
      { label: 'Total beli', value: total.beli, fmt: 'money' },
      { label: 'Total jual', value: total.jual, fmt: 'money' },
      { label: 'Margin', value: total.margin, fmt: 'money' },
      { label: 'Margin %', value: total.margin_persen, fmt: 'percent' },
    ],
    waiting: waitingOf(all.filter(isWaiting), 'subtotal_beli'),
    sheets: [
      {
        key: 'rekap',
        title: 'Rekap Vendor',
        note: 'Margin % dihitung dari harga jual. Item tanpa harga jual masuk Total Beli, tetapi tidak dihitung dalam margin.',
        cols: [
          { key: 'vendor', label: 'Vendor' },
          { key: 'pekerjaan', label: 'Pekerjaan', fmt: 'number', total: 'sum' },
          { key: 'beli', label: 'Total Beli', fmt: 'money', total: 'sum' },
          { key: 'jual', label: 'Total Jual', fmt: 'money', total: 'sum' },
          { key: 'margin', label: 'Margin', fmt: 'money', total: 'sum' },
          { key: 'margin_persen', label: 'Margin %', fmt: 'percent', total: (rows) => pct(sum(rows, 'margin'), sum(rows, 'jual')) },
        ],
        rows: rekap,
      },
    ],
    detail: {
      key: 'rincian',
      title: 'Rincian',
      cols: [
        ...DOC_COLS,
        { key: 'tanggal_transaksi', label: 'Tgl Transaksi', fmt: 'date' },
        { key: 'no_work_order', label: 'No. WO' },
        { key: 'no_polisi', label: 'No. Polisi' },
        { key: 'item_pekerjaan', label: 'Pekerjaan' },
        { key: 'vendor', label: 'Vendor' },
        { key: 'subtotal_beli', label: 'Beli', fmt: 'money', total: 'sum' },
        { key: 'subtotal_jual', label: 'Jual', fmt: 'money', total: 'sum' },
        { key: 'margin', label: 'Margin', fmt: 'money', total: 'sum' },
        { key: 'margin_persen', label: 'Margin %', fmt: 'percent', total: (rows) => pct(sum(rows, 'margin'), sum(rows, 'subtotal_jual')) },
        STATUS_COL,
      ],
      rows: all,
    },
    attention: attentionSheet(attention),
  };
}

// ------------------------------------------------------------------ Cancel Invoice
const alasanOf = (d: Row) => (t(d.alasan_cancel) || '(Tanpa alasan)').toUpperCase().replace(/\s+/g, ' ');

export const cancelReasons = (data: ReportData) => uniqueSorted(data.docs.map(alasanOf));

function cancelInvoice(data: ReportData, alasan: string): ReportResult {
  const all = data.docs
    .filter((d) => isDone(d) || isWaiting(d))
    .map((d): Row => ({ ...d, doc_id: d.id, tanggal: d.tanggal_dokumen, alasan: alasanOf(d) }))
    .filter((d) => !alasan || d.alasan === alasan);
  const done = all.filter(isDone);
  const nominal = sum(done, 'amount');
  const diganti = (rows: Row[]) => rows.filter((d) => t(d.no_invoice_pengganti)).length;
  const ukur = (g: Row[]) => ({ jumlah: g.length, nominal: sum(g, 'amount'), porsi: pct(sum(g, 'amount'), nominal), sudah: diganti(g), belum: g.length - diganti(g) });
  const cols: ReportCol[] = [
    { key: 'jumlah', label: 'Jumlah', fmt: 'number', total: 'sum' },
    { key: 'nominal', label: 'Nominal', fmt: 'money', total: 'sum' },
    { key: 'porsi', label: 'Porsi Nominal %', fmt: 'percent', total: (rows) => pct(sum(rows, 'nominal'), nominal) },
    { key: 'sudah', label: 'Sudah Diganti', fmt: 'number', total: 'sum' },
    { key: 'belum', label: 'Belum Diganti', fmt: 'number', total: 'sum' },
  ];
  const urut = (a: Row, b: Row) => b.nominal - a.nominal || b.jumlah - a.jumlah;

  return {
    kpis: [
      { label: 'Invoice dibatalkan', value: done.length, fmt: 'number' },
      { label: 'Nominal dibatalkan', value: nominal, fmt: 'money' },
      { label: 'Belum ada pengganti', value: done.length - diganti(done), fmt: 'number' },
      { label: 'Rata-rata per invoice', value: ratio(nominal, done.length), fmt: 'money' },
    ],
    waiting: waitingOf(all.filter(isWaiting), 'amount'),
    sheets: [
      {
        key: 'rekap',
        title: 'Rekap Alasan',
        cols: [{ key: 'alasan', label: 'Alasan' }, ...cols],
        rows: groupBy(done, (d) => d.alasan).map((g) => ({ alasan: g[0].alasan, ...ukur(g) })).sort(urut),
      },
      {
        key: 'pengaju',
        title: 'Per Cabang & Pengaju',
        cols: [{ key: 'cabang_name', label: 'Cabang' }, { key: 'nama_admin', label: 'Pengaju' }, ...cols],
        rows: groupBy(done, (d) => `${d.cabang_id}|${t(d.nama_admin).toUpperCase()}`).map((g) => ({ cabang_name: g[0].cabang_name, nama_admin: g[0].nama_admin, ...ukur(g) })).sort(urut),
      },
    ],
    detail: {
      key: 'rincian',
      title: 'Rincian',
      cols: [
        { key: 'no_dokumen', label: 'No. Pengajuan' },
        { key: 'cabang_name', label: 'Cabang' },
        { key: 'tanggal', label: 'Tgl Invoice', fmt: 'date' },
        { key: 'finished_at', label: 'Tgl Selesai', fmt: 'date' },
        { key: 'no_invoice', label: 'No. Invoice' },
        { key: 'no_invoice_2', label: 'No. Invoice 2', hidden: true },
        { key: 'no_invoice_pengganti', label: 'No. Invoice Pengganti' },
        { key: 'no_work_order', label: 'No. WO' },
        { key: 'nama_konsumen', label: 'Konsumen' },
        { key: 'no_polisi', label: 'No. Polisi' },
        { key: 'alasan', label: 'Alasan' },
        { key: 'nama_admin', label: 'Pengaju' },
        { key: 'amount', label: 'Nominal', fmt: 'money', total: 'sum' },
        STATUS_COL,
      ],
      rows: all,
    },
    attention: attentionSheet(done.filter((d) => !t(d.no_invoice_pengganti)).map((d) => flag(d, 'Belum ada invoice pengganti', `Invoice ${d.no_invoice}, ${rp(d.amount)}, diajukan ${d.nama_admin}`))),
  };
}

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
      tanggal_bayar: it.doc.tanggal_bayar,
      dibayar: it.doc.tanggal_bayar ? n(it.nominal_fee) : 0,
      belum: it.doc.tanggal_bayar ? 0 : n(it.nominal_fee),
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
      dibayar: sum(g, 'dibayar'),
      belum: sum(g, 'belum'),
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
      tanggal_bayar: g[0].tanggal_bayar,
    }));
  const belumDibayar = byDoc
    .filter((g) => isDone(g[0]) && !g[0].tanggal_bayar)
    .map((g): Row => ({
      doc_id: g[0].doc_id,
      no_dokumen: g[0].no_dokumen,
      cabang_name: g[0].cabang_name,
      mediator: g[0].mediator,
      metode: g[0].metode,
      tanggal_selesai: g[0].doc.finished_at,
      umur: g[0].doc.finished_at ? daysBetween(d10(g[0].doc.finished_at), todayWIB()) : null,
      nominal: sum(g, 'nominal_fee'),
    }))
    .sort((a, b) => n(b.umur) - n(a.umur));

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
      note: 'Sudah atau belum dibayar mengikuti isian Tanggal Bayar di detail pengajuan.',
      cols: [
        { key: 'mediator', label: 'Mediator' },
        { key: 'unit', label: 'Unit', fmt: 'number', total: 'sum' },
        { key: 'fee', label: 'Total Fee', fmt: 'money', total: 'sum' },
        { key: 'transfer', label: 'Transfer', fmt: 'money', total: 'sum' },
        { key: 'cash', label: 'Cash', fmt: 'money', total: 'sum' },
        { key: 'dibayar', label: 'Sudah Dibayar', fmt: 'money', total: 'sum' },
        { key: 'belum', label: 'Belum Dibayar', fmt: 'money', total: 'sum' },
        { key: 'rata', label: 'Rata-rata per Unit', fmt: 'money', total: (rows) => ratio(sum(rows, 'fee'), sum(rows, 'unit')) },
      ],
      rows: rekap,
    },
    {
      key: 'belum',
      title: 'Belum Dibayar',
      cols: [
        { key: 'no_dokumen', label: 'No. Pengajuan' },
        { key: 'cabang_name', label: 'Cabang' },
        { key: 'mediator', label: 'Mediator' },
        { key: 'metode', label: 'Pembayaran' },
        { key: 'tanggal_selesai', label: 'Tgl Disetujui', fmt: 'date' },
        { key: 'umur', label: 'Umur (Hari)', fmt: 'number' },
        { key: 'nominal', label: 'Nominal', fmt: 'money', total: 'sum' },
      ],
      rows: belumDibayar,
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
        { key: 'tanggal_bayar', label: 'Tanggal Bayar', fmt: 'date' },
      ],
      rows: transfers,
    });

  return {
    kpis: [
      { label: 'Total fee', value: sum(done, 'nominal_fee'), fmt: 'money' },
      { label: 'Unit referensi', value: done.length, fmt: 'number' },
      { label: 'Sudah dibayar', value: sum(done, 'dibayar'), fmt: 'money' },
      { label: 'Belum dibayar', value: sum(done, 'belum'), fmt: 'money' },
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
        { key: 'tanggal_bayar', label: 'Tanggal Bayar', fmt: 'date' },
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

// ------------------------------------------------------------------ Input Stok Spare Part
/** Selisih hari antara dua tanggal YYYY-MM-DD */
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const d10 = (v: unknown) => t(v).slice(0, 10);

function sparepartStock(data: ReportData, sumber: string): ReportResult {
  const all = join(data)
    .map((it): Row => ({
      ...it,
      sumber: t(it.doc.sumber_barang) || '-',
      keterangan_sumber: it.doc.sumber_lainnya,
      gr: t(it.doc.no_good_received),
      total_beli: r2(n(it.qty) * n(it.harga_beli)),
    }))
    .filter((it) => !sumber || it.sumber === sumber);
  const done = all.filter(isDone);
  const docsOf = (rows: Row[]) => groupBy(rows, (x) => String(x.doc_id)).map(([x]) => x);
  const ukur = (rows: Row[]) => {
    const ds = docsOf(rows);
    const sudah = ds.filter((x) => x.gr).length;
    return { dokumen: ds.length, qty: sum(rows, 'qty'), beli: sum(rows, 'total_beli'), jual: sum(rows, 'subtotal'), sudah, belum: ds.length - sudah };
  };
  const total = ukur(done);
  const cols: ReportCol[] = [
    { key: 'dokumen', label: 'Dokumen', fmt: 'number', total: 'sum' },
    { key: 'qty', label: 'Qty', fmt: 'number', total: 'sum' },
    { key: 'beli', label: 'Total Beli', fmt: 'money', total: 'sum' },
    { key: 'jual', label: 'Total Jual', fmt: 'money', total: 'sum' },
    { key: 'sudah', label: 'Sudah GR', fmt: 'number', total: 'sum' },
    { key: 'belum', label: 'Belum GR', fmt: 'number', total: 'sum' },
  ];
  const note = 'GR = No. Good Received. Total Beli hanya menghitung item yang harga belinya terisi.';

  const attention: Row[] = [];
  for (const x of docsOf(done).filter((d) => !d.gr)) {
    const selesai = d10(x.doc.finished_at);
    attention.push(flag(x, 'No. Good Received belum diisi', `${x.sumber}${selesai ? `, sudah ${daysBetween(selesai, todayWIB())} hari sejak disetujui` : ''}`));
  }
  for (const x of all.filter((i) => !n(i.harga_beli))) attention.push(flag(x, 'Harga beli kosong', `${x.part_number} ${t(x.description)}`));

  return {
    kpis: [
      { label: 'Qty masuk', value: total.qty, fmt: 'number' },
      { label: 'Total jual', value: total.jual, fmt: 'money' },
      { label: 'Dokumen', value: total.dokumen, fmt: 'number' },
      { label: 'Belum ada GR', value: total.belum, fmt: 'number' },
    ],
    waiting: waitingOf(all.filter(isWaiting), 'subtotal'),
    sheets: [
      {
        key: 'rekap',
        title: 'Rekap Sumber',
        note,
        cols: [{ key: 'sumber', label: 'Sumber Barang' }, ...cols],
        rows: groupBy(done, (x) => x.sumber).map((g) => ({ sumber: g[0].sumber, ...ukur(g) })).sort((a, b) => b.jual - a.jual),
      },
      {
        key: 'cabang',
        title: 'Per Cabang',
        note,
        cols: [{ key: 'cabang_name', label: 'Cabang' }, ...cols],
        rows: groupBy(done, (x) => t(x.cabang_name)).map((g) => ({ cabang_name: g[0].cabang_name, ...ukur(g) })).sort((a, b) => b.jual - a.jual),
      },
    ],
    detail: {
      key: 'rincian',
      title: 'Rincian',
      cols: [
        ...DOC_COLS,
        { key: 'sumber', label: 'Sumber Barang' },
        { key: 'keterangan_sumber', label: 'Sumber Lainnya', hidden: true },
        { key: 'gr', label: 'No. Good Received' },
        { key: 'part_number', label: 'Part Number' },
        { key: 'description', label: 'Deskripsi' },
        { key: 'qty', label: 'Qty', fmt: 'number', total: 'sum' },
        { key: 'harga_beli', label: 'Harga Beli', fmt: 'money' },
        { key: 'harga_jual', label: 'Harga Jual', fmt: 'money' },
        { key: 'subtotal', label: 'Sub Total', fmt: 'money', total: 'sum' },
        STATUS_COL,
      ],
      rows: all,
    },
    attention: attentionSheet(attention),
  };
}

// ------------------------------------------------------------------ Promo Bengkel
export const KONDISI_PROMO = ['Akan Datang', 'Berjalan', 'Berakhir'];
const kondisiPromo = (d: Row) => (d10(d.berlaku_mulai) > todayWIB() ? 'Akan Datang' : d10(d.berlaku_selesai) < todayWIB() ? 'Berakhir' : 'Berjalan');

function promo(data: ReportData, kondisi: string): ReportResult {
  const docs = data.docs
    .filter((d) => isDone(d) || isWaiting(d))
    .map((d): Row => {
      const terisi = t(d.actual_ue) !== '';
      return {
        ...d,
        doc_id: d.id,
        tanggal: d.tanggal_dokumen,
        kondisi: kondisiPromo(d),
        aktual: terisi ? n(d.actual_ue) : null,
        // Capaian hanya membandingkan promo yang Actual UE-nya sudah diisi
        target_terisi: terisi ? n(d.target_ue) : 0,
        capaian: terisi ? pct(n(d.actual_ue), n(d.target_ue)) : null,
      };
    })
    .filter((d) => !kondisi || d.kondisi === kondisi);
  const done = docs.filter(isDone);
  const capaian = (rows: Row[]) => pct(sum(rows, 'aktual'), sum(rows, 'target_terisi'));
  const ukuranCols: ReportCol[] = [
    { key: 'target_ue', label: 'Target UE', fmt: 'number', total: 'sum' },
    { key: 'aktual', label: 'Actual UE', fmt: 'number', total: 'sum' },
    { key: 'capaian', label: 'Capaian %', fmt: 'percent', total: capaian },
    { key: 'total_estimasi_biaya', label: 'Estimasi Biaya', fmt: 'money', total: 'sum' },
  ];
  const note = 'Capaian hanya menghitung promo yang Actual UE-nya sudah diisi.';

  const byId = new Map(docs.map((d) => [d.id, d]));
  const items = join(data)
    .filter((x) => byId.has(x.doc_id))
    .map((x): Row => ({ ...x, nama_promo: x.doc.nama_promo, berlaku_mulai: x.doc.berlaku_mulai, berlaku_selesai: x.doc.berlaku_selesai, metode: x.doc.metode_sosialisasi }));

  const attention: Row[] = [];
  for (const d of done) {
    if (promoEnded(d) && d.aktual === null) attention.push(flag(d, 'Actual UE belum diisi', `${d.nama_promo}, berakhir ${daysBetween(d10(d.berlaku_selesai), todayWIB())} hari lalu`));
    const sisa = daysBetween(todayWIB(), d10(d.berlaku_selesai));
    if (d.kondisi === 'Berjalan' && sisa <= PROMO_SEGERA_BERAKHIR) attention.push(flag(d, 'Segera berakhir', `${d.nama_promo}, ${sisa ? `${sisa} hari lagi` : 'hari terakhir'}`));
  }
  for (const g of groupBy(items, (x) => `${x.doc.cabang_id}|${t(x.part_number).toUpperCase().replace(/\s+/g, '')}`)) {
    for (const x of g) {
      const lain = g.filter((y) => y.doc_id !== x.doc_id && d10(y.berlaku_mulai) <= d10(x.berlaku_selesai) && d10(y.berlaku_selesai) >= d10(x.berlaku_mulai));
      if (lain.length) attention.push(flag(x, 'Part sama di promo bersamaan', `${x.part_number} di ${x.nama_promo}, juga di ${lain.map((y) => y.no_dokumen).join(', ')}`));
    }
  }

  return {
    kpis: [
      { label: 'Promo', value: done.length, fmt: 'number' },
      { label: 'Estimasi biaya', value: sum(done, 'total_estimasi_biaya'), fmt: 'money' },
      { label: 'Actual UE', value: sum(done, 'aktual'), fmt: 'number' },
      { label: 'Capaian target', value: capaian(done), fmt: 'percent' },
    ],
    waiting: waitingOf(docs.filter(isWaiting), 'total_estimasi_biaya'),
    sheets: [
      {
        key: 'rekap',
        title: 'Rekap Promo',
        note,
        cols: [
          { key: 'nama_promo', label: 'Promo' },
          { key: 'cabang_name', label: 'Cabang' },
          { key: 'berlaku_mulai', label: 'Mulai', fmt: 'date' },
          { key: 'berlaku_selesai', label: 'Berakhir', fmt: 'date' },
          { key: 'kondisi', label: 'Kondisi' },
          ...ukuranCols,
        ],
        rows: [...done].sort((a, b) => d10(b.berlaku_selesai).localeCompare(d10(a.berlaku_selesai))),
      },
      {
        key: 'cabang',
        title: 'Per Cabang',
        note,
        cols: [{ key: 'cabang_name', label: 'Cabang' }, { key: 'jumlah', label: 'Promo', fmt: 'number', total: 'sum' }, ...ukuranCols],
        rows: groupBy(done, (d) => t(d.cabang_name))
          .map((g) => ({
            cabang_name: g[0].cabang_name,
            jumlah: g.length,
            target_ue: sum(g, 'target_ue'),
            aktual: g.some((d) => d.aktual !== null) ? sum(g, 'aktual') : null,
            target_terisi: sum(g, 'target_terisi'),
            capaian: capaian(g),
            total_estimasi_biaya: sum(g, 'total_estimasi_biaya'),
          }))
          .sort((a, b) => b.total_estimasi_biaya - a.total_estimasi_biaya),
      },
    ],
    detail: {
      key: 'rincian',
      title: 'Rincian Part',
      cols: [
        ...DOC_COLS,
        { key: 'nama_promo', label: 'Promo' },
        { key: 'part_number', label: 'Part Number' },
        { key: 'item_name', label: 'Item' },
        { key: 'het', label: 'HET', fmt: 'money' },
        { key: 'diskon_persen', label: 'Diskon %', fmt: 'percent' },
        { key: 'harga_promo', label: 'Harga Promo', fmt: 'money' },
        { key: 'metode', label: 'Metode Sosialisasi' },
        STATUS_COL,
      ],
      rows: items,
    },
    attention: attentionSheet(attention),
  };
}

/**
 * `extra` = filter khas modul (kategori, vendor, metode pembayaran, kategori kegiatan, alasan cancel, sumber barang, atau kondisi promo).
 * `before` = data periode sebelumnya, untuk rekap yang membandingkan dua periode.
 */
export function buildReport(module: ReportModule, data: ReportData, extra = '', before: ReportData | null = null): ReportResult {
  if (module === 'workshop') return workshop(data, extra, before);
  if (module === 'third_party') return thirdParty(data, extra);
  if (module === 'cancel_invoice') return cancelInvoice(data, extra);
  if (module === 'sparepart_stock') return sparepartStock(data, extra);
  if (module === 'promo') return promo(data, extra);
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
