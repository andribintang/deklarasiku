// Laporan gabungan untuk manajemen: Rekap Bulanan Cabang, Pengeluaran per No. Akun, Kinerja Approval.
// Aturan total sama dengan laporan per modul: hanya pengajuan Selesai dan item yang disetujui.
import {
  approverLabel, AUTO_APPROVE_NOTES, findStep, MODULES, PARALLEL_STATUS, pendingSteps, ROLE_LABELS, waitingLabels, type ModuleDef, type ModuleKey, type Role,
} from './config.js';
import {
  attentionSheet, DOC_COLS, flag, groupBy, isDone, isWaiting, MAX_KENAIKAN, n, pct, r2, ratio, rp, STATUS_COL, sum, t, type ReportCol, type ReportResult, type Row,
} from './reports.js';

export type ManagementReport = 'branches' | 'accounts' | 'approvals';
export const MANAGEMENT_REPORTS: ManagementReport[] = ['branches', 'accounts', 'approvals'];

export interface ManagementData {
  /** Modul yang boleh dilihat user ini */
  modules: ModuleKey[];
  rows: Row[];
  /** Kinerja Approval: tahap yang sekarang masih ditunggu */
  pending?: Row[];
}

/** Modul yang dijumlahkan sebagai pengeluaran */
export const EXPENSE_MODULES: ModuleKey[] = ['workshop', 'third_party', 'sparepart', 'mediator', 'service_activity'];
/** Modul yang punya No. Akun per item, beserta kolom keterangan dan nilainya */
export const ACCOUNT_MODULES = {
  workshop: { item: 'item_keterangan', amount: 'subtotal' },
  third_party: { item: 'item_pekerjaan', amount: 'subtotal_beli' },
  service_activity: { item: 'keterangan', amount: 'subtotal' },
} as const;
/** Pengajuan yang menunggu approver lebih dari jumlah hari ini masuk Perlu Perhatian */
export const MAX_TERTAHAN = 3;

const modulName = (k: string) => MODULES[k as ModuleKey].shortTitle;
const isExpense = (r: Row) => EXPENSE_MODULES.includes(r.module);
const docKey = (r: Row) => `${r.module}|${r.id}`;
const docs = (rows: Row[]) => new Set(rows.map(docKey)).size;
const base = (r: Row): Row => ({ ...r, doc_id: r.id, tanggal: r.tanggal_dokumen, modul: modulName(r.module) });
const MODUL_COL: ReportCol = { key: 'modul', label: 'Modul' };
const naikText = (nama: string, lalu: number, kini: number) =>
  `${nama}: ${rp(lalu)} menjadi ${rp(kini)} (naik ${pct(kini - lalu, lalu)!.toLocaleString('id-ID', { maximumFractionDigits: 1 })}%)`;

// ------------------------------------------------------------------ Rekap Bulanan Cabang
function branches(data: ManagementData, before: ManagementData | null, basis: string): ReportResult {
  const all = data.rows.map(base);
  const done = all.filter(isDone);
  const old = (before?.rows || []).filter((r) => isDone(r) && isExpense(r));
  const cost = done.filter(isExpense);
  const total = sum(cost, 'nilai');

  // Input Stok, Promo, dan Cancel Invoice bukan pengeluaran: kolom terpisah, di luar Total
  const INFO: [ModuleKey, string][] = [['sparepart_stock', 'Nilai Input Stok'], ['promo', 'Estimasi Promo'], ['cancel_invoice', 'Cancel Invoice']];
  const info = INFO.filter(([k]) => data.modules.includes(k));
  const measure = (g: Row[]) => ({
    total: sum(g.filter(isExpense), 'nilai'),
    ...Object.fromEntries(data.modules.map((k) => [k, sum(g.filter((x) => x.module === k), 'nilai')])),
  });
  const moduleCols: ReportCol[] = [
    { key: 'total', label: 'Total Pengeluaran', fmt: 'money', total: 'sum' },
    ...EXPENSE_MODULES.filter((k) => data.modules.includes(k)).map((k): ReportCol => ({ key: k, label: modulName(k), fmt: 'money', total: 'sum' })),
    ...info.map(([k, label]): ReportCol => ({ key: k, label, fmt: 'money', total: 'sum' })),
  ];
  const note = `Total Pengeluaran tidak termasuk ${info.map(([, l]) => l).join(', ')}.`;
  const byTotal = (a: Row, b: Row) => b.total - a.total;
  const cabangKey = (r: Row) => String(r.cabang_id);

  const perCabang = groupBy(done, cabangKey).map((g): Row => ({ cabang_name: g[0].cabang_name, ...measure(g) })).sort(byTotal);
  const bulanOf = (r: Row) => `${t(basis === 'finished' ? r.finished_at : r.tanggal).slice(0, 7)}-01`;
  const perBulan = groupBy(done, bulanOf).map((g): Row => ({ bulan: bulanOf(g[0]), ...measure(g) })).sort((a, b) => b.bulan.localeCompare(a.bulan));

  const kiniSet = new Set(cost);
  const banding = groupBy([...cost, ...old], cabangKey)
    .map((g): Row => {
      const kini = sum(g.filter((x) => kiniSet.has(x)), 'nilai');
      const lalu = r2(sum(g, 'nilai') - kini);
      return { cabang_name: g[0].cabang_name, kini, lalu, selisih: r2(kini - lalu), naik: pct(kini - lalu, lalu), porsi: pct(kini, total) };
    })
    .sort((a, b) => b.kini - a.kini);
  const attention = banding
    .filter((r) => n(r.naik) > MAX_KENAIKAN)
    .map((r): Row => ({ masalah: `Pengeluaran naik lebih dari ${MAX_KENAIKAN}%`, keterangan: naikText(r.cabang_name, r.lalu, r.kini), cabang_name: r.cabang_name }));

  const waiting = all.filter((r) => isWaiting(r) && isExpense(r));
  return {
    kpis: [
      { label: 'Total pengeluaran', value: total, fmt: 'money' },
      { label: 'Pengajuan', value: cost.length, fmt: 'number' },
      { label: 'Cabang', value: new Set(cost.map(cabangKey)).size, fmt: 'number' },
      { label: 'Rata-rata per cabang', value: ratio(total, new Set(cost.map(cabangKey)).size), fmt: 'money' },
    ],
    waiting: { docs: waiting.length, total: sum(waiting, 'nilai') },
    sheets: [
      { key: 'rekap', title: 'Per Cabang', note, cols: [{ key: 'cabang_name', label: 'Cabang' }, ...moduleCols], rows: perCabang },
      ...(before
        ? [{
            key: 'banding',
            title: 'Banding Periode',
            cols: [
              { key: 'cabang_name', label: 'Cabang' },
              { key: 'kini', label: 'Periode Ini', fmt: 'money', total: 'sum' },
              { key: 'lalu', label: 'Periode Sebelumnya', fmt: 'money', total: 'sum' },
              { key: 'selisih', label: 'Selisih', fmt: 'money', total: 'sum' },
              { key: 'naik', label: 'Naik/Turun %', fmt: 'percent', total: (rows) => pct(sum(rows, 'selisih'), sum(rows, 'lalu')) },
              { key: 'porsi', label: 'Porsi %', fmt: 'percent', total: (rows) => pct(sum(rows, 'kini'), total) },
            ] as ReportCol[],
            rows: banding,
          }]
        : []),
      { key: 'bulan', title: 'Per Bulan', note, cols: [{ key: 'bulan', label: 'Bulan', fmt: 'month' }, ...moduleCols], rows: perBulan },
    ],
    detail: {
      key: 'rincian',
      title: 'Rincian',
      note: 'Rincian memuat semua modul, termasuk yang bukan pengeluaran.',
      cols: [...DOC_COLS, MODUL_COL, { key: 'nilai', label: 'Nilai', fmt: 'money' }, STATUS_COL],
      rows: all.sort((a, b) => t(b.tanggal).localeCompare(t(a.tanggal))),
    },
    attention: attentionSheet(attention),
  };
}

// ------------------------------------------------------------------ Pengeluaran per No. Akun
const TANPA_AKUN = '(Tanpa No. Akun)';

function accounts(data: ManagementData, extra: string, before: ManagementData | null): ReportResult {
  const prep = (d: ManagementData) =>
    d.rows
      .filter((r) => !extra || modulName(r.module) === extra)
      .map((r): Row => ({ ...base(r), akun: t(r.no_akun) || TANPA_AKUN, kategori: t(r.nama_kategori) || '(Tanpa kategori)' }));
  const all = prep(data);
  const done = all.filter(isDone);
  const old = before ? prep(before).filter(isDone) : [];
  const total = sum(done, 'jumlah');
  const kategoris = (g: Row[]) => [...new Set(g.map((x) => x.kategori))].sort().join(', ');
  const perModul = (g: Row[]) => Object.fromEntries(data.modules.map((k) => [k, sum(g.filter((x) => x.module === k), 'jumlah')]));
  const cols: ReportCol[] = [
    { key: 'akun', label: 'No. Akun' },
    { key: 'kategori', label: 'Kategori' },
    { key: 'item', label: 'Item', fmt: 'number', total: 'sum' },
    { key: 'total', label: 'Total', fmt: 'money', total: 'sum' },
    ...data.modules.map((k): ReportCol => ({ key: k, label: modulName(k), fmt: 'money', total: 'sum' })),
  ];
  const kiniSet = new Set(done);
  const rekap = groupBy([...done, ...old], (x) => x.akun)
    .map((g): Row => {
      const cur = g.filter((x) => kiniSet.has(x));
      const kini = sum(cur, 'jumlah');
      return { akun: g[0].akun, kategori: kategoris(g), item: cur.length, total: kini, ...perModul(cur), lalu: r2(sum(g, 'jumlah') - kini), porsi: pct(kini, total) };
    })
    .sort((a, b) => a.akun.localeCompare(b.akun, 'id', { numeric: true }));
  const perCabang = groupBy(done, (x) => `${x.cabang_id}|${x.akun}`)
    .map((g): Row => ({ cabang_name: g[0].cabang_name, akun: g[0].akun, kategori: kategoris(g), item: g.length, total: sum(g, 'jumlah'), ...perModul(g) }))
    .sort((a, b) => t(a.cabang_name).localeCompare(t(b.cabang_name)) || a.akun.localeCompare(b.akun, 'id', { numeric: true }));

  const attention: Row[] = all.filter((x) => x.akun === TANPA_AKUN).map((x) => flag(x, 'No. Akun kosong', `${x.keterangan}, kategori ${x.kategori}, ${rp(x.jumlah)}`));
  // Kategori yang nomornya pernah diganti: transaksinya terpecah ke dua akun
  for (const g of groupBy(done.filter((x) => x.akun !== TANPA_AKUN && t(x.nama_kategori)), (x) => `${x.module}|${x.kategori}`)) {
    const akun = [...new Set(g.map((x) => x.akun))];
    if (akun.length > 1) attention.push({ masalah: 'Satu kategori, beberapa No. Akun', keterangan: `${g[0].kategori} (${g[0].modul}): ${akun.join(', ')}` });
  }
  for (const r of rekap) if (r.lalu > 0 && pct(r.total - r.lalu, r.lalu)! > MAX_KENAIKAN) attention.push({ masalah: `Akun naik lebih dari ${MAX_KENAIKAN}%`, keterangan: naikText(`${r.akun} ${r.kategori}`, r.lalu, r.total) });

  const waiting = all.filter(isWaiting);
  return {
    kpis: [
      { label: 'Total pengeluaran', value: total, fmt: 'money' },
      { label: 'No. Akun terpakai', value: rekap.filter((r) => r.item && r.akun !== TANPA_AKUN).length, fmt: 'number' },
      { label: 'Item', value: done.length, fmt: 'number' },
      { label: 'Tanpa No. Akun', value: sum(done.filter((x) => x.akun === TANPA_AKUN), 'jumlah'), fmt: 'money' },
    ],
    waiting: { docs: docs(waiting), total: sum(waiting, 'jumlah') },
    sheets: [
      {
        key: 'rekap',
        title: 'Rekap No. Akun',
        note: 'Pembelian Spare Part dan Fee Mediator tidak punya No. Akun di sistem, jadi tidak termasuk di laporan ini.',
        cols: [
          ...cols,
          ...(before ? [{ key: 'lalu', label: 'Periode Sebelumnya', fmt: 'money', total: 'sum' } as ReportCol] : []),
          { key: 'porsi', label: 'Porsi %', fmt: 'percent', total: (rows) => pct(sum(rows, 'total'), total) },
        ],
        rows: rekap,
      },
      { key: 'cabang', title: 'Per Cabang', cols: [{ key: 'cabang_name', label: 'Cabang' }, ...cols], rows: perCabang },
    ],
    detail: {
      key: 'rincian',
      title: 'Rincian',
      cols: [
        ...DOC_COLS,
        MODUL_COL,
        { key: 'akun', label: 'No. Akun' },
        { key: 'kategori', label: 'Kategori' },
        { key: 'keterangan', label: 'Keterangan' },
        { key: 'jumlah', label: 'Jumlah', fmt: 'money', total: 'sum' },
        STATUS_COL,
      ],
      rows: all,
    },
    attention: attentionSheet(attention),
  };
}

// ------------------------------------------------------------------ Kinerja Approval
type Log = { action: string; status_from: string | null; status_to: string | null; user_id: number | null; user_name: string | null; role: string | null; notes: string | null; created_at: string };
export interface Decision {
  jabatan: string;
  user_id: number | null;
  nama: string;
  aksi: 'APPROVE' | 'REJECT' | 'REVISION';
  waktu: string;
  /** Lama menunggu dalam jam; null bila awal tahap tidak tercatat */
  jam: number | null;
}
/** Waktu dari database selalu WIB */
const ms = (v: string) => new Date(`${v.replace(' ', 'T').slice(0, 19)}+07:00`).getTime();
/** Selisih dalam jam, dua angka di belakang koma */
const lama = (dari: number, sampai: number) => r2(Math.max(0, (sampai - dari) / 3600000));

function jabatanOf(mod: ModuleDef, l: Log): string {
  const role = l.role as Role;
  if (role === 'SUPER_ADMIN') return ROLE_LABELS.SUPER_ADMIN;
  const step = findStep(mod, l.status_from || '') || mod.steps.slice(1).find((s) => s.roles.includes(role));
  return step && !step.parallel ? step.label : approverLabel(role);
}

/**
 * Putar ulang riwayat satu pengajuan menjadi daftar keputusan beserta lama menunggunya.
 * Tahap pertama dihitung sejak pengajuan dikirim; tahap paralel dihitung sejak tahap pertama disetujui.
 * Persetujuan otomatis oleh sistem dan keputusan yang dibatalkan (rollback) tidak dihitung.
 */
export function replayApprovals(mod: ModuleDef, doc: Parameters<typeof waitingLabels>[1] & { submitted_at?: string | null }, logs: Log[]): { decisions: Decision[]; pending: { jabatan: string; sejak: string | null; jam: number | null }[] } {
  const first = mod.steps[0]?.status;
  let start: string | null = null;
  /** Tahap yang persetujuannya dibatalkan mulai menunggu lagi sejak pembatalan */
  let restart = new Map<string, string>();
  const begin = (at: string) => {
    start = at;
    restart = new Map();
  };
  const made: (Decision & { stage: string; auto: boolean })[] = [];
  for (const l of logs) {
    const from = l.status_from || '';
    if (l.action === 'SUBMIT' || l.action === 'RESUBMIT') begin(l.created_at);
    else if (l.action === 'APPROVE' || l.action === 'REJECT' || l.action === 'REVISION') {
      const since: string | null = restart.get(from) || start;
      made.push({
        jabatan: jabatanOf(mod, l),
        user_id: l.user_id,
        nama: l.user_name || '-',
        aksi: l.action,
        waktu: l.created_at,
        jam: since ? lama(ms(since), ms(l.created_at)) : null,
        stage: from,
        auto: l.action === 'APPROVE' && Object.values(AUTO_APPROVE_NOTES).includes(l.notes || ''),
      });
      // Tahap berikutnya mulai menunggu (juga alur berjenjang lama: WAITING_ADH -> WAITING_HO -> ...)
      if (l.action === 'APPROVE' && (from === first || (l.status_to !== PARALLEL_STATUS && l.status_to !== 'FINISH'))) begin(l.created_at);
    } else if (l.action === 'ROLLBACK') {
      const undone = made.pop();
      if (undone?.aksi === 'APPROVE' && undone.stage !== first && l.status_to === PARALLEL_STATUS) restart.set(undone.stage, l.created_at);
      else begin(l.created_at);
    }
  }

  const now = Date.now();
  const wait = (jabatan: string, stage: string) => {
    // Dokumen lama tanpa riwayat memakai tanggal pengajuannya
    const sejak: string | null = restart.get(stage) || start || doc.submitted_at || null;
    return { jabatan, sejak, jam: sejak ? lama(ms(sejak), now) : null };
  };
  let pending: ReturnType<typeof wait>[] = [];
  if (doc.status === PARALLEL_STATUS) {
    // waitingLabels merinci tahap `parallel` per role
    pending = pendingSteps(mod, doc).flatMap((s) =>
      (s.parallel ? s.roles.filter((r) => !(doc.parallel_approvals || []).includes(`${s.status}:${r}`)).map(approverLabel) : [s.label]).map((label) => wait(label, s.status)),
    );
  } else if (doc.status.startsWith('WAITING')) pending = waitingLabels(mod, doc).map((label) => wait(label, doc.status));
  return { decisions: made.filter((d) => !d.auto).map(({ stage: _s, auto: _a, ...d }) => d), pending };
}

export const AKSI_LABELS: Record<Decision['aksi'], string> = { APPROVE: 'Disetujui', REJECT: 'Ditolak', REVISION: 'Revisi' };
const maxJam = (rows: Row[]) => rows.reduce((m: number | null, r) => (r.jam === null || r.jam === undefined ? m : Math.max(m ?? 0, r.jam)), null);

function approvals(data: ManagementData, extra: string): ReportResult {
  const cocok = (r: Row) => !extra || modulName(r.module) === extra;
  const rows = data.rows.filter(cocok).map((r): Row => ({ ...base(r), keputusan: AKSI_LABELS[r.aksi as Decision['aksi']] }));
  const pending = (data.pending || []).filter(cocok).map(base);

  const measure = (g: Row[]) => {
    const timed = g.filter((x) => x.jam !== null);
    const ditolak = g.filter((x) => x.aksi === 'REJECT').length;
    return {
      keputusan: g.length,
      jam_total: sum(timed, 'jam'),
      jam_n: timed.length,
      rata: ratio(sum(timed, 'jam'), timed.length),
      terlama: maxJam(g),
      ditolak,
      revisi: g.filter((x) => x.aksi === 'REVISION').length,
      persen_ditolak: pct(ditolak, g.length),
    };
  };
  const maxOf = (key: string) => (rs: Row[]) => maxJam(rs.map((r) => ({ jam: r[key] })));
  const cols: ReportCol[] = [
    { key: 'keputusan', label: 'Keputusan', fmt: 'number', total: 'sum' },
    { key: 'rata', label: 'Rata-rata Waktu', fmt: 'duration', total: (rs) => ratio(sum(rs, 'jam_total'), sum(rs, 'jam_n')) },
    { key: 'terlama', label: 'Terlama', fmt: 'duration', total: maxOf('terlama') },
    { key: 'ditolak', label: 'Ditolak', fmt: 'number', total: 'sum' },
    { key: 'persen_ditolak', label: 'Ditolak %', fmt: 'percent', total: (rs) => pct(sum(rs, 'ditolak'), sum(rs, 'keputusan')) },
    { key: 'revisi', label: 'Revisi', fmt: 'number', total: 'sum' },
  ];
  const note = 'Waktu dihitung 24 jam sehari, termasuk malam dan hari libur, sejak pengajuan sampai ke approver. Tertahan adalah kondisi saat ini, tidak mengikuti periode.';
  const total = measure(rows);
  /** Gabungkan keputusan dan antrean dengan kunci yang sama */
  const combine = (key: string) => {
    const keys = [...new Set([...rows, ...pending].map((r) => t(r[key])))];
    const a = new Map(groupBy(rows, (r) => t(r[key])).map((g) => [t(g[0][key]), g]));
    const b = new Map(groupBy(pending, (r) => t(r[key])).map((g) => [t(g[0][key]), g]));
    return keys.map((k): Row => ({ [key]: k, ...measure(a.get(k) || []), tertahan: docs(b.get(k) || []), tertua: maxJam(b.get(k) || []) })).sort((x, y) => y.tertahan - x.tertahan || n(y.rata) - n(x.rata));
  };
  const tertua: ReportCol = { key: 'tertua', label: 'Tertahan Terlama', fmt: 'duration', total: maxOf('tertua') };

  const attention = groupBy(pending.filter((p) => n(p.jam) > MAX_TERTAHAN * 24), docKey)
    .sort((a, b) => maxJam(b)! - maxJam(a)!)
    .map((g) => flag(g[0], `Tertahan lebih dari ${MAX_TERTAHAN} hari`, `${g[0].modul}: ${g.map((x) => `${x.jabatan} ${Math.floor(x.jam / 24)} hari`).join(', ')}`));

  return {
    kpis: [
      { label: 'Keputusan', value: total.keputusan, fmt: 'number' },
      { label: 'Rata-rata waktu', value: total.rata, fmt: 'duration' },
      { label: 'Ditolak', value: total.persen_ditolak, fmt: 'percent' },
      { label: 'Tertahan saat ini', value: data.pending ? docs(pending) : null, fmt: 'number' },
    ],
    waiting: { docs: 0, total: 0 },
    sheets: [
      {
        key: 'rekap',
        title: 'Per Jabatan',
        note: `${note} Satu pengajuan bisa tertahan di beberapa jabatan sekaligus.`,
        cols: [{ key: 'jabatan', label: 'Jabatan' }, ...cols, { key: 'tertahan', label: 'Tertahan', fmt: 'number' }, tertua],
        rows: combine('jabatan'),
      },
      {
        key: 'orang',
        title: 'Per Orang',
        note,
        cols: [{ key: 'nama', label: 'Nama' }, { key: 'jabatan', label: 'Jabatan' }, ...cols],
        rows: groupBy(rows, (r) => `${r.user_id ?? r.nama}|${r.jabatan}`).map((g): Row => ({ nama: g[0].nama, jabatan: g[0].jabatan, ...measure(g) })).sort((a, b) => n(b.rata) - n(a.rata)),
      },
      {
        key: 'cabang',
        title: 'Per Cabang',
        note,
        cols: [{ key: 'cabang_name', label: 'Cabang' }, ...cols, { key: 'tertahan', label: 'Tertahan', fmt: 'number', total: 'sum' }, tertua],
        rows: combine('cabang_name'),
      },
    ],
    detail: {
      key: 'keputusan',
      title: 'Rincian Keputusan',
      cols: [
        { key: 'waktu', label: 'Tgl Keputusan', fmt: 'date' },
        { key: 'no_dokumen', label: 'No. Pengajuan' },
        { key: 'cabang_name', label: 'Cabang' },
        MODUL_COL,
        { key: 'jabatan', label: 'Jabatan' },
        { key: 'nama', label: 'Nama' },
        { key: 'keputusan', label: 'Keputusan' },
        { key: 'jam', label: 'Lama Menunggu', fmt: 'duration' },
      ],
      rows: [...rows].sort((a, b) => t(b.waktu).localeCompare(t(a.waktu))),
    },
    attention: attentionSheet(attention),
  };
}

/** Pilihan filter modul (nama modul) */
export const managementModules = (report: ManagementReport, data: ManagementData) => (report === 'branches' ? [] : data.modules.map(modulName));

export function buildManagementReport(report: ManagementReport, data: ManagementData, opts: { extra?: string; before?: ManagementData | null; basis?: string } = {}): ReportResult {
  if (report === 'branches') return branches(data, opts.before || null, opts.basis || 'document');
  if (report === 'accounts') return accounts(data, opts.extra || '', opts.before || null);
  return approvals(data, opts.extra || '');
}
