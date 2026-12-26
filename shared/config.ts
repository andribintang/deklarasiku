// Konfigurasi bersama (dipakai backend & frontend):
// role, status, alur approval, dan definisi field setiap modul transaksi.

export const ROLES = [
  'ADMIN_CABANG',
  'KABENG',
  'ADH',
  'KOORDINATOR_HO',
  'HO_ADMIN',
  'SERVICE_MANAGER',
  'OPERATIONAL_MANAGER',
  'FINANCE_MANAGER',
  'MANAGER',
  'SUPER_ADMIN',
] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN_CABANG: 'Admin Cabang / Kasir',
  KABENG: 'Kepala Bengkel',
  ADH: 'Admin Head (ADH)',
  KOORDINATOR_HO: 'Koordinator HO',
  HO_ADMIN: 'Admin Pusat (HO)',
  SERVICE_MANAGER: 'Service Manajer',
  OPERATIONAL_MANAGER: 'Manajer Operasional',
  FINANCE_MANAGER: 'Manajer Finance',
  MANAGER: 'Manajer / GM',
  SUPER_ADMIN: 'Super Admin',
};

/** Role cabang: datanya dibatasi cabang miliknya. */
export const BRANCH_ROLES: Role[] = ['ADMIN_CABANG', 'KABENG', 'ADH'];
/** Role pusat: melihat semua cabang. */
export const HO_ROLES: Role[] = ROLES.filter((r) => !BRANCH_ROLES.includes(r));
/** Role yang boleh mengelola user, pengaturan, template WA. */
export const ADMIN_ROLES: Role[] = ['SUPER_ADMIN', 'HO_ADMIN', 'MANAGER'];
/** Role yang boleh mengelola master data HO (kategori, karyawan, dll). */
export const MASTER_ROLES: Role[] = ['SUPER_ADMIN', 'HO_ADMIN', 'MANAGER', 'KOORDINATOR_HO'];

export const isBranchRole = (r: Role) => BRANCH_ROLES.includes(r);

export type Status = string;

export const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Draft',
  WAITING_KABENG: 'Menunggu Kabeng',
  WAITING_APPROVAL: 'Menunggu Approval',
  WAITING_ADH: 'Menunggu ADH',
  WAITING_HO: 'Menunggu HO',
  WAITING_SERVICE_MANAGER: 'Menunggu Service Manager',
  WAITING_OPERATIONAL: 'Menunggu Manajer Operasional',
  WAITING_FINANCE: 'Menunggu Finance',
  FINISH: 'Selesai',
  REJECTED: 'Ditolak',
};

export interface FlowStep {
  status: string;
  label: string;
  roles: Role[];
  /** Semua role di `roles` harus menyetujui (paralel) sebelum lanjut. */
  parallel?: boolean;
  /** Langkah hanya aktif jika cabang mengaktifkan approval ADH. */
  adhOnly?: boolean;
  /** Approver boleh mencentang/menolak item per baris. */
  itemVerification?: boolean;
  /** Trigger WA saat langkah ini disetujui. */
  trigger?: string;
  /** Judul kolom tanda tangan di cetakan (default: "Disetujui <label>"). */
  printLabel?: string;
}

export type FieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'money'
  | 'percent'
  | 'date'
  | 'select'
  | 'lookup'
  | 'file'
  | 'phone'
  /** pilihan ganda halaman aplikasi (disimpan dipisah koma) */
  | 'pages'
  /** pilihan ganda dari `options` (disimpan dipisah koma) */
  | 'multiselect';

export interface Field {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: string[];
  /** Untuk type lookup: sumber master data */
  lookup?: LookupKey;
  /** Kolom di master yang disalin saat lookup dipilih: {fieldTujuan: kolomMaster} */
  fill?: Record<string, string>;
  /** Field dihitung otomatis (read-only di form) */
  computed?: boolean;
  /** Tampilkan di tabel daftar */
  list?: boolean;
  /** Field lama yang sudah tidak ada di form; data lama tetap tersimpan & hanya ditampilkan bila terisi */
  legacy?: boolean;
  uppercase?: boolean;
  /** Hanya boleh diisi angka 0-9 (karakter lain dibuang saat diketik & saat disimpan) */
  digits?: boolean;
  default?: unknown;
  placeholder?: string;
  /** Lebar kolom di grid form (1-4) */
  span?: number;
  /** Untuk type file: jumlah foto maksimal (>1 = multi foto, URL disimpan dipisah baris baru) */
  maxFiles?: number;
  /** Untuk type file: hanya foto, dikompres otomatis hingga ukuran ini (KB) */
  imageMaxKB?: number;
  /** Untuk type lookup: hasil `fill` hanya mengisi field tujuan yang masih kosong di server (nilai yang diubah user dipertahankan) */
  fillEditable?: boolean;
  /** Diisi setelah pengajuan selesai disetujui (FINISH) lewat detail dokumen, bukan di form pengajuan */
  postApproval?: boolean;
  /** Untuk postApproval: kapan field mulai wajib diisi (default: begitu pengajuan Selesai) */
  dueWhen?: (doc: Record<string, any>) => boolean;
}

/** Daftar URL dari nilai field file (multi foto disimpan dipisah baris baru). */
export function fileUrls(v: unknown): string[] {
  return String(v ?? '')
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
}

export type LookupKey =
  | 'expense_categories_bengkel'
  | 'expense_categories_pihak_ketiga'
  | 'expense_categories_kegiatan'
  | 'master_items'
  | 'master_parts'
  | 'vendors'
  | 'mediators'
  | 'incentive_categories'
  | 'alasan_cancel';

export type ModuleKey =
  | 'workshop'
  | 'third_party'
  | 'sparepart'
  | 'mediator'
  | 'service_activity'
  | 'cancel_invoice'
  | 'sparepart_stock'
  | 'promo';

export interface ModuleDef {
  key: ModuleKey;
  title: string;
  shortTitle: string;
  path: string;
  table: string;
  itemsTable?: string;
  numberField: string;
  dateField: string;
  prefix: string;
  /** Pengajuan langsung masuk WAITING_KABENG tanpa draft */
  noDraft?: boolean;
  steps: FlowStep[];
  triggers: { submit: string; finish: string };
  totalField: string;
  headerFields: Field[];
  itemFields?: Field[];
  itemTitle?: string;
  /** Role yang boleh membuat pengajuan baru (kosong = semua role yang bisa membuka modul) */
  createRoles?: Role[];
  /** 'random' = <PREFIX>-<KODE_CABANG>-<YYYYMMDD>-<4 digit acak>, unik di database */
  numberFormat?: 'sequence' | 'random';
  /** Pengajuan oleh Kabeng: tahap Kabeng tercatat disetujui otomatis */
  kabengAutoApprove?: boolean;
  /**
   * Tanpa approval Kepala Bengkel: tahap pertama (pengaju) tercatat disetujui otomatis saat dikirim oleh siapa pun,
   * dokumen langsung masuk approval paralel. Pengajuan yang ditolak boleh diubah & dikirim ulang oleh pengaju.
   */
  autoSubmitApprove?: boolean;
  /**
   * Validasi tambahan atas header saat dikirim (pesan error, atau null bila valid).
   * `ctx.submit` = true saat pengajuan dikirim / dikirim ulang (bukan koreksi Super Admin).
   */
  validateHeader?: (header: Record<string, any>, ctx?: { submit?: boolean }) => string | null;
  /** Role tambahan yang menerima notifikasi in-app saat pengajuan dikirim */
  notifyRolesOnSubmit?: Role[];
  /** Role yang tidak boleh membuka modul */
  deniedRoles?: Role[];
  /** Cetakan tidak memuat kolom tanda tangan "Mengetahui ADH" (modul tanpa tahap ADH). */
  noAdhSignature?: boolean;
  /** Hitung ulang field otomatis */
  compute?: (header: Record<string, any>, items: Record<string, any>[]) => void;
  /**
   * Item dikelompokkan (mis. Spare Part: satu grup per vendor/supplier dengan Nomor APR sendiri).
   * `fields` = field item milik grup (diisi sekali di kepala grup, disalin ke semua item grup).
   */
  itemGroup?: ItemGroupDef;
  /** Validasi tambahan atas item (pesan error, atau null bila valid). `ctx.submit` = lihat validateHeader. */
  validateItems?: (items: Record<string, any>[], ctx?: { submit?: boolean }) => string | null;
  /** Kombinasi field item yang hanya boleh muncul di satu baris (mis. Pengeluaran Bengkel: Item + Kategori) */
  uniqueItemFields?: string[];
}

export interface ItemGroupDef {
  /** Field item yang menjadi milik grup */
  fields: string[];
  /** Kunci pengelompokan item yang sudah tersimpan */
  key: (it: Record<string, any>) => string;
  /** Judul grup (mis. nama vendor) */
  title: (it: Record<string, any>) => string;
  /** Keterangan grup (mis. Nomor APR) */
  sub: (it: Record<string, any>) => string;
  /** Label tombol tambah grup */
  addLabel: string;
  /** Sebutan satu grup (mis. "Vendor") */
  noun: string;
  /**
   * Cek isian antar grup. `firsts` = item pertama tiap grup (urut tampil).
   * Hasil sejajar `firsts`: null bila valid, atau field grup yang salah + pesannya.
   */
  check?: (firsts: Record<string, any>[]) => ({ field: string; msg: string } | null)[];
}

/**
 * Aturan grup Spare Part: satu vendor boleh punya beberapa Nomor APR (satu grup per APR).
 * - Pasangan vendor + Nomor APR tidak boleh dobel.
 * - Vendor yang muncul di lebih dari satu grup wajib mengisi Nomor APR di setiap grupnya.
 * - Satu Nomor APR hanya milik satu vendor.
 */
function sparepartGroupCheck(firsts: Record<string, any>[]): ({ field: string; msg: string } | null)[] {
  const t = (v: unknown) => String(v ?? '').trim();
  const vendorKey = (it: Record<string, any>) => t(it.supplier_id) || t(it.supplier).toUpperCase();
  const count = new Map<string, number>();
  for (const it of firsts) {
    const v = vendorKey(it);
    if (v) count.set(v, (count.get(v) || 0) + 1);
  }
  const pairs = new Set<string>();
  const vendorOfApr = new Map<string, string>();
  return firsts.map((it) => {
    const v = vendorKey(it);
    if (!v) return null;
    const name = t(it.supplier) || v;
    const apr = t(it.nomor_apr).toUpperCase();
    if (!apr) return (count.get(v) || 0) > 1 ? { field: 'nomor_apr', msg: `Vendor ${name} dipakai lebih dari satu kali. Isi Nomor APR yang berbeda di setiap grupnya` } : null;
    const pair = `${v}|${apr}`;
    if (pairs.has(pair)) return { field: 'nomor_apr', msg: `Nomor APR ${apr} untuk vendor ${name} sudah dipakai grup lain. Gabungkan ke grup itu atau isi Nomor APR lain` };
    pairs.add(pair);
    const owner = vendorOfApr.get(apr);
    if (owner !== undefined && owner !== v) return { field: 'nomor_apr', msg: `Nomor APR ${apr} sudah dipakai vendor lain. Setiap Nomor APR hanya untuk satu vendor` };
    vendorOfApr.set(apr, v);
    return null;
  });
}

/**
 * Kelompokkan item menurut `itemGroup.key`, urut sesuai kemunculan pertama.
 * `idx` = posisi item di array asal. Tanpa itemGroup: satu grup berisi semua item.
 */
export function groupItems<T extends Record<string, any>>(mod: Pick<ModuleDef, 'itemGroup'>, items: T[]): { key: string; first: T; rows: { it: T; idx: number }[] }[] {
  const out: { key: string; first: T; rows: { it: T; idx: number }[] }[] = [];
  const byKey = new Map<string, (typeof out)[number]>();
  items.forEach((it, idx) => {
    const key = mod.itemGroup ? mod.itemGroup.key(it) : '';
    let g = byKey.get(key);
    if (!g) {
      g = { key, first: it, rows: [] };
      byKey.set(key, g);
      out.push(g);
    }
    g.rows.push({ it, idx });
  });
  return out;
}

/**
 * Baris item yang kombinasi `uniqueItemFields`-nya sama (beda huruf besar/kecil & spasi dianggap sama).
 * Hasil: indeks baris per kelompok ganda; baris yang field-nya belum lengkap dilewati.
 */
export function duplicateItemRows(mod: Pick<ModuleDef, 'uniqueItemFields'>, items: Record<string, any>[]): number[][] {
  const fields = mod.uniqueItemFields;
  if (!fields) return [];
  const byKey = new Map<string, number[]>();
  items.forEach((it, i) => {
    const vals = fields.map((f) => String(it[f] ?? '').trim().replace(/\s+/g, ' ').toUpperCase());
    if (vals.some((v) => !v)) return;
    const key = JSON.stringify(vals);
    byKey.set(key, [...(byKey.get(key) || []), i]);
  });
  return [...byKey.values()].filter((rows) => rows.length > 1);
}

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const round = (n: number) => Math.round(n * 100) / 100;
const filled = (v: unknown) => v !== null && v !== undefined && v !== '';
const txt = (v: unknown) => String(v ?? '').trim();
/** Daftar nilai unik (urutan kemunculan) digabung koma, dipotong agar muat VARCHAR(255) */
const joinUniq = (xs: unknown[]) => [...new Set(xs.map(txt).filter(Boolean))].join(', ').slice(0, 255);
const approved = (it: Record<string, any>) => it.is_approved === undefined || it.is_approved === null || !!Number(it.is_approved) || it.is_approved === true;

/** Nilai field pilihan ganda (`multiselect`, disimpan dipisah koma). */
export function multiValues(v: unknown): string[] {
  return String(v ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
}

/** Pilihan Metode Sosialisasi di Pengajuan Promo Bengkel ("Lainnya" = diketik di Metode Lainnya) */
export const METODE_SOSIALISASI = ['Spanduk / Banner', 'Brosur / Flyer', 'WhatsApp Konsumen', 'Media Sosial', 'SA di Bengkel', 'Lainnya'];

/** Tanggal hari ini (WIB) dalam format YYYY-MM-DD */
export const todayWIB = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const d10 = (v: unknown) => String(v ?? '').slice(0, 10);

/** Promo sudah disetujui dan masa berlakunya lewat (mulai besoknya, WIB): Actual UE wajib diisi cabang. */
export const promoEnded = (d: Record<string, any>) => d.status === 'FINISH' && !!d10(d.berlaku_selesai) && d10(d.berlaku_selesai) < todayWIB();

/** Role yang boleh mencatat tanggal bayar Fee Mediator (Admin Cabang hanya cabangnya; Super Admin untuk koreksi) */
export const PAYMENT_ROLES: Role[] = ['FINANCE_MANAGER', 'HO_ADMIN', 'ADMIN_CABANG', 'SUPER_ADMIN'];

/** Field `postApproval` yang seharusnya sudah diisi tetapi masih kosong (nilai 0 dianggap terisi). */
export const postApprovalMissing = (f: Pick<Field, 'postApproval' | 'dueWhen' | 'name'>, d: Record<string, any>) =>
  !!f.postApproval && d.status === 'FINISH' && !txt(d[f.name]) && (!f.dueWhen || f.dueWhen(d));

/** Pilihan Sumber Barang di Input Stok Spare Part ("Lainnya" = diketik di Sumber Lainnya) */
export const SUMBER_STOK = ['Program LCR', 'Program Oli Gratis', 'Lainnya'];

const kabeng = (trigger: string): FlowStep => ({
  status: 'WAITING_KABENG',
  label: 'Kepala Bengkel',
  roles: ['KABENG'],
  itemVerification: true,
  trigger,
});
const adh = (trigger?: string): FlowStep => ({
  status: 'WAITING_ADH',
  label: 'ADH',
  roles: ['ADH'],
  adhOnly: true,
  trigger,
});

export const MODULES: Record<ModuleKey, ModuleDef> = {
  workshop: {
    key: 'workshop',
    title: 'Deklarasi Pengeluaran Bengkel',
    shortTitle: 'Bengkel',
    path: '/workshop-expenses',
    table: 'workshop_expenses',
    itemsTable: 'workshop_expense_items',
    numberField: 'no_pengajuan',
    dateField: 'tanggal_deklarasi',
    prefix: 'DKB',
    steps: [
      kabeng('EXPENSE_KABENG_APPROVE'),
      adh(),
      { status: 'WAITING_SERVICE_MANAGER', label: 'Service Manager', roles: ['SERVICE_MANAGER', 'MANAGER'] },
    ],
    triggers: { submit: 'EXPENSE_SUBMIT', finish: 'EXPENSE_FINISH' },
    totalField: 'grand_total',
    headerFields: [
      { name: 'no_pengajuan', label: 'No. Pengajuan', type: 'text', computed: true, list: true },
      { name: 'tanggal_deklarasi', label: 'Tanggal Deklarasi', type: 'date', required: true, list: true },
      { name: 'grand_total', label: 'Grand Total', type: 'money', computed: true, list: true },
      { name: 'lampiran_url', label: 'Lampiran Bukti', type: 'file' },
    ],
    itemTitle: 'Rincian Pengeluaran',
    itemFields: [
      { name: 'tanggal_transaksi', label: 'Tgl Transaksi', type: 'date', required: true },
      { name: 'item_keterangan', label: 'Item / Keterangan', type: 'lookup', lookup: 'master_items', required: true, uppercase: true },
      { name: 'kategori_id', label: 'Kategori', type: 'lookup', lookup: 'expense_categories_bengkel', fill: { no_akun: 'no_akun' }, required: true },
      { name: 'no_akun', label: 'No. Akun', type: 'text', computed: true },
      { name: 'qty', label: 'Qty', type: 'number', required: true, default: 1 },
      { name: 'harga', label: 'Harga', type: 'money', required: true },
      { name: 'subtotal', label: 'Subtotal', type: 'money', computed: true },
      { name: 'catatan', label: 'Catatan', type: 'text' },
    ],
    uniqueItemFields: ['item_keterangan', 'kategori_id'],
    validateItems(items, ctx) {
      // Koreksi Super Admin atas dokumen lama yang terlanjur ganda tidak diblokir
      if (ctx?.submit === false) return null;
      const dup = duplicateItemRows(MODULES.workshop, items)[0];
      return dup
        ? `Baris ${dup.map((i) => i + 1).join(', ')}: Item "${txt(items[dup[0]].item_keterangan)}" dengan Kategori yang sama diinput lebih dari satu kali. Jumlahkan nominalnya dan masukkan dalam 1 baris saja`
        : null;
    },
    compute(h, items) {
      for (const it of items) it.subtotal = round(num(it.qty) * num(it.harga));
      h.grand_total = round(items.filter(approved).reduce((s, it) => s + num(it.subtotal), 0));
    },
  },
  third_party: {
    key: 'third_party',
    title: 'Deklarasi Jasa Pihak Ke-3',
    shortTitle: 'Pihak Ke-3',
    path: '/third-party-expenses',
    table: 'third_party_expenses',
    itemsTable: 'third_party_expense_items',
    numberField: 'no_pengajuan',
    dateField: 'tanggal_deklarasi',
    prefix: 'DPK',
    steps: [
      kabeng('THIRD_PARTY_KABENG_APPROVE'),
      adh(),
      { status: 'WAITING_SERVICE_MANAGER', label: 'Service Manager', roles: ['SERVICE_MANAGER', 'MANAGER'] },
    ],
    triggers: { submit: 'THIRD_PARTY_SUBMIT', finish: 'THIRD_PARTY_FINISH' },
    totalField: 'grand_total_beli',
    headerFields: [
      { name: 'no_pengajuan', label: 'No. Pengajuan', type: 'text', computed: true, list: true },
      { name: 'tanggal_deklarasi', label: 'Tanggal Deklarasi', type: 'date', required: true, list: true },
      { name: 'grand_total_beli', label: 'Total Beli', type: 'money', computed: true, list: true },
      { name: 'grand_total_jual', label: 'Total Jual', type: 'money', computed: true, list: true },
      { name: 'lampiran_url', label: 'Lampiran Bukti', type: 'file' },
    ],
    itemTitle: 'Rincian Pekerjaan Pihak Ke-3',
    itemFields: [
      { name: 'tanggal_transaksi', label: 'Tgl Transaksi', type: 'date', required: true },
      { name: 'item_pekerjaan', label: 'Item Pekerjaan', type: 'text', required: true, uppercase: true },
      { name: 'kategori_id', label: 'Kategori', type: 'lookup', lookup: 'expense_categories_pihak_ketiga', fill: { no_akun: 'no_akun' }, required: true },
      { name: 'no_akun', label: 'No. Akun', type: 'text', computed: true },
      { name: 'no_work_order', label: 'No. WO', type: 'text', uppercase: true },
      { name: 'no_polisi', label: 'No. Polisi', type: 'text', uppercase: true },
      { name: 'vendor_id', label: 'Vendor', type: 'lookup', lookup: 'vendors', fill: { nama_vendor: 'name' }, required: true },
      { name: 'nama_vendor', label: 'Nama Vendor', type: 'text', computed: true },
      { name: 'qty', label: 'Qty', type: 'number', required: true, default: 1 },
      { name: 'harga_beli', label: 'Harga Beli', type: 'money', required: true },
      { name: 'subtotal_beli', label: 'Subtotal Beli', type: 'money', computed: true },
      { name: 'harga_jual', label: 'Harga Jual', type: 'money' },
      { name: 'subtotal_jual', label: 'Subtotal Jual', type: 'money', computed: true },
      { name: 'catatan', label: 'Catatan', type: 'text' },
    ],
    compute(h, items) {
      for (const it of items) {
        it.subtotal_beli = round(num(it.qty) * num(it.harga_beli));
        it.subtotal_jual = round(num(it.qty) * num(it.harga_jual));
      }
      const ok = items.filter(approved);
      h.grand_total_beli = round(ok.reduce((s, it) => s + num(it.subtotal_beli), 0));
      h.grand_total_jual = round(ok.reduce((s, it) => s + num(it.subtotal_jual), 0));
    },
  },
  sparepart: {
    key: 'sparepart',
    title: 'Pembelian Spare Part (APR)',
    shortTitle: 'Spare Part',
    path: '/sparepart-purchases',
    table: 'sparepart_purchases',
    itemsTable: 'sparepart_purchase_items',
    numberField: 'no_pengajuan',
    dateField: 'tanggal',
    prefix: 'APR',
    steps: [
      kabeng('SPAREPART_KABENG_APPROVE'),
      adh(),
      {
        status: 'WAITING_HO',
        label: 'Koordinator HO + Service Manager',
        roles: ['KOORDINATOR_HO', 'SERVICE_MANAGER'],
        parallel: true,
      },
    ],
    triggers: { submit: 'SPAREPART_SUBMIT', finish: 'SPAREPART_FINISH' },
    totalField: 'grand_total_cost',
    headerFields: [
      { name: 'no_pengajuan', label: 'No. Pengajuan', type: 'text', computed: true, list: true },
      { name: 'tanggal', label: 'Tanggal', type: 'date', required: true, list: true },
      // Multi vendor: vendor & Nomor APR diisi per grup item. Kolom header = ringkasan semua vendor / APR (otomatis).
      { name: 'nomor_apr', label: 'Nomor APR', type: 'text', computed: true, list: true },
      { name: 'supplier_id', label: 'Supplier', type: 'lookup', lookup: 'vendors', computed: true, legacy: true },
      { name: 'supplier', label: 'Vendor / Supplier', type: 'text', computed: true, list: true },
      { name: 'grand_total_cost', label: 'Total Cost', type: 'money', computed: true, list: true },
      { name: 'grand_total_jual', label: 'Total Jual', type: 'money', computed: true },
      { name: 'lampiran_url', label: 'Lampiran Bukti', type: 'file' },
    ],
    itemTitle: 'Daftar Spare Part',
    itemGroup: {
      fields: ['supplier_id', 'supplier', 'nomor_apr'],
      key: (it) => `${txt(it.supplier_id) || txt(it.supplier).toUpperCase()}|${txt(it.nomor_apr).toUpperCase()}`,
      title: (it) => txt(it.supplier) || 'Vendor belum dipilih',
      sub: (it) => (txt(it.nomor_apr) ? `APR ${txt(it.nomor_apr)}` : 'Nomor APR belum diisi'),
      addLabel: 'Tambah Vendor / Supplier',
      noun: 'Vendor',
      check: (firsts) => sparepartGroupCheck(firsts),
    },
    validateItems(items) {
      // Kelompokkan per pasangan vendor + Nomor APR, lalu cek aturan antar grup
      const firsts = groupItems(MODULES.sparepart, items).map((g) => g.first);
      const bad = sparepartGroupCheck(firsts).find(Boolean);
      return bad ? bad.msg : null;
    },
    itemFields: [
      { name: 'supplier_id', label: 'Vendor / Supplier', type: 'lookup', lookup: 'vendors', fill: { supplier: 'name' }, required: true },
      { name: 'supplier', label: 'Nama Vendor', type: 'text', computed: true },
      { name: 'nomor_apr', label: 'Nomor APR', type: 'text', uppercase: true },
      { name: 'part_number', label: 'Part Number', type: 'lookup', lookup: 'master_parts', fill: { description: 'description', harga_het: 'het' }, required: true, uppercase: true },
      { name: 'description', label: 'Deskripsi', type: 'text', required: true },
      { name: 'harga_het', label: 'HET', type: 'money', required: true },
      { name: 'diskon', label: 'Diskon %', type: 'percent', default: 0 },
      { name: 'cost', label: 'Cost', type: 'money' },
      { name: 'up_harga', label: 'Up Harga %', type: 'percent', default: 0 },
      { name: 'harga_jual', label: 'Harga Jual', type: 'money' },
      { name: 'qty', label: 'Qty', type: 'number', required: true, default: 1 },
      { name: 'subtotal', label: 'Subtotal Cost', type: 'money', computed: true },
      { name: 'subtotal_jual', label: 'Subtotal Jual', type: 'money', computed: true },
    ],
    compute(h, items) {
      for (const it of items) {
        // Cost & Harga Jual bisa diedit user; bila kosong dihitung dari HET - Diskon % dan Cost + Up Harga %
        it.cost = filled(it.cost) ? round(num(it.cost)) : round(num(it.harga_het) * (1 - num(it.diskon) / 100));
        it.harga_jual = filled(it.harga_jual) ? round(num(it.harga_jual)) : round(num(it.cost) * (1 + num(it.up_harga) / 100));
        it.subtotal = round(num(it.cost) * num(it.qty));
        it.subtotal_jual = round(num(it.harga_jual) * num(it.qty));
      }
      const ok = items.filter(approved);
      h.grand_total_cost = round(ok.reduce((s, it) => s + num(it.subtotal), 0));
      h.grand_total_jual = round(ok.reduce((s, it) => s + num(it.subtotal_jual), 0));
      // Ringkasan vendor & Nomor APR di header (dokumen lama tanpa vendor per item tetap memakai isian header)
      const src = (ok.length ? ok : items).filter((it) => filled(it.supplier_id) || filled(it.supplier));
      if (src.length) {
        h.supplier_id = src[0].supplier_id ?? null;
        h.supplier = joinUniq(src.map((it) => it.supplier));
        h.nomor_apr = joinUniq(src.map((it) => txt(it.nomor_apr).toUpperCase())) || null;
      }
    },
  },
  mediator: {
    key: 'mediator',
    title: 'Pengajuan Fee Mediator',
    shortTitle: 'Fee Mediator',
    path: '/external-incentives',
    table: 'external_incentives',
    itemsTable: 'external_incentive_items',
    numberField: 'no_pengajuan',
    dateField: 'tanggal',
    prefix: 'INC',
    numberFormat: 'random',
    createRoles: ['ADMIN_CABANG', 'KABENG', 'SUPER_ADMIN'],
    kabengAutoApprove: true,
    notifyRolesOnSubmit: ['MANAGER', 'HO_ADMIN', 'KOORDINATOR_HO', 'SUPER_ADMIN'],
    steps: [
      kabeng('MEDIATOR_KABENG_APPROVE'),
      adh(),
      { status: 'WAITING_HO', label: 'Service Manager', roles: ['SERVICE_MANAGER'] },
      { status: 'WAITING_OPERATIONAL', label: 'Manajer Operasional', roles: ['OPERATIONAL_MANAGER'] },
      { status: 'WAITING_FINANCE', label: 'Manajer Finance', roles: ['FINANCE_MANAGER'] },
    ],
    triggers: { submit: 'MEDIATOR_SUBMIT', finish: 'MEDIATOR_FINISH' },
    totalField: 'grand_total',
    headerFields: [
      { name: 'no_pengajuan', label: 'No. Pengajuan', type: 'text', computed: true, list: true },
      { name: 'tanggal', label: 'Tanggal Pengajuan', type: 'date', required: true, list: true },
      { name: 'mediator_id', label: 'Nama Mediator', type: 'lookup', lookup: 'mediators', required: true, fill: { nama_mediator: 'nama', bank_name: 'rekening_bank', bank_account_no: 'rekening_nomor', bank_account_name: 'rekening_nama', ktp_url: 'ktp_url' }, fillEditable: true },
      { name: 'nama_mediator', label: 'Nama Mediator', type: 'text', computed: true, list: true },
      { name: 'alamat_instansi', label: 'Alamat / Instansi', type: 'text', list: true, span: 2 },
      { name: 'nama_customer', label: 'Nama Customer', type: 'text' },
      { name: 'lokasi_event', label: 'Lokasi Event / Sumber', type: 'text', placeholder: 'Contoh: Pameran Mall / Showroom / Referensi Langsung' },
      { name: 'kategori_insentif_id', label: 'Kategori Fee', type: 'lookup', lookup: 'incentive_categories', required: true },
      { name: 'fee_perunit', label: 'Fee Per Unit (Rp)', type: 'money', required: true },
      { name: 'payment_method', label: 'Metode Pembayaran', type: 'select', options: ['TRANSFER', 'CASH'], default: 'TRANSFER', required: true },
      { name: 'alasan_cash', label: 'Alasan Kenapa Cash', type: 'textarea' },
      { name: 'bank_name', label: 'Nama Bank', type: 'text', uppercase: true },
      { name: 'bank_account_no', label: 'Nomor Rekening', type: 'text' },
      { name: 'bank_account_name', label: 'Nama Pemilik Rekening', type: 'text', uppercase: true },
      { name: 'ktp_url', label: 'Foto KTP/SIM', type: 'file' },
      { name: 'total_unit', label: 'Total Referensi (Unit)', type: 'number', computed: true, list: true },
      { name: 'grand_total', label: 'Grand Total Fee', type: 'money', computed: true, list: true },
      { name: 'tanggal_bayar', label: 'Tanggal Bayar', type: 'date', computed: true, postApproval: true, list: true },
    ],
    itemTitle: 'Rincian Unit Referensi',
    itemFields: [
      { name: 'plat_nomor', label: 'Plat Nomor', type: 'text', required: true, uppercase: true },
      { name: 'no_invoice', label: 'No. Invoice', type: 'text', required: true, uppercase: true },
      { name: 'nominal_fee', label: 'Nominal Fee', type: 'money', computed: true },
    ],
    compute(h, items) {
      // Nominal fee setiap baris selalu mengikuti Fee Per Unit; Grand Total = jumlah unit (yang disetujui) x fee per unit
      const fee = num(h.fee_perunit);
      items.forEach((it, i) => {
        it.no_urut = i + 1;
        if (fee || !num(it.nominal_fee)) it.nominal_fee = fee;
      });
      const ok = items.filter(approved);
      h.total_unit = ok.length;
      h.grand_total = round(ok.reduce((s, it) => s + num(it.nominal_fee), 0));
    },
  },
  service_activity: {
    key: 'service_activity',
    title: 'Deklarasi Kegiatan Servis',
    shortTitle: 'Kegiatan Servis',
    path: '/service-activities',
    table: 'service_activity_declarations',
    itemsTable: 'service_activity_items',
    numberField: 'nomor_deklarasi',
    dateField: 'tanggal_deklarasi',
    prefix: 'DKS',
    steps: [
      kabeng('SERVICE_ACTIVITY_KABENG_APPROVE'),
      adh(),
      { status: 'WAITING_HO', label: 'Service Manager', roles: ['SERVICE_MANAGER'], trigger: 'SERVICE_ACTIVITY_HO_APPROVE' },
      { status: 'WAITING_FINANCE', label: 'Manajer Finance', roles: ['FINANCE_MANAGER'] },
    ],
    triggers: { submit: 'SERVICE_ACTIVITY_SUBMIT', finish: 'SERVICE_ACTIVITY_FINISH' },
    totalField: 'total_pengeluaran',
    headerFields: [
      { name: 'nomor_deklarasi', label: 'Nomor Deklarasi', type: 'text', computed: true, list: true },
      { name: 'tanggal_deklarasi', label: 'Tanggal Deklarasi', type: 'date', required: true, list: true },
      { name: 'nama_kegiatan', label: 'Nama Kegiatan', type: 'text', required: true, uppercase: true, list: true, span: 2 },
      { name: 'kategori_kegiatan', label: 'Kategori Kegiatan', type: 'select', options: ['SERVICE KUNJUNG', 'BAKTI SOSIAL', 'PAMERAN', 'GATHERING', 'SERVICE GRATIS', 'LAINNYA'], required: true },
      { name: 'nama_pic', label: 'Nama PIC', type: 'text', required: true, uppercase: true },
      { name: 'no_hp_pic', label: 'No. HP PIC', type: 'phone', digits: true, placeholder: '08xxxxxxxxxx' },
      { name: 'tanggal_mulai', label: 'Tanggal Mulai', type: 'date', required: true },
      { name: 'tanggal_selesai', label: 'Tanggal Selesai', type: 'date', required: true },
      { name: 'lokasi_kegiatan', label: 'Lokasi Kegiatan', type: 'text', required: true, uppercase: true },
      { name: 'nama_instansi_mitra', label: 'Instansi Mitra', type: 'text', uppercase: true },
      { name: 'tim_peserta', label: 'Tim Peserta (satu nama per baris: Nama - Jabatan)', type: 'textarea', span: 2 },
      { name: 'target_unit_entry', label: 'Target Unit Entry', type: 'number', digits: true },
      { name: 'actual_unit_entry', label: 'Actual Unit Entry', type: 'number', digits: true, list: true },
      { name: 'target_revenue', label: 'Target Revenue', type: 'money', digits: true },
      { name: 'pendapatan_jasa', label: 'Pendapatan Jasa', type: 'money', digits: true },
      { name: 'pendapatan_part', label: 'Pendapatan Part', type: 'money', digits: true },
      { name: 'actual_revenue', label: 'Actual Revenue', type: 'money', computed: true, list: true },
      { name: 'achievement_rate', label: 'Achievement (%)', type: 'percent', computed: true },
      { name: 'total_pengeluaran', label: 'Total Pengeluaran', type: 'money', computed: true, list: true },
      { name: 'cost_per_unit', label: 'Cost per Unit (Rp/UE)', type: 'money', computed: true },
      { name: 'laba_operasional', label: 'Laba Operasional', type: 'money', computed: true },
      { name: 'catatan_hasil', label: 'Catatan Hasil', type: 'textarea', span: 2 },
      { name: 'lampiran_url', label: 'Lampiran Bukti (Foto)', type: 'file', required: true, maxFiles: 2, imageMaxKB: 100 },
    ],
    itemTitle: 'Rincian Biaya Kegiatan',
    itemFields: [
      { name: 'keterangan', label: 'Keterangan Biaya', type: 'text', required: true, uppercase: true },
      { name: 'kategori_id', label: 'Kategori', type: 'lookup', lookup: 'expense_categories_kegiatan', fill: { no_akun: 'no_akun' } },
      { name: 'no_akun', label: 'No. Akun', type: 'text', computed: true },
      { name: 'qty', label: 'Qty', type: 'number', required: true, default: 1 },
      { name: 'harga', label: 'Harga', type: 'money', required: true },
      { name: 'subtotal', label: 'Subtotal', type: 'money', computed: true },
    ],
    compute(h, items) {
      for (const it of items) it.subtotal = round(num(it.qty) * num(it.harga));
      // Item yang tidak disetujui / dihapus Kepala Bengkel tidak ikut dihitung
      h.total_pengeluaran = round(items.filter(approved).reduce((s, it) => s + num(it.subtotal), 0));
      h.actual_revenue = round(num(h.pendapatan_jasa) + num(h.pendapatan_part));
      h.achievement_rate = num(h.target_revenue) ? round((h.actual_revenue / num(h.target_revenue)) * 100) : 0;
      h.cost_per_unit = num(h.actual_unit_entry) ? round(h.total_pengeluaran / num(h.actual_unit_entry)) : 0;
      h.laba_operasional = round(h.actual_revenue - h.total_pengeluaran);
    },
  },
  cancel_invoice: {
    key: 'cancel_invoice',
    title: 'Pembatalan Faktur (Cancel Invoice)',
    shortTitle: 'Cancel Invoice',
    path: '/submit',
    table: 'cancel_invoices',
    numberField: 'no_pengajuan',
    dateField: 'tanggal_invoice',
    prefix: 'CIV',
    noDraft: true,
    deniedRoles: ['ADH', 'FINANCE_MANAGER'],
    // Diajukan Admin Cabang → Kepala Bengkel (mengetahui) → disetujui Admin HO ATAU Service Manager (cukup salah satu).
    // Tanpa tahap & kolom tanda tangan ADH.
    noAdhSignature: true,
    steps: [
      { status: 'WAITING_KABENG', label: 'Kepala Bengkel', roles: ['KABENG'], trigger: 'KABENG_APPROVE', printLabel: 'Mengetahui Kepala Bengkel' },
      { status: 'WAITING_HO', label: 'Admin HO / Service Manager', roles: ['HO_ADMIN', 'SERVICE_MANAGER'] },
    ],
    triggers: { submit: 'ADMIN_REQUEST', finish: 'HO_DECISION' },
    totalField: 'amount',
    headerFields: [
      { name: 'no_pengajuan', label: 'No. Pengajuan', type: 'text', computed: true },
      { name: 'tanggal_invoice', label: 'Tanggal Invoice', type: 'date', required: true, list: true },
      { name: 'no_work_order', label: 'No. Work Order', type: 'text', required: true, uppercase: true },
      { name: 'no_invoice', label: 'No. Invoice', type: 'text', required: true, uppercase: true, list: true },
      { name: 'no_invoice_2', label: 'No. Invoice 2', type: 'text', uppercase: true },
      { name: 'nama_konsumen', label: 'Nama Konsumen', type: 'text', required: true, list: true },
      { name: 'no_polisi', label: 'No. Polisi', type: 'text', required: true, uppercase: true, list: true },
      { name: 'no_mesin', label: 'No. Mesin', type: 'text', uppercase: true, legacy: true },
      { name: 'no_hp_konsumen', label: 'No. HP Konsumen', type: 'phone', legacy: true },
      { name: 'nama_mekanik', label: 'Nama Mekanik', type: 'text', legacy: true },
      { name: 'alasan_cancel', label: 'Alasan Cancel', type: 'lookup', lookup: 'alasan_cancel', required: true, list: true },
      { name: 'amount', label: 'Nominal Invoice', type: 'money', required: true, list: true },
      { name: 'attachment_url', label: 'Lampiran', type: 'file', legacy: true },
      { name: 'no_invoice_pengganti', label: 'No. Invoice Pengganti', type: 'text', computed: true, list: true },
    ],
  },
  sparepart_stock: {
    key: 'sparepart_stock',
    title: 'Pengajuan Input Stok Spare Part',
    shortTitle: 'Input Stok Part',
    path: '/sparepart-stock',
    table: 'sparepart_stock_inputs',
    itemsTable: 'sparepart_stock_input_items',
    numberField: 'no_pengajuan',
    dateField: 'tanggal',
    prefix: 'ISP',
    createRoles: ['ADMIN_CABANG', 'KABENG', 'SUPER_ADMIN'],
    autoSubmitApprove: true,
    steps: [
      // Tahap pengaju: tercatat otomatis saat dikirim (tanpa approval Kepala Bengkel)
      { status: 'WAITING_KABENG', label: 'Pengaju', roles: ['KABENG', 'ADMIN_CABANG'] },
      { status: 'WAITING_HO', label: 'Koordinator HO', roles: ['KOORDINATOR_HO'] },
      { status: 'WAITING_SERVICE_MANAGER', label: 'Service Manager', roles: ['SERVICE_MANAGER'] },
      { status: 'WAITING_FINANCE', label: 'Manajer Finance', roles: ['FINANCE_MANAGER'] },
    ],
    triggers: { submit: 'SPAREPART_STOCK_SUBMIT', finish: 'SPAREPART_STOCK_FINISH' },
    totalField: 'grand_total',
    headerFields: [
      { name: 'no_pengajuan', label: 'No. Pengajuan', type: 'text', computed: true, list: true },
      { name: 'tanggal', label: 'Tanggal', type: 'date', required: true, list: true },
      { name: 'sumber_barang', label: 'Sumber Barang', type: 'select', options: SUMBER_STOK, required: true, list: true },
      { name: 'sumber_lainnya', label: 'Sumber Lainnya', type: 'text', uppercase: true, placeholder: 'Ketik sumber barang' },
      // Diisi Admin Cabang setelah pengajuan disetujui penuh; wajib terisi sebelum cabang membuat pengajuan baru
      { name: 'no_good_received', label: 'No. Good Received', type: 'text', computed: true, postApproval: true, uppercase: true, list: true },
      { name: 'total_qty', label: 'Total Qty', type: 'number', computed: true, list: true },
      { name: 'grand_total_beli', label: 'Total Harga Beli', type: 'money', computed: true },
      { name: 'grand_total', label: 'Total (Harga Jual)', type: 'money', computed: true, list: true },
      { name: 'lampiran_url', label: 'Lampiran', type: 'file' },
    ],
    validateHeader(h) {
      if (h.sumber_barang === 'Lainnya' && !txt(h.sumber_lainnya)) return 'Sumber Lainnya wajib diisi bila Sumber Barang = Lainnya';
      return null;
    },
    itemTitle: 'Rincian Item',
    itemFields: [
      { name: 'part_number', label: 'Part Number', type: 'lookup', lookup: 'master_parts', fill: { description: 'description', harga_beli: 'cost', harga_jual: 'het' }, fillEditable: true, required: true, uppercase: true },
      { name: 'description', label: 'Description', type: 'text', required: true, uppercase: true },
      { name: 'qty', label: 'Qty', type: 'number', required: true, default: 1 },
      { name: 'harga_beli', label: 'Harga Beli', type: 'money' },
      { name: 'harga_jual', label: 'Harga Jual', type: 'money', required: true },
      { name: 'subtotal', label: 'Sub Total', type: 'money', computed: true },
    ],
    compute(h, items) {
      // Sub Total = Qty x Harga Jual. Total Harga Beli = jumlah Qty x Harga Beli (Harga Beli opsional)
      for (const it of items) {
        // Harga Beli 0 (mis. Cost master kosong) dianggap belum diisi
        if (filled(it.harga_beli) && !num(it.harga_beli)) it.harga_beli = null;
        it.subtotal = round(num(it.qty) * num(it.harga_jual));
      }
      const ok = items.filter(approved);
      h.total_qty = round(ok.reduce((s, it) => s + num(it.qty), 0));
      h.grand_total_beli = round(ok.reduce((s, it) => s + num(it.qty) * num(it.harga_beli), 0));
      h.grand_total = round(ok.reduce((s, it) => s + num(it.subtotal), 0));
      if ('sumber_barang' in h && h.sumber_barang !== 'Lainnya') h.sumber_lainnya = null;
    },
  },
  promo: {
    key: 'promo',
    title: 'Pengajuan Promo Bengkel',
    shortTitle: 'Promo Bengkel',
    path: '/workshop-promos',
    table: 'workshop_promos',
    itemsTable: 'workshop_promo_items',
    numberField: 'no_pengajuan',
    dateField: 'tanggal',
    prefix: 'PRM',
    numberFormat: 'random',
    createRoles: ['ADMIN_CABANG', 'KABENG', 'SUPER_ADMIN'],
    kabengAutoApprove: true,
    // Alur (keputusan user 2026-12-12): Kepala Bengkel -> Service Manager. Tanpa ADH, juga tidak ada kolom "Mengetahui ADH" di cetakan.
    noAdhSignature: true,
    steps: [
      { ...kabeng('PROMO_KABENG_APPROVE'), printLabel: 'Diajukan Kepala Bengkel' },
      { status: 'WAITING_HO', label: 'Service Manager', roles: ['SERVICE_MANAGER'] },
    ],
    triggers: { submit: 'PROMO_SUBMIT', finish: 'PROMO_FINISH' },
    totalField: 'total_estimasi_biaya',
    headerFields: [
      { name: 'no_pengajuan', label: 'No. Pengajuan', type: 'text', computed: true, list: true },
      { name: 'tanggal', label: 'Tanggal Pengajuan', type: 'date', required: true, list: true },
      // Nama Kepala Bengkel aktif cabang, diisi otomatis oleh server
      { name: 'kepala_bengkel', label: 'Kepala Bengkel', type: 'text', computed: true },
      { name: 'nama_promo', label: 'Nama Promo', type: 'text', required: true, list: true, span: 2, placeholder: 'Contoh: Diskon part LCR BAG' },
      { name: 'target_konsumen', label: 'Target Konsumen', type: 'text', required: true, span: 2, placeholder: 'Contoh: Konsumen yang melakukan Treatment LCR' },
      { name: 'metode_sosialisasi', label: 'Metode Sosialisasi', type: 'multiselect', options: METODE_SOSIALISASI, required: true, span: 2 },
      { name: 'metode_lainnya', label: 'Metode Lainnya', type: 'text', span: 2, placeholder: 'Ketik metode sosialisasi lainnya' },
      { name: 'sosialisasi_mulai', label: 'Periode Sosialisasi Mulai', type: 'date', required: true },
      { name: 'sosialisasi_selesai', label: 'Periode Sosialisasi s.d.', type: 'date', required: true },
      { name: 'berlaku_mulai', label: 'Masa Berlaku Mulai', type: 'date', required: true, list: true },
      { name: 'berlaku_selesai', label: 'Masa Berlaku s.d.', type: 'date', required: true, list: true },
      { name: 'biaya_per_unit', label: 'Biaya Promosi / Unit', type: 'money', required: true },
      { name: 'target_ue', label: 'Target UE dari Promosi (Unit)', type: 'number', required: true, digits: true },
      { name: 'total_estimasi_biaya', label: 'Total Estimasi Biaya Promosi', type: 'money', computed: true, list: true },
      // Diisi cabang setelah masa berlaku berakhir; wajib terisi sebelum cabang membuat promo baru (keputusan user 2026-12-26)
      { name: 'actual_ue', label: 'Actual UE', type: 'number', computed: true, postApproval: true, dueWhen: promoEnded, list: true },
      { name: 'syarat_ketentuan', label: 'Syarat dan Ketentuan', type: 'textarea', required: true },
      { name: 'materi_desain_url', label: 'Materi Desain Promo', type: 'file', required: true, maxFiles: 2, imageMaxKB: 100 },
      { name: 'lampiran_url', label: 'Lampiran Pendukung', type: 'file' },
    ],
    validateHeader(h, ctx) {
      const metode = multiValues(h.metode_sosialisasi);
      if (!metode.length) return 'Metode Sosialisasi wajib dipilih minimal satu';
      const bad = metode.find((x) => !METODE_SOSIALISASI.includes(x));
      if (bad) return `Metode Sosialisasi "${bad}" tidak dikenal`;
      if (metode.includes('Lainnya') && !txt(h.metode_lainnya)) return 'Metode Lainnya wajib diisi bila memilih Lainnya';
      if (d10(h.sosialisasi_selesai) < d10(h.sosialisasi_mulai)) return 'Periode Sosialisasi: tanggal s.d. tidak boleh sebelum tanggal mulai';
      if (d10(h.berlaku_selesai) < d10(h.berlaku_mulai)) return 'Masa Berlaku Promo: tanggal s.d. tidak boleh sebelum tanggal mulai';
      if (d10(h.berlaku_mulai) < d10(h.sosialisasi_mulai)) return 'Masa Berlaku Promo tidak boleh dimulai sebelum Periode Sosialisasi dimulai';
      if (ctx?.submit && d10(h.berlaku_selesai) < todayWIB()) return 'Masa Berlaku Promo sudah lewat. Periksa kembali tanggalnya';
      if (!(num(h.biaya_per_unit) > 0)) return 'Biaya Promosi / Unit harus lebih dari 0';
      if (!(num(h.target_ue) > 0) || !Number.isInteger(num(h.target_ue))) return 'Target UE harus bilangan bulat lebih dari 0';
      if (!fileUrls(h.materi_desain_url).length) return 'Materi Desain Promo wajib diunggah minimal 1 gambar';
      return null;
    },
    itemTitle: 'Part yang Dipromosikan',
    itemFields: [
      { name: 'part_number', label: 'Part Number', type: 'lookup', lookup: 'master_parts', fill: { item_name: 'description', het: 'het' }, fillEditable: true, required: true, uppercase: true },
      { name: 'item_name', label: 'Item Name', type: 'text', required: true, uppercase: true },
      { name: 'het', label: 'HET', type: 'money', required: true },
      { name: 'diskon_persen', label: 'Diskon', type: 'percent', required: true },
      { name: 'potongan', label: 'Potongan / Unit', type: 'money', computed: true },
      { name: 'harga_promo', label: 'Harga Promo', type: 'money', computed: true },
    ],
    validateItems(items) {
      const seen = new Set<string>();
      for (const [i, it] of items.entries()) {
        const pn = txt(it.part_number).toUpperCase().replace(/\s+/g, '');
        if (pn && seen.has(pn)) return `Baris ${i + 1}: Part Number ${pn} sudah ada di baris lain`;
        seen.add(pn);
        if (!(num(it.het) > 0)) return `Baris ${i + 1}: HET harus lebih dari 0`;
        const d = num(it.diskon_persen);
        if (d <= 0 || d > 100) return `Baris ${i + 1}: Diskon harus antara 1 dan 100%`;
      }
      return null;
    },
    compute(h, items) {
      // Potongan / unit = HET x Diskon %; Harga Promo = HET - Potongan.
      // Biaya Promosi / Unit diisi manual (keputusan user); Total Estimasi = Biaya / Unit x Target UE.
      for (const it of items) {
        it.potongan = round((num(it.het) * num(it.diskon_persen)) / 100);
        it.harga_promo = round(num(it.het) - num(it.potongan));
      }
      if ('biaya_per_unit' in h || 'target_ue' in h) h.total_estimasi_biaya = round(num(h.biaya_per_unit) * num(h.target_ue));
      if ('metode_sosialisasi' in h && !multiValues(h.metode_sosialisasi).includes('Lainnya')) h.metode_lainnya = null;
    },
  },
};

export const MODULE_LIST = Object.values(MODULES);

/** Langkah aktif untuk sebuah cabang (melewati ADH jika tidak aktif). */
export function activeSteps(mod: ModuleDef, adhActive: boolean): FlowStep[] {
  return mod.steps.filter((s) => !s.adhOnly || adhActive);
}

/**
 * Status dokumen setelah disetujui Kepala Bengkel: semua tahap berikutnya
 * (ADH, Service Manager, Manajer Operasional, Finance, HO, ...) berjalan paralel,
 * boleh disetujui siapa saja lebih dulu dan bersamaan. Dokumen selesai (FINISH)
 * setelah semua tahap tersebut menyetujui.
 */
export const PARALLEL_STATUS = 'WAITING_APPROVAL';

/** Tahap paralel = semua tahap aktif setelah tahap pertama (Kepala Bengkel). */
export function parallelSteps(mod: ModuleDef, adhActive: boolean): FlowStep[] {
  return activeSteps(mod, adhActive).slice(1);
}

/** Token persetujuan sebuah tahap. Tahap `parallel` (mis. Koordinator HO + Service Manager) butuh token per role. */
export function stepTokens(s: FlowStep): string[] {
  return s.parallel ? s.roles.map((r) => `${s.status}:${r}`) : [s.status];
}

export function stepDone(s: FlowStep, approvals: string[] | null | undefined): boolean {
  const done = approvals || [];
  return stepTokens(s).every((t) => done.includes(t));
}

type DocLike = {
  status: string;
  cabang_id: number | string;
  parallel_approvals?: string[] | null;
  adh_approval_active?: number | boolean | string | null;
};

/** Tahap paralel yang belum disetujui. */
export function pendingSteps(mod: ModuleDef, doc: DocLike): FlowStep[] {
  return parallelSteps(mod, !!Number(doc.adh_approval_active)).filter((s) => !stepDone(s, doc.parallel_approvals));
}

/**
 * Konversi status berjenjang lama (WAITING_ADH/HO/OPERATIONAL/FINANCE) ke status paralel:
 * tahap sebelum status lama dianggap sudah disetujui.
 * `roleApprovals` = isi parallel_approvals lama (berisi nama role untuk tahap `parallel`).
 */
export function legacyApprovals(mod: ModuleDef, adhActive: boolean, legacyStatus: string, roleApprovals: string[] = []): string[] {
  const steps = parallelSteps(mod, adhActive);
  const idx = steps.findIndex((s) => s.status === legacyStatus);
  if (idx === -1) return [];
  const out = steps.slice(0, idx).flatMap(stepTokens);
  const cur = steps[idx];
  if (cur.parallel) for (const r of roleApprovals) if (cur.roles.includes(r as Role)) out.push(`${cur.status}:${r}`);
  return out;
}

export function findStep(mod: ModuleDef, status: string) {
  return mod.steps.find((s) => s.status === status);
}

/** Tahap yang dapat disetujui user ini sekarang (kosong = tidak ada aksi). */
export function actionableSteps(
  mod: ModuleDef,
  doc: DocLike,
  user: { role: Role; cabang_ids: (number | string)[] },
  opts: { allowSuperAdmin?: boolean } = {},
): FlowStep[] {
  const superAdmin = !!opts.allowSuperAdmin && user.role === 'SUPER_ADMIN';
  if (!superAdmin && isBranchRole(user.role) && !user.cabang_ids.map(String).includes(String(doc.cabang_id))) return [];
  const approvals = doc.parallel_approvals || [];
  if (doc.status === PARALLEL_STATUS) {
    const pending = pendingSteps(mod, doc);
    // Super Admin menyetujui satu tahap per klik (tahap tertunda pertama)
    if (superAdmin) return pending.slice(0, 1);
    return pending.filter((s) => s.roles.includes(user.role) && !(s.parallel && approvals.includes(`${s.status}:${user.role}`)));
  }
  const step = findStep(mod, doc.status);
  if (!step) return [];
  if (superAdmin) return [step];
  if (!step.roles.includes(user.role)) return [];
  if (step.parallel && (approvals.includes(user.role) || approvals.includes(`${step.status}:${user.role}`))) return [];
  return [step];
}

/** Nama approver yang ditampilkan untuk role pada tahap paralel (mis. tombol "Setujui sbg ..."). */
const APPROVER_LABEL: Partial<Record<Role, string>> = { SERVICE_MANAGER: 'Service Manager', ADH: 'ADH' };
export const approverLabel = (r: Role) => APPROVER_LABEL[r] || ROLE_LABELS[r] || r;

/**
 * Label "Setujui sebagai ..." untuk user yang login: selalu role user itu sendiri, bukan nama tahap.
 * Tahap `parallel` (mis. Koordinator HO + Service Manager) disetujui per role, dan tahap dengan beberapa role
 * (mis. HO di Cancel Invoice) cukup disetujui salah satu role, jadi menampilkan gabungan nama role menyesatkan.
 * Super Admin menyetujui seluruh tahap sekaligus, jadi label tahap tetap utuh.
 */
export function approveAsLabels(
  mod: ModuleDef,
  doc: DocLike,
  user: { role: Role; cabang_ids: (number | string)[] },
  opts: { allowSuperAdmin?: boolean } = {},
): string[] {
  const steps = actionableSteps(mod, doc, user, opts);
  if (!steps.length) return [];
  if (user.role !== 'SUPER_ADMIN') return [approverLabel(user.role)];
  return [...new Set(steps.map((s) => s.label))];
}

/** Approver yang masih ditunggu. Tahap `parallel` dirinci per role yang belum menyetujui. */
export function waitingLabels(mod: ModuleDef, doc: DocLike): string[] {
  if (doc.status !== PARALLEL_STATUS) {
    const s = findStep(mod, doc.status);
    return s ? [s.label] : [];
  }
  const approvals = doc.parallel_approvals || [];
  const out: string[] = [];
  for (const s of pendingSteps(mod, doc)) {
    if (!s.parallel) out.push(s.label);
    else for (const r of s.roles) if (!approvals.includes(`${s.status}:${r}`)) out.push(approverLabel(r));
  }
  return out;
}

/** Gabung daftar nama: "A", "A dan B", "A, B dan C". */
export const joinNames = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} dan ${xs[xs.length - 1]}`);

/**
 * Label status untuk ditampilkan. Approval paralel dirinci per approver yang belum menyetujui,
 * mis. "Menunggu Approval (Service Manager, Manajer Operasional dan Manajer Finance)".
 */
export function docStatusLabel(mod: ModuleDef, doc: DocLike): string {
  if (doc.status === PARALLEL_STATUS) {
    const waiting = waitingLabels(mod, doc);
    if (waiting.length) return `Menunggu Approval (${joinNames(waiting)})`;
  }
  // Tanpa approval Kabeng: tahap pertama hanya penanda pengajuan dikirim
  if (mod.autoSubmitApprove && doc.status === mod.steps[0]?.status) return 'Diajukan';
  return STATUS_LABELS[doc.status] || doc.status;
}

type LogLike = { action: string; status_from?: string | null; status_to?: string | null; role?: string | null };

/**
 * Label status_to untuk setiap baris riwayat. Progres approval paralel diputar ulang dari riwayat,
 * sehingga baris "Menunggu Approval" menampilkan approver yang BELUM menyetujui pada saat itu.
 */
export function historyStatusLabels(mod: ModuleDef, doc: DocLike, logs: LogLike[]): (string | null)[] {
  const first = activeSteps(mod, !!Number(doc.adh_approval_active))[0]?.status;
  let done = new Set<string>();
  const approves: { tokens: string[] }[] = [];
  return logs.map((l) => {
    const from = l.status_from || '';
    const to = l.status_to || '';
    // Pengajuan (ulang) & rollback ke Kepala Bengkel mengosongkan progres paralel (sama seperti server)
    if (l.action === 'SUBMIT' || l.action === 'RESUBMIT' || (l.action === 'ROLLBACK' && to === first)) done = new Set();
    if (l.action === 'APPROVE') {
      const step = findStep(mod, from);
      if (step && from !== first) {
        const own = step.parallel && l.role !== 'SUPER_ADMIN';
        const tokens = own ? [`${step.status}:${l.role}`] : stepTokens(step);
        tokens.forEach((t) => done.add(t));
        approves.push({ tokens });
      } else if (from === first) done = new Set();
    } else if (l.action === 'ROLLBACK' && to === PARALLEL_STATUS && (from === PARALLEL_STATUS || from === 'FINISH')) {
      for (let i = approves.length - 1; i >= 0; i--) {
        if (approves[i].tokens.some((t) => done.has(t))) {
          approves[i].tokens.forEach((t) => done.delete(t));
          break;
        }
      }
    }
    if (!to) return null;
    return docStatusLabel(mod, { ...doc, status: to, parallel_approvals: [...done] });
  });
}

/** Apakah user dengan role & cabang ini wajib bertindak atas dokumen. */
export function canActOnStep(
  mod: ModuleDef,
  doc: DocLike,
  user: { role: Role; cabang_ids: (number | string)[] },
  opts: { allowSuperAdmin?: boolean } = {},
): boolean {
  return actionableSteps(mod, doc, user, opts).length > 0;
}

/** Status dokumen yang mungkin menunggu tindakan role ini. */
export function statusesForRole(mod: ModuleDef, role: Role): string[] {
  const out = new Set<string>();
  mod.steps.forEach((s, i) => {
    if (s.roles.includes(role)) out.add(i === 0 ? s.status : PARALLEL_STATUS);
  });
  return [...out];
}

export const TRIGGER_EVENTS = [
  'ADMIN_REQUEST',
  'ADH_APPROVE',
  'KABENG_APPROVE',
  'HO_DECISION',
  'EXPENSE_SUBMIT',
  'EXPENSE_KABENG_APPROVE',
  'EXPENSE_FINISH',
  'THIRD_PARTY_SUBMIT',
  'THIRD_PARTY_KABENG_APPROVE',
  'THIRD_PARTY_FINISH',
  'MEDIATOR_SUBMIT',
  'MEDIATOR_KABENG_APPROVE',
  'MEDIATOR_FINISH',
  'SPAREPART_SUBMIT',
  'SPAREPART_KABENG_APPROVE',
  'SPAREPART_FINISH',
  'SERVICE_ACTIVITY_SUBMIT',
  'SERVICE_ACTIVITY_KABENG_APPROVE',
  'SERVICE_ACTIVITY_HO_APPROVE',
  'SERVICE_ACTIVITY_FINISH',
  'SPAREPART_STOCK_SUBMIT',
  'SPAREPART_STOCK_FINISH',
  'PROMO_SUBMIT',
  'PROMO_KABENG_APPROVE',
  'PROMO_FINISH',
  'REQUEST_REVISION',
  'REQUEST_REJECT',
] as const;
export type TriggerEvent = (typeof TRIGGER_EVENTS)[number];

export const ROLLBACK_MAX_DAYS = 15;

/** Catatan riwayat untuk persetujuan tahap pertama yang dibuat sistem saat pengajuan dikirim (bukan keputusan approver) */
export const AUTO_APPROVE_NOTES = {
  submit: 'Diajukan: langsung masuk approval paralel',
  kabeng: 'Disetujui otomatis: pengajuan dibuat oleh Kepala Bengkel',
};

/** Sumber data untuk field lookup (autocomplete) */
export const LOOKUPS: Record<
  LookupKey,
  { table: string; value: string; label: string; sub?: string; where?: string; freeText?: boolean }
> = {
  expense_categories_bengkel: { table: 'expense_categories', value: 'id', label: 'nama_kategori', sub: 'no_akun', where: "jenis = 'BENGKEL' AND status = 'ACTIVE'" },
  expense_categories_pihak_ketiga: { table: 'expense_categories', value: 'id', label: 'nama_kategori', sub: 'no_akun', where: "jenis = 'PIHAK_KETIGA' AND status = 'ACTIVE'" },
  expense_categories_kegiatan: { table: 'expense_categories', value: 'id', label: 'nama_kategori', sub: 'no_akun', where: "status = 'ACTIVE' AND is_service_activity = 1" },
  master_items: { table: 'master_items', value: 'nama_item', label: 'nama_item', sub: 'kategori', where: "status = 'ACTIVE'", freeText: true },
  master_parts: { table: 'master_parts', value: 'part_number', label: 'part_number', sub: 'description', freeText: true },
  vendors: { table: 'vendors', value: 'id', label: 'name', sub: 'phone_number' },
  mediators: { table: 'mediators', value: 'id', label: 'nama', sub: 'no_hp', where: 'is_active = 1' },
  incentive_categories: { table: 'incentive_categories', value: 'id', label: 'name' },
  alasan_cancel: { table: 'alasan_cancel', value: 'alasan', label: 'alasan', sub: 'keterangan', freeText: true },
};
