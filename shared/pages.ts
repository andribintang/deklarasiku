// Daftar halaman aplikasi yang bisa dipilih sebagai target Popup Pengumuman.
// Path harus sama persis dengan rute di src/App.tsx (dicocokkan dengan location.pathname).

export interface AppPage {
  path: string;
  label: string;
  group: string;
}

export const APP_PAGES: AppPage[] = [
  { path: '/', label: 'Dashboard', group: 'Utama' },
  { path: '/approval-center', label: 'Approval Center', group: 'Utama' },
  { path: '/monitor', label: 'Monitoring', group: 'Utama' },

  { path: '/workshop-expenses', label: 'Deklarasi Bengkel', group: 'Pengajuan' },
  { path: '/workshop-expenses/new', label: 'Deklarasi Bengkel: Form Baru', group: 'Pengajuan' },
  { path: '/third-party-expenses', label: 'Jasa Pihak Ke-3', group: 'Pengajuan' },
  { path: '/third-party-expenses/new', label: 'Jasa Pihak Ke-3: Form Baru', group: 'Pengajuan' },
  { path: '/sparepart-purchases', label: 'Pembelian Spare Part', group: 'Pengajuan' },
  { path: '/sparepart-purchases/new', label: 'Pembelian Spare Part: Form Baru', group: 'Pengajuan' },
  { path: '/sparepart-stock', label: 'Input Stok Spare Part', group: 'Pengajuan' },
  { path: '/sparepart-stock/new', label: 'Input Stok Spare Part: Form Baru', group: 'Pengajuan' },
  { path: '/workshop-promos', label: 'Promo Bengkel', group: 'Pengajuan' },
  { path: '/workshop-promos/new', label: 'Promo Bengkel: Form Baru', group: 'Pengajuan' },
  { path: '/external-incentives', label: 'Fee Mediator', group: 'Pengajuan' },
  { path: '/external-incentives/new', label: 'Fee Mediator: Form Baru', group: 'Pengajuan' },
  { path: '/service-activities', label: 'Kegiatan Servis', group: 'Pengajuan' },
  { path: '/service-activities/new', label: 'Kegiatan Servis: Form Baru', group: 'Pengajuan' },
  { path: '/submit', label: 'Cancel Invoice', group: 'Pengajuan' },
  { path: '/submit/new', label: 'Cancel Invoice: Form Baru', group: 'Pengajuan' },

  { path: '/reports/branches', label: 'Rekap Bulanan Cabang', group: 'Laporan' },
  { path: '/reports/accounts', label: 'Pengeluaran per Akun', group: 'Laporan' },
  { path: '/reports/approvals', label: 'Kinerja Approval', group: 'Laporan' },
  { path: '/expenses/reports', label: 'Report Deklarasi', group: 'Laporan' },
  { path: '/expenses/item-report', label: 'Detail Item Bengkel', group: 'Laporan' },
  { path: '/expenses/daily-report', label: 'Laporan Harian', group: 'Laporan' },
  { path: '/reports/workshop', label: 'Rekap Bengkel', group: 'Laporan' },
  { path: '/reports/third-party', label: 'Rekap Pihak Ke-3', group: 'Laporan' },
  { path: '/reports/sparepart', label: 'Laporan Spare Part', group: 'Laporan' },
  { path: '/reports/sparepart-stock', label: 'Laporan Input Stok', group: 'Laporan' },
  { path: '/reports/promo', label: 'Laporan Promo', group: 'Laporan' },
  { path: '/reports/mediator', label: 'Laporan Fee Mediator', group: 'Laporan' },
  { path: '/reports/service-activity', label: 'Laporan Kegiatan Servis', group: 'Laporan' },
  { path: '/reports/cancel-invoice', label: 'Rekap Cancel Invoice', group: 'Laporan' },
  { path: '/reports', label: 'Report Cancel Invoice', group: 'Laporan' },

  { path: '/expenses/master-items', label: 'Master Item', group: 'Master Data' },
  { path: '/spareparts/master', label: 'Master Spare Part', group: 'Master Data' },
  { path: '/vendors', label: 'Vendor / Supplier', group: 'Master Data' },
  { path: '/incentives/mediators', label: 'Data Mediator', group: 'Master Data' },
  { path: '/expenses/categories', label: 'Kategori & No. Akun', group: 'Master Data' },
  { path: '/incentives/categories', label: 'Kategori Fee Mediator', group: 'Master Data' },
  { path: '/reasons/cancel', label: 'Alasan Cancel', group: 'Master Data' },
  { path: '/employees', label: 'Karyawan', group: 'Master Data' },

  { path: '/management', label: 'Manajemen', group: 'Sistem' },
  { path: '/settings', label: 'Pengaturan', group: 'Sistem' },
  { path: '/templates', label: 'Template WA', group: 'Sistem' },
  { path: '/user-guide', label: 'Panduan', group: 'Sistem' },
  { path: '/profile', label: 'Profil Saya', group: 'Sistem' },
];

/** Pecah nilai target_pages (dipisah koma) menjadi daftar path. */
export const splitPages = (v: unknown) =>
  String(v ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

export const pageLabel = (path: string) => APP_PAGES.find((p) => p.path === path)?.label || path;
