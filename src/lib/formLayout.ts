// Tata letak halaman form pengajuan per modul: pembagian bagian (kartu bernomor),
// mode tampilan rincian item, field ringkasan, dan aturan tampil/wajib bersyarat.
import { multiValues, type ModuleKey } from '../../shared/config';

export type H = Record<string, any>;

export interface FormSection {
  key: string;
  title: string;
  desc?: string;
  /** Nama field header. '__cabang' = pemilih cabang. */
  fields?: string[];
  /** Bagian ini berisi rincian item */
  items?: boolean;
  /** Panel KPI kegiatan servis */
  kpi?: boolean;
  /** Gerbang Fee Mediator: cabang penugasan + validasi mediator (bagian di bawahnya terkunci sampai valid) */
  gate?: boolean;
  /** Desktop (lg): bagian half yang berurutan ditampilkan berdampingan 2 kolom */
  half?: boolean;
}

export interface SummaryLine {
  label: string;
  get: (h: H) => number;
  kind?: 'money' | 'number';
}

export interface FormLayout {
  sections: FormSection[];
  /** table = grid baris (desktop); cards = kartu per baris (kolom banyak) */
  itemMode: 'table' | 'cards';
  /** Kolom item yang tidak ditampilkan di grid desktop (tetap tersimpan) */
  hideInGrid?: string[];
  /** Field item yang menjadi judul kartu / ringkasan baris */
  itemTitleField?: string;
  /** Field subtotal baris yang ditampilkan menonjol */
  itemTotalField?: string;
  /** Baris tambahan di panel ringkasan (selain total utama) */
  summary?: SummaryLine[];
  /** Label tombol tambah baris (default "Tambah baris") */
  addLabel?: string;
  /** Field disembunyikan bila kondisi false */
  visibleWhen?: Record<string, (h: H) => boolean>;
  /** Field wajib tambahan bila kondisi true */
  requiredWhen?: Record<string, (h: H) => boolean>;
  /**
   * Validasi tambahan di form (ditampilkan di bawah field). Kunci = nama field header,
   * atau `<indeks baris>:<field item>` untuk field item.
   */
  check?: (h: H, items: H[]) => Record<string, string>;
  /** Saat field item diubah (`patch`), kembalikan field lain yang ikut disesuaikan. `it` = baris setelah patch. */
  itemPatch?: (it: H, patch: H) => H;
}

const n = (v: unknown) => Number(v) || 0;
const r2 = (v: number) => Math.round(v * 100) / 100;
const has = (v: unknown) => v !== null && v !== undefined && v !== '';
const isCash = (h: H) => String(h.payment_method || '').toUpperCase() === 'CASH';
const isSumberLain = (h: H) => h.sumber_barang === 'Lainnya';
const isMetodeLain = (h: H) => multiValues(h.metode_sosialisasi).includes('Lainnya');
const d10 = (v: unknown) => String(v ?? '').slice(0, 10);

export const FORM_LAYOUTS: Record<ModuleKey, FormLayout> = {
  workshop: {
    sections: [
      { key: 'info', title: 'Informasi Pengajuan', desc: 'Cabang dan tanggal deklarasi', fields: ['__cabang', 'tanggal_deklarasi'] },
      { key: 'items', title: 'Rincian Pengeluaran', desc: 'Daftar pengeluaran operasional bengkel', items: true },
      { key: 'att', title: 'Lampiran Bukti', desc: 'Foto nota (dikompres otomatis < 150 KB) atau PDF maks 5 MB', fields: ['lampiran_url'] },
    ],
    itemMode: 'table',
    itemTitleField: 'item_keterangan',
    itemTotalField: 'subtotal',
  },
  third_party: {
    sections: [
      { key: 'info', title: 'Informasi Pengajuan', desc: 'Cabang dan tanggal deklarasi', fields: ['__cabang', 'tanggal_deklarasi'] },
      { key: 'items', title: 'Rincian Pekerjaan Pihak Ke-3', desc: 'Satu baris untuk setiap pekerjaan vendor', items: true },
      { key: 'att', title: 'Lampiran Bukti', desc: 'Nota vendor: foto (dikompres otomatis < 150 KB) atau PDF maks 5 MB', fields: ['lampiran_url'] },
    ],
    itemMode: 'cards',
    hideInGrid: ['nama_vendor'],
    itemTitleField: 'item_pekerjaan',
    itemTotalField: 'subtotal_beli',
    summary: [
      { label: 'Total Jual', get: (h) => n(h.grand_total_jual) },
      { label: 'Margin', get: (h) => n(h.grand_total_jual) - n(h.grand_total_beli) },
    ],
  },
  sparepart: {
    sections: [
      { key: 'info', title: 'Informasi Pengajuan', desc: 'Cabang dan tanggal pengajuan', fields: ['__cabang', 'tanggal'] },
      {
        key: 'items',
        title: 'Vendor & Daftar Spare Part',
        desc: 'Satu kotak per Nomor APR; 1 vendor boleh punya beberapa Nomor APR',
        items: true,
      },
      { key: 'att', title: 'Lampiran', desc: 'Dokumen APR / penawaran supplier', fields: ['lampiran_url'] },
    ],
    itemMode: 'cards',
    itemTitleField: 'description',
    itemTotalField: 'subtotal',
    // Cost & Harga Jual bisa diketik langsung; persen terkait menyesuaikan, dan sebaliknya
    itemPatch(it, p) {
      const out: H = {};
      const het = n(it.harga_het);
      if ('harga_het' in p || 'diskon' in p) out.cost = r2(het * (1 - n(it.diskon) / 100));
      if ('cost' in p && het && has(it.cost)) out.diskon = r2((1 - n(it.cost) / het) * 100);
      const cost = 'cost' in out ? out.cost : n(it.cost);
      if ('harga_het' in p || 'diskon' in p || 'cost' in p || 'up_harga' in p) out.harga_jual = r2(cost * (1 + n(it.up_harga) / 100));
      if ('harga_jual' in p && cost && has(it.harga_jual)) out.up_harga = r2((n(it.harga_jual) / cost - 1) * 100);
      return out;
    },
    summary: [
      { label: 'Total Jual', get: (h) => n(h.grand_total_jual) },
      { label: 'Margin', get: (h) => n(h.grand_total_jual) - n(h.grand_total_cost) },
    ],
  },
  mediator: {
    sections: [
      {
        key: 'gate',
        title: 'Cabang Penugasan & Mediator',
        desc: 'Pilih cabang lalu mediator terdaftar; bagian berikutnya terbuka setelah mediator valid',
        gate: true,
        fields: ['__cabang', 'mediator_id'],
      },
      {
        key: 'detail',
        title: 'Detail Pengajuan & Referensi',
        desc: 'Alamat terisi otomatis dari data mediator, dapat disesuaikan',
        fields: ['alamat_instansi', 'lokasi_event', 'tanggal', 'kategori_insentif_id', 'fee_perunit'],
      },
      { key: 'items', title: 'Rincian Unit Referensi', desc: 'Nominal fee otomatis = Fee Per Unit', items: true },
      {
        key: 'pay',
        title: 'Metode Pembayaran',
        desc: 'Transfer ke rekening mediator atau tunai',
        fields: ['payment_method', 'bank_name', 'bank_account_no', 'bank_account_name', 'alasan_cash'],
      },
    ],
    itemMode: 'table',
    itemTitleField: 'no_invoice',
    itemTotalField: 'nominal_fee',
    addLabel: 'Add Unit',
    summary: [{ label: 'Total Referensi', get: (h) => n(h.total_unit), kind: 'number' }],
    visibleWhen: {
      alasan_cash: isCash,
      bank_name: (h) => !isCash(h),
      bank_account_no: (h) => !isCash(h),
      bank_account_name: (h) => !isCash(h),
    },
    requiredWhen: {
      alasan_cash: isCash,
      bank_name: (h) => !isCash(h),
      bank_account_no: (h) => !isCash(h),
      bank_account_name: (h) => !isCash(h),
    },
  },
  service_activity: {
    sections: [
      { key: 'info', title: 'Informasi Kegiatan', desc: 'Nama, kategori, dan PIC kegiatan', fields: ['__cabang', 'tanggal_deklarasi', 'nama_kegiatan', 'kategori_kegiatan', 'nama_pic', 'no_hp_pic'], half: true },
      { key: 'when', title: 'Jadwal & Lokasi', desc: 'Waktu, tempat kegiatan, dan tim peserta', fields: ['tanggal_mulai', 'tanggal_selesai', 'lokasi_kegiatan', 'nama_instansi_mitra', 'tim_peserta'], half: true },
      { key: 'kpi', title: 'Target vs Realisasi', desc: 'Pencapaian unit entry dan revenue', kpi: true, fields: ['target_unit_entry', 'actual_unit_entry', 'target_revenue', 'pendapatan_jasa', 'pendapatan_part'] },
      { key: 'items', title: 'Rincian Biaya Kegiatan', desc: 'Semua pengeluaran selama kegiatan', items: true },
      { key: 'notes', title: 'Catatan Hasil & Lampiran', desc: 'Evaluasi kegiatan; foto bukti wajib, maks 2 foto', fields: ['catatan_hasil', 'lampiran_url'] },
    ],
    itemMode: 'table',
    itemTitleField: 'keterangan',
    itemTotalField: 'subtotal',
    summary: [
      { label: 'Actual Revenue', get: (h) => n(h.actual_revenue) },
      { label: 'Laba Operasional', get: (h) => n(h.laba_operasional) },
    ],
  },
  sparepart_stock: {
    sections: [
      { key: 'info', title: 'Informasi Pengajuan', desc: 'Cabang, tanggal, dan sumber barang', fields: ['__cabang', 'tanggal', 'sumber_barang', 'sumber_lainnya'] },
      { key: 'items', title: 'Rincian Item', desc: 'Part dari Master Spare Part terisi otomatis; Sub Total = Qty × Harga Jual', items: true },
      { key: 'att', title: 'Lampiran', desc: 'Opsional: foto (dikompres otomatis < 150 KB) atau PDF maks 5 MB', fields: ['lampiran_url'] },
    ],
    itemMode: 'table',
    itemTitleField: 'description',
    itemTotalField: 'subtotal',
    summary: [
      { label: 'Total Qty', get: (h) => n(h.total_qty), kind: 'number' },
      { label: 'Total Harga Beli', get: (h) => n(h.grand_total_beli) },
    ],
    visibleWhen: { sumber_lainnya: isSumberLain },
    requiredWhen: { sumber_lainnya: isSumberLain },
  },
  promo: {
    sections: [
      { key: 'info', title: 'Informasi Promo', desc: 'Cabang, nama promo, dan target konsumen', fields: ['__cabang', 'tanggal', 'kepala_bengkel', 'nama_promo', 'target_konsumen'], half: true },
      { key: 'when', title: 'Periode & Sosialisasi', desc: 'Kapan promo disosialisasikan dan berlaku', fields: ['sosialisasi_mulai', 'sosialisasi_selesai', 'berlaku_mulai', 'berlaku_selesai', 'metode_sosialisasi', 'metode_lainnya'], half: true },
      { key: 'cost', title: 'Biaya Promosi', desc: 'Total Estimasi = Biaya Promosi / Unit × Target UE', fields: ['biaya_per_unit', 'target_ue', 'total_estimasi_biaya'] },
      { key: 'items', title: 'Part yang Dipromosikan', desc: 'Part dari Master Spare Part (HET terisi otomatis); Potongan = HET × Diskon', items: true },
      { key: 'sk', title: 'Syarat & Ketentuan dan Materi Desain', desc: 'Materi desain wajib minimal 1 gambar, maks 2, dikompres otomatis < 100 KB', fields: ['syarat_ketentuan', 'materi_desain_url', 'lampiran_url'] },
    ],
    itemMode: 'table',
    itemTitleField: 'item_name',
    itemTotalField: 'harga_promo',
    summary: [
      { label: 'Biaya / Unit', get: (h) => n(h.biaya_per_unit) },
      { label: 'Target UE', get: (h) => n(h.target_ue), kind: 'number' },
    ],
    visibleWhen: { metode_lainnya: isMetodeLain },
    requiredWhen: { metode_lainnya: isMetodeLain },
    check(h, items) {
      const e: Record<string, string> = {};
      if (has(h.sosialisasi_mulai) && has(h.sosialisasi_selesai) && d10(h.sosialisasi_selesai) < d10(h.sosialisasi_mulai)) e.sosialisasi_selesai = 'Tidak boleh sebelum tanggal mulai';
      if (has(h.berlaku_mulai) && has(h.berlaku_selesai) && d10(h.berlaku_selesai) < d10(h.berlaku_mulai)) e.berlaku_selesai = 'Tidak boleh sebelum tanggal mulai';
      if (has(h.berlaku_mulai) && has(h.sosialisasi_mulai) && d10(h.berlaku_mulai) < d10(h.sosialisasi_mulai)) e.berlaku_mulai = 'Tidak boleh sebelum periode sosialisasi dimulai';
      if (has(h.biaya_per_unit) && !(n(h.biaya_per_unit) > 0)) e.biaya_per_unit = 'Harus lebih dari 0';
      if (has(h.target_ue) && !(n(h.target_ue) > 0)) e.target_ue = 'Harus lebih dari 0';
      const seen = new Map<string, number>();
      items.forEach((it, i) => {
        const pn = String(it.part_number ?? '').trim().toUpperCase().replace(/\s+/g, '');
        if (pn) {
          if (seen.has(pn)) e[`${i}:part_number`] = `Sudah ada di baris ${seen.get(pn)! + 1}`;
          else seen.set(pn, i);
        }
        if (has(it.het) && !(n(it.het) > 0)) e[`${i}:het`] = 'Harus lebih dari 0';
        if (has(it.diskon_persen) && (n(it.diskon_persen) <= 0 || n(it.diskon_persen) > 100)) e[`${i}:diskon_persen`] = 'Antara 1 dan 100%';
      });
      return e;
    },
  },
  cancel_invoice: {
    sections: [
      { key: 'inv', title: 'Data Invoice', desc: 'Invoice yang akan dibatalkan', fields: ['__cabang', 'tanggal_invoice', 'no_work_order', 'amount', 'no_invoice', 'no_invoice_2'], half: true },
      { key: 'cust', title: 'Konsumen & Kendaraan', desc: 'Identitas konsumen, unit, dan alasan pembatalan', fields: ['nama_konsumen', 'no_polisi', 'alasan_cancel'], half: true },
    ],
    itemMode: 'table',
  },
};
