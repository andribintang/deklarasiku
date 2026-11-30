// Tata letak halaman form pengajuan per modul: pembagian bagian (kartu bernomor),
// mode tampilan rincian item, field ringkasan, dan aturan tampil/wajib bersyarat.
import type { ModuleKey } from '../../shared/config';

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
  /** Kartu profil mediator */
  mediatorCard?: boolean;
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
  /** Field disembunyikan bila kondisi false */
  visibleWhen?: Record<string, (h: H) => boolean>;
  /** Field wajib tambahan bila kondisi true */
  requiredWhen?: Record<string, (h: H) => boolean>;
}

const n = (v: unknown) => Number(v) || 0;
const isCash = (h: H) => String(h.payment_method || '').toUpperCase() === 'CASH';

export const FORM_LAYOUTS: Record<ModuleKey, FormLayout> = {
  workshop: {
    sections: [
      { key: 'info', title: 'Informasi Pengajuan', desc: 'Cabang, tanggal, dan keterangan deklarasi', fields: ['__cabang', 'tanggal_deklarasi', 'keterangan'] },
      { key: 'items', title: 'Rincian Pengeluaran', desc: 'Daftar pengeluaran operasional bengkel', items: true },
      { key: 'att', title: 'Lampiran Bukti', desc: 'Foto nota atau PDF, maksimal 5 MB', fields: ['lampiran_url'] },
    ],
    itemMode: 'table',
    itemTitleField: 'item_keterangan',
    itemTotalField: 'subtotal',
  },
  third_party: {
    sections: [
      { key: 'info', title: 'Informasi Pengajuan', desc: 'Cabang, tanggal, dan keterangan deklarasi', fields: ['__cabang', 'tanggal_deklarasi', 'keterangan'] },
      { key: 'items', title: 'Rincian Pekerjaan Pihak Ke-3', desc: 'Satu baris untuk setiap pekerjaan vendor', items: true },
      { key: 'att', title: 'Lampiran Bukti', desc: 'Nota vendor atau PDF, maksimal 5 MB', fields: ['lampiran_url'] },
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
      { key: 'info', title: 'APR & Supplier', desc: 'Data APR dan supplier pembelian', fields: ['__cabang', 'tanggal', 'nomor_apr', 'supplier_id'] },
      { key: 'items', title: 'Daftar Spare Part', desc: 'Ketik part number, deskripsi & HET terisi otomatis', items: true },
      { key: 'att', title: 'Lampiran', desc: 'Dokumen APR / penawaran supplier', fields: ['lampiran_url'] },
    ],
    itemMode: 'cards',
    itemTitleField: 'description',
    itemTotalField: 'subtotal',
    summary: [
      { label: 'Total Jual', get: (h) => n(h.grand_total_jual) },
      { label: 'Margin', get: (h) => n(h.grand_total_jual) - n(h.grand_total_cost) },
    ],
  },
  mediator: {
    sections: [
      { key: 'info', title: 'Data Pengajuan', desc: 'Kategori insentif dan customer/instansi', fields: ['__cabang', 'tanggal', 'kategori_insentif_id', 'nama_customer', 'alamat_instansi', 'lokasi_event'] },
      {
        key: 'pay',
        title: 'Mediator & Pembayaran',
        desc: 'Pilih mediator, rekening terisi otomatis',
        mediatorCard: true,
        fields: ['mediator_id', 'fee_perunit', 'payment_method', 'alasan_cash', 'bank_name', 'bank_account_no', 'bank_account_name', 'ktp_url'],
      },
      { key: 'items', title: 'Daftar Unit / Invoice', desc: 'Nominal fee otomatis mengikuti fee per unit', items: true },
    ],
    itemMode: 'table',
    itemTitleField: 'no_invoice',
    itemTotalField: 'nominal_fee',
    summary: [{ label: 'Total Unit', get: (h) => n(h.total_unit), kind: 'number' }],
    visibleWhen: {
      alasan_cash: isCash,
      bank_name: (h) => !isCash(h),
      bank_account_no: (h) => !isCash(h),
      bank_account_name: (h) => !isCash(h),
    },
    requiredWhen: { alasan_cash: isCash },
  },
  service_activity: {
    sections: [
      { key: 'info', title: 'Informasi Kegiatan', desc: 'Nama, kategori, dan PIC kegiatan', fields: ['__cabang', 'tanggal_deklarasi', 'nama_kegiatan', 'kategori_kegiatan', 'nama_pic', 'no_hp_pic'] },
      { key: 'when', title: 'Jadwal & Lokasi', desc: 'Waktu pelaksanaan dan tempat kegiatan', fields: ['tanggal_mulai', 'tanggal_selesai', 'lokasi_kegiatan', 'nama_instansi_mitra'] },
      { key: 'team', title: 'Tim Peserta', desc: 'Satu nama per baris: Nama - Jabatan', fields: ['tim_peserta'] },
      { key: 'kpi', title: 'Target vs Realisasi', desc: 'Pencapaian unit entry dan revenue', kpi: true, fields: ['target_unit_entry', 'actual_unit_entry', 'target_revenue', 'pendapatan_jasa', 'pendapatan_part'] },
      { key: 'items', title: 'Rincian Biaya Kegiatan', desc: 'Semua pengeluaran selama kegiatan', items: true },
      { key: 'notes', title: 'Catatan Hasil & Lampiran', desc: 'Evaluasi kegiatan dan dokumentasi', fields: ['catatan_hasil', 'lampiran_url'] },
    ],
    itemMode: 'table',
    itemTitleField: 'keterangan',
    itemTotalField: 'subtotal',
    summary: [
      { label: 'Actual Revenue', get: (h) => n(h.actual_revenue) },
      { label: 'Laba Operasional', get: (h) => n(h.laba_operasional) },
    ],
  },
  cancel_invoice: {
    sections: [
      { key: 'inv', title: 'Data Invoice', desc: 'Invoice yang akan dibatalkan', fields: ['__cabang', 'tanggal_invoice', 'no_work_order', 'no_invoice', 'no_invoice_2', 'amount'] },
      { key: 'cust', title: 'Konsumen & Kendaraan', desc: 'Identitas konsumen dan unit', fields: ['nama_konsumen', 'no_hp_konsumen', 'no_polisi', 'no_mesin', 'nama_mekanik'] },
      { key: 'why', title: 'Alasan & Lampiran', desc: 'Alasan pembatalan dan bukti pendukung', fields: ['alasan_cancel', 'attachment_url'] },
    ],
    itemMode: 'table',
  },
};
