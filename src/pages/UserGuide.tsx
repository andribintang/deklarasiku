// Panduan penggunaan modul pengajuan untuk Admin Cabang.
// Isi disusun dari perilaku sistem: alur status, hak ubah/kirim ulang, validasi server, lampiran, dan cetak.
// Alur approval per modul dibaca langsung dari shared/config agar selalu sesuai konfigurasi.
import { useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  FilePlus2,
  FileX,
  HandCoins,
  Keyboard,
  Lightbulb,
  Package,
  PackagePlus,
  Megaphone,
  Paperclip,
  Pencil,
  Printer,
  Send,
  Truck,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { MODULES, ROLE_LABELS, type ModuleKey } from '../../shared/config';
import { useAuth } from '../context/AuthContext';
import { Button, PageHeader, StatusBadge } from '../components/ui';
import { cn } from '../lib/utils';

type FieldRow = [label: string, desc: ReactNode, required?: boolean];

interface ModuleGuide {
  icon: LucideIcon;
  menu: string;
  when: ReactNode;
  sections: { title: string; rows: FieldRow[] }[];
  attachment: ReactNode;
  rules: ReactNode[];
  print: ReactNode;
}

const GUIDES: Record<ModuleKey, ModuleGuide> = {
  workshop: {
    icon: Wrench,
    menu: 'Pengajuan › Deklarasi Bengkel',
    when: 'Untuk pengeluaran operasional bengkel yang dibayar dari kas cabang, misalnya konsumsi, ATK, bensin, kebersihan, atau perbaikan kecil.',
    sections: [
      {
        title: 'Informasi Pengajuan',
        rows: [
          ['Cabang', 'Terisi otomatis sesuai cabang Anda. Jika Anda memegang lebih dari satu cabang, pilih cabang yang benar karena tidak bisa diubah setelah dokumen dibuat.', true],
          ['Tanggal Deklarasi', 'Tanggal pengajuan dibuat.', true],
        ],
      },
      {
        title: 'Rincian Pengeluaran (satu baris per Item + Kategori)',
        rows: [
          ['Tgl Transaksi', 'Tanggal pada nota. Untuk gabungan beberapa nota, pakai tanggal nota terakhir.', true],
          ['Item / Keterangan', 'Pilih dari Master Item atau ketik bebas. Huruf otomatis kapital.', true],
          ['Kategori', 'Pilih kategori pengeluaran. No. Akun terisi otomatis dari kategori.', true],
          ['Qty dan Harga', 'Subtotal dihitung otomatis (Qty × Harga).', true],
          ['Catatan', 'Keterangan tambahan bila perlu.'],
        ],
      },
    ],
    attachment: 'Lampiran Bukti bersifat opsional: satu file foto nota (otomatis dikompres di bawah 150 KB) atau PDF maksimal 5 MB. Sangat disarankan agar Kepala Bengkel dan Service Manager bisa memeriksa.',
    rules: [
      'Item dan Kategori yang sama hanya boleh 1 baris. Contoh: 5 nota ONGKIR dijumlahkan, lalu diinput 1 baris dengan nominal total semua nota. Jika terinput dobel, muncul popup dengan tombol "Gabungkan jadi 1 baris".',
      'Grand Total = jumlah subtotal semua baris yang disetujui Kepala Bengkel.',
    ],
    print: 'Tombol Cetak di detail dokumen membuka formulir resmi lengkap dengan tanda tangan digital approver.',
  },
  third_party: {
    icon: Truck,
    menu: 'Pengajuan › Jasa Pihak Ke-3',
    when: 'Untuk biaya pekerjaan yang dikerjakan vendor luar (misalnya bubut, las, cat, towing) atas unit konsumen.',
    sections: [
      {
        title: 'Informasi Pengajuan',
        rows: [
          ['Cabang', 'Cabang pengajuan, tidak bisa diubah setelah dokumen dibuat.', true],
          ['Tanggal Deklarasi', 'Tanggal pengajuan dibuat.', true],
        ],
      },
      {
        title: 'Rincian Pekerjaan (satu baris per pekerjaan vendor)',
        rows: [
          ['Tgl Transaksi', 'Tanggal pekerjaan / nota vendor.', true],
          ['Item Pekerjaan', 'Nama pekerjaan, huruf otomatis kapital.', true],
          ['Kategori', 'Kategori jasa pihak ke-3. No. Akun terisi otomatis.', true],
          ['No. WO dan No. Polisi', 'Nomor work order dan plat kendaraan konsumen terkait.'],
          ['Vendor', <>Pilih vendor dari daftar. Jika belum ada, ketik namanya lalu klik <b>Tambah Vendor baru</b> di bawah daftar untuk mendaftarkannya langsung dari form.</>, true],
          ['Qty dan Harga Beli', 'Harga dari vendor. Subtotal Beli dihitung otomatis.', true],
          ['Harga Jual', 'Harga yang ditagihkan ke konsumen (opsional). Margin tampil di ringkasan.'],
        ],
      },
    ],
    attachment: 'Lampiran Bukti opsional: satu file nota vendor (foto otomatis dikompres di bawah 150 KB, atau PDF maksimal 5 MB).',
    rules: ['Nilai pengajuan yang disetujui adalah Total Beli. Total Jual dan Margin hanya sebagai informasi.'],
    print: 'Tombol Cetak di detail dokumen membuka formulir resmi dengan tanda tangan digital.',
  },
  sparepart: {
    icon: Package,
    menu: 'Pengajuan › Pembelian Spare Part',
    when: 'Untuk pembelian spare part ke supplier luar (APR) ketika part tidak tersedia di stok.',
    sections: [
      {
        title: 'Informasi Pengajuan',
        rows: [['Cabang dan Tanggal', 'Cabang dan tanggal pengajuan.', true]],
      },
      {
        title: 'Vendor & Daftar Spare Part',
        rows: [
          [
            'Vendor / Supplier',
            <>
              Satu pengajuan boleh berisi beberapa vendor. Setiap vendor punya kotak sendiri; klik <b>Tambah Vendor / Supplier</b> untuk menambah vendor. Jika vendor belum terdaftar, klik <b>Tambah Vendor baru</b> di daftar pilihan. Satu vendor boleh dipilih lagi di kotak lain bila Nomor APR-nya berbeda (mis. PT A dengan APR-001 dan APR-002).
            </>,
            true,
          ],
          ['Nomor APR', 'Diisi per kotak (bila sudah ada). Satu vendor boleh punya beberapa Nomor APR, masing-masing di kotak sendiri dan wajib diisi. Pasangan vendor + Nomor APR yang sama tidak boleh dobel, dan satu Nomor APR hanya untuk satu vendor.'],
          ['Part Number', 'Ketik part number. Jika ada di Master Spare Part, Deskripsi dan HET terisi otomatis. Bila tidak ditemukan, klik "Tambah item baru" untuk menyimpan part ke Master Spare Part (Part Number tidak boleh ganda; bila sudah ada, sistem memberi tahu dan Anda bisa memakai item yang ada).', true],
          ['Deskripsi dan HET', 'Nama part dan harga eceran tertinggi.', true],
          ['Diskon % / Cost', 'Cost = HET − Diskon %. Anda boleh mengetik Cost langsung, Diskon % akan menyesuaikan.'],
          ['Up Harga % / Harga Jual', 'Harga Jual = Cost + Up Harga %. Harga Jual juga boleh diketik langsung.'],
          ['Qty', 'Jumlah part. Subtotal Cost dan Subtotal Jual dihitung otomatis.', true],
        ],
      },
    ],
    attachment: 'Lampiran opsional: dokumen APR atau penawaran supplier (foto otomatis dikompres di bawah 150 KB, atau PDF maksimal 5 MB).',
    rules: [
      'Nilai pengajuan adalah Total Cost (gabungan semua vendor). Total Jual dan Margin tampil sebagai informasi.',
      'Setiap kotak vendor menampilkan subtotal sendiri; di detail dan cetakan item dikelompokkan per vendor + Nomor APR, lengkap dengan subtotalnya.',
    ],
    print: 'Tombol Cetak di detail dokumen membuka formulir resmi dengan tanda tangan digital.',
  },
  sparepart_stock: {
    icon: PackagePlus,
    menu: 'Pengajuan › Input Stok Spare Part',
    when: 'Untuk memasukkan stok spare part yang diterima cabang di luar pembelian biasa, misalnya dari Program LCR atau Program Oli Gratis.',
    sections: [
      {
        title: 'Informasi Pengajuan',
        rows: [
          ['Cabang dan Tanggal', 'Cabang dan tanggal pengajuan.', true],
          ['Sumber Barang', <>Pilih <b>Program LCR</b>, <b>Program Oli Gratis</b>, atau <b>Lainnya</b>.</>, true],
          ['Sumber Lainnya', 'Muncul dan wajib diisi bila Sumber Barang = Lainnya. Ketik sumber barangnya.'],
        ],
      },
      {
        title: 'Rincian Item (satu baris per part)',
        rows: [
          ['Part Number', 'Ketik part number. Jika ada di Master Spare Part, Description, Harga Beli (Cost) dan Harga Jual (HET) terisi otomatis. Bila tidak ditemukan, klik "Tambah item baru" untuk menyimpan part ke Master Spare Part (Part Number tidak boleh ganda; bila sudah ada, sistem memberi tahu dan Anda bisa memakai item yang ada).', true],
          ['Description', 'Nama part, huruf otomatis kapital. Boleh diubah.', true],
          ['Qty', 'Jumlah part.', true],
          ['Harga Beli', 'Opsional. Terisi dari Cost master bila ada, boleh diubah.'],
          ['Harga Jual', 'Terisi dari HET master bila ada, boleh diubah.', true],
          ['Sub Total', 'Dihitung otomatis: Qty × Harga Jual.'],
        ],
      },
    ],
    attachment: 'Lampiran opsional: foto (otomatis dikompres di bawah 150 KB) atau PDF maksimal 5 MB, misalnya surat program atau bukti terima barang.',
    rules: [
      <>Tanpa approval Kepala Bengkel: klik <b>Ajukan</b> langsung mengirim ke Koordinator HO, Service Manager, dan Manajer Finance sekaligus (paralel).</>,
      'Total = jumlah Sub Total semua baris. Total Harga Beli = jumlah Qty × Harga Beli (informasi).',
      <>Jika ditolak, pengaju bisa <b>Ubah & Kirim Ulang</b>. Selama masih menunggu approval, pengajuan tidak bisa diubah.</>,
      <>
        Setelah pengajuan <b>Selesai</b> (disetujui semua approver), Admin Cabang membuka detail dokumen dan mengisi <b>No. Good Received</b> (1 nomor per
        pengajuan, tidak boleh sama dengan pengajuan lain), lalu klik Simpan. Nomor ini tidak bisa diisi sebelum pengajuan disetujui.
      </>,
      <>
        Selama masih ada pengajuan Input Stok cabang Anda yang sudah Selesai tapi <b>No. Good Received</b>-nya kosong, cabang <b>tidak bisa membuat pengajuan
        Input Stok baru</b>. Form baru menampilkan daftar pengajuan yang harus dilengkapi.
      </>,
    ],
    print: 'No. Good Received ikut tercetak di kepala formulir bila sudah diisi. Tombol Cetak membuka formulir resmi: tabel item dengan baris TOTAL, lalu tanda tangan Diajukan oleh, Mengetahui ADH (tanda tangan basah), Koordinator HO, Service Manager, dan Manajer Finance.',
  },
  mediator: {
    icon: HandCoins,
    menu: 'Pengajuan › Fee Mediator',
    when: 'Untuk pembayaran fee kepada mediator (perantara) yang membawa unit konsumen servis ke bengkel.',
    sections: [
      {
        title: '1. Cabang Penugasan & Mediator',
        rows: [
          ['Cabang Penugasan', 'Pilih cabang terlebih dahulu. Bagian form di bawahnya terkunci sampai mediator valid.', true],
          ['Nama Mediator', <>Cari mediator yang terdaftar di cabang tersebut. Jika belum ada, klik <b>Registrasi Baru</b> lalu isi Nama, No. HP, Alamat, dan foto KTP/SIM.</>, true],
          ['Foto KTP/SIM', <>Wajib ada. Jika mediator belum punya foto KTP/SIM, form tetap terkunci; klik <b>Unggah KTP/SIM</b>. Foto dikompres otomatis.</>, true],
        ],
      },
      {
        title: '2. Detail Pengajuan & Referensi',
        rows: [
          ['Alamat / Instansi', 'Terisi otomatis dari data mediator dan boleh disesuaikan.'],
          ['Lokasi Event / Sumber', 'Contoh: Pameran Mall, Showroom, Referensi Langsung.'],
          ['Tanggal Pengajuan', 'Tanggal pengajuan fee.', true],
          ['Kategori Fee dan Fee Per Unit', 'Fee Per Unit menjadi nominal fee setiap unit.', true],
        ],
      },
      {
        title: '3. Rincian Unit Referensi',
        rows: [
          ['Plat Nomor dan No. Invoice', <>Satu baris per unit, klik <b>Add Unit</b> untuk menambah. Nominal fee setiap baris otomatis sama dengan Fee Per Unit.</>, true],
        ],
      },
      {
        title: '4. Metode Pembayaran',
        rows: [
          ['TRANSFER', 'Nama Bank, Nomor Rekening, dan Nama Pemilik Rekening wajib diisi (terisi otomatis dari data mediator bila ada).', true],
          ['CASH', 'Alasan kenapa cash wajib diisi.', true],
        ],
      },
    ],
    attachment: 'Tidak ada lampiran terpisah. Foto KTP/SIM mediator disimpan di data mediator dan dipakai ulang untuk pengajuan berikutnya.',
    rules: [
      'Nomor pengajuan berformat INC-KODECABANG-TANGGAL-4 digit acak.',
      'No. Invoice tidak boleh ganda, baik di dalam form maupun di pengajuan Fee Mediator lain yang belum ditolak. Jika ganda, sistem menampilkan daftar konflik beserta nomor pengajuannya. Hapus atau ganti baris tersebut.',
      'Grand Total Fee = jumlah unit yang disetujui × Fee Per Unit.',
      'Setelah pengajuan Selesai dan fee dibayarkan, isi Tanggal Bayar di detail pengajuan. Bisa diisi Admin Cabang, Admin HO, atau Finance.',
    ],
    print: (
      <>
        Selain <b>Cetak</b> (formulir), tersedia tombol <b>Kwitansi</b>. Kwitansi sebelum dokumen Selesai bertanda air <i>Belum Final</i>, dan
        nominal Rp 5.000.000 ke atas otomatis menampilkan kotak meterai.
      </>
    ),
  },
  service_activity: {
    icon: CalendarCheck,
    menu: 'Pengajuan › Kegiatan Servis',
    when: 'Untuk biaya kegiatan servis di luar rutinitas bengkel: Service Kunjung, Bakti Sosial, Pameran, Gathering, Service Gratis, dan sejenisnya.',
    sections: [
      {
        title: 'Informasi Kegiatan',
        rows: [
          ['Tanggal Deklarasi, Nama Kegiatan, Kategori', 'Data utama kegiatan. Teks otomatis kapital.', true],
          ['Nama PIC', 'Penanggung jawab kegiatan.', true],
          ['No. HP PIC', 'Hanya angka, contoh 08123456789.'],
        ],
      },
      {
        title: 'Jadwal & Lokasi',
        rows: [
          ['Tanggal Mulai dan Selesai', 'Periode pelaksanaan kegiatan.', true],
          ['Lokasi Kegiatan', 'Tempat kegiatan berlangsung.', true],
          ['Instansi Mitra', 'Perusahaan / instansi rekanan bila ada.'],
          ['Tim Peserta', 'Satu nama per baris dengan format: Nama - Jabatan.'],
        ],
      },
      {
        title: 'Target vs Realisasi',
        rows: [
          ['Target / Actual Unit Entry', 'Jumlah unit yang ditargetkan dan yang tercapai (angka saja).'],
          ['Target Revenue, Pendapatan Jasa, Pendapatan Part', 'Actual Revenue, persentase pencapaian, Cost per Unit, dan Laba Operasional dihitung otomatis.'],
        ],
      },
      {
        title: 'Rincian Biaya Kegiatan',
        rows: [
          ['Keterangan Biaya', 'Nama biaya, satu baris per pengeluaran.', true],
          ['Kategori', 'Opsional. No. Akun terisi otomatis.'],
          ['Qty dan Harga', 'Subtotal dihitung otomatis.', true],
        ],
      },
    ],
    attachment: (
      <>
        <b>Lampiran Bukti (Foto) wajib</b>, minimal 1 dan maksimal 2 foto kegiatan. Hanya foto (bukan PDF), dan otomatis dikompres hingga sekitar 100 KB per foto.
      </>
    ),
    rules: ['Total Pengeluaran hanya menghitung baris biaya yang disetujui Kepala Bengkel.', 'Isi Catatan Hasil sebagai evaluasi singkat kegiatan.'],
    print: 'Tombol Cetak di detail dokumen membuka formulir resmi dengan tanda tangan digital.',
  },
  promo: {
    icon: Megaphone,
    menu: 'Pengajuan › Promo Bengkel',
    when: 'Untuk mengajukan program promo spare part di bengkel (mis. diskon part untuk konsumen tertentu) beserta anggaran biaya promosinya, sebelum promo dijalankan.',
    sections: [
      {
        title: 'Informasi Promo',
        rows: [
          ['Cabang dan Tanggal Pengajuan', 'Cabang dan tanggal pengajuan.', true],
          ['Kepala Bengkel', 'Terisi otomatis dari Kepala Bengkel aktif cabang saat pengajuan disimpan.'],
          ['Nama Promo', 'Contoh: Diskon part LCR BAG.', true],
          ['Target Konsumen', 'Siapa yang mendapat promo, mis. konsumen yang melakukan Treatment LCR.', true],
        ],
      },
      {
        title: 'Periode & Sosialisasi',
        rows: [
          ['Periode Sosialisasi', 'Tanggal mulai dan s.d. promo diperkenalkan ke konsumen.', true],
          ['Masa Berlaku Promo', 'Tanggal mulai dan s.d. promo berlaku. Tidak boleh dimulai sebelum periode sosialisasi, dan tidak boleh sudah lewat saat diajukan.', true],
          ['Metode Sosialisasi', <>Klik satu atau beberapa pilihan (Spanduk / Banner, Brosur / Flyer, WhatsApp Konsumen, Media Sosial, SA di Bengkel). Pilih <b>Lainnya</b> lalu ketik metodenya bila tidak ada di daftar.</>, true],
        ],
      },
      {
        title: 'Biaya Promosi',
        rows: [
          ['Biaya Promosi / Unit', 'Diisi manual: biaya promosi untuk setiap unit konsumen.', true],
          ['Target UE dari Promosi', 'Target jumlah unit entry (bilangan bulat).', true],
          ['Total Estimasi Biaya Promosi', 'Dihitung otomatis: Biaya Promosi / Unit × Target UE.'],
        ],
      },
      {
        title: 'Part yang Dipromosikan (satu baris per part)',
        rows: [
          ['Part Number', 'Ketik part number. Jika ada di Master Spare Part, Item Name dan HET terisi otomatis. Bila tidak ditemukan, klik "Tambah item baru". Part Number yang sama tidak boleh dua kali.', true],
          ['Item Name dan HET', 'Nama part dan harga eceran tertinggi (boleh disesuaikan).', true],
          ['Diskon', 'Persentase diskon 1 sampai 100%.', true],
          ['Potongan / Unit dan Harga Promo', 'Dihitung otomatis: Potongan = HET × Diskon, Harga Promo = HET − Potongan.'],
        ],
      },
      {
        title: 'Syarat & Ketentuan dan Materi Desain',
        rows: [
          ['Syarat dan Ketentuan', 'Tulis per baris, mis. 1. Berlaku selama stok tersedia.', true],
          ['Materi Desain Promo', 'Wajib minimal 1 gambar, maksimal 2. Foto dikompres otomatis di bawah 100 KB dan ikut tercetak.', true],
        ],
      },
    ],
    attachment: 'Lampiran Pendukung opsional: foto (dikompres otomatis) atau PDF maksimal 5 MB. Lampiran ini tidak ikut dicetak.',
    rules: [
      <>Alur: Admin Cabang mengajukan, <b>Kepala Bengkel</b> memeriksa (centang setiap part) lalu menyetujui, kemudian <b>Service Manager</b> menyetujui. Jika Kepala Bengkel sendiri yang membuat, tahap Kepala Bengkel tercatat otomatis.</>,
      'Total Estimasi Biaya Promosi = Biaya Promosi / Unit × Target UE.',
      <>Jika ditolak sebelum ditandatangani Kepala Bengkel, pengaju bisa <b>Ubah & Kirim Ulang</b>.</>,
      <>Setelah masa berlaku promo berakhir, Admin Cabang atau Kepala Bengkel membuka detail promo dan mengisi <b>Actual UE</b> (jumlah unit yang datang karena promo, isi 0 bila tidak ada), lalu klik Simpan.</>,
      <>Selama masih ada promo cabang Anda yang sudah berakhir tapi <b>Actual UE</b>-nya kosong, cabang <b>tidak bisa membuat promo baru</b>.</>,
    ],
    print: 'Tombol Cetak membuka formulir A4 landscape seperti form Excel: data promo di kiri, Materi Desain Promo di kanan, tabel part, Syarat dan Ketentuan, lalu tanda tangan Diajukan Kepala Bengkel dan Disetujui Service Manager (tanpa kolom ADH). Di detail dokumen, klik ikon salin di samping Part Number untuk menyalinnya.',
  },
  cancel_invoice: {
    icon: FileX,
    menu: 'Pengajuan › Cancel Invoice',
    when: 'Untuk membatalkan faktur (invoice) yang sudah terbit, misalnya salah input atau konsumen batal.',
    sections: [
      {
        title: 'Data Invoice',
        rows: [
          ['Tanggal Invoice', 'Tanggal invoice yang dibatalkan.', true],
          ['No. Work Order', 'Nomor WO terkait.', true],
          ['Nominal Invoice', 'Nilai invoice yang dibatalkan.', true],
          ['No. Invoice', 'Nomor invoice yang dibatalkan.', true],
          ['No. Invoice 2', 'Isi bila ada invoice kedua yang ikut dibatalkan. Tidak boleh sama dengan No. Invoice.'],
        ],
      },
      {
        title: 'Konsumen & Kendaraan',
        rows: [
          ['Nama Konsumen dan No. Polisi', 'Sesuai data pada invoice.', true],
          ['Alasan Cancel', 'Pilih dari daftar atau ketik alasan sendiri.', true],
        ],
      },
    ],
    attachment: 'Tidak memerlukan lampiran.',
    rules: [
      <>Tidak ada Draft: klik <b>Ajukan</b> langsung mengirim ke Kepala Bengkel.</>,
      'Nomor invoice yang sudah pernah diajukan pembatalan (dan tidak ditolak) tidak bisa diajukan lagi.',
      <>Approver hanya bisa Setujui atau Tolak (tidak ada Revisi).</>,
      <>
        Setelah <b>Selesai</b>, buka detail dokumen dan isi <b>Nomor Invoice Pengganti</b>. Selama masih ada Cancel Invoice Selesai yang belum diisi
        invoice penggantinya, Anda <b>tidak bisa membuat pengajuan Cancel Invoice baru</b>.
      </>,
      'Invoice pengganti harus nomor baru: bukan invoice yang dibatalkan dan belum dipakai sebagai pengganti di pengajuan lain.',
    ],
    print: 'Tombol Cetak di detail dokumen membuka formulir resmi dengan 3 kolom tanda tangan: Diajukan oleh, Mengetahui Kepala Bengkel, dan Disetujui Admin HO / Service Manager.',
  },
};

const STEPS: { icon: LucideIcon; title: string; body: ReactNode }[] = [
  { icon: FilePlus2, title: 'Buat', body: <>Buka menu modul lalu klik <b>Buat Pengajuan</b>. Di HP, tekan tombol <b>+ Buat</b> di bar bawah.</> },
  { icon: ClipboardList, title: 'Isi', body: <>Lengkapi bagian bernomor. Isian bertanda <span className="text-red-600">*</span> wajib. Total dihitung otomatis.</> },
  { icon: Send, title: 'Ajukan', body: <>Klik <b>Simpan Draft</b> untuk melanjutkan nanti, atau <b>Ajukan</b> untuk mengirim ke Kepala Bengkel.</> },
  { icon: CheckCircle2, title: 'Pantau', body: <>Lihat status di daftar modul atau menu <b>Monitoring</b>. Klik baris untuk melihat detail dan riwayat.</> },
  { icon: Printer, title: 'Cetak', body: <>Setelah <b>Selesai</b>, buka detail lalu klik <b>Cetak</b>. Bisa disimpan atau disalin sebagai gambar PNG.</> },
];

const STATUS_GUIDE: { status: string; meaning: ReactNode; action: ReactNode }[] = [
  {
    status: 'DRAFT',
    meaning: 'Tersimpan, belum dikirim. Juga status pengajuan yang dikembalikan approver untuk Revisi (catatan revisi tampil di detail).',
    action: <>Ubah, Ajukan, atau Hapus.</>,
  },
  {
    status: 'WAITING_KABENG',
    meaning: 'Menunggu Kepala Bengkel memeriksa dan mencentang item satu per satu.',
    action: <>Masih bisa <b>Ubah & Kirim Ulang</b> atau Hapus.</>,
  },
  {
    status: 'WAITING_APPROVAL',
    meaning: 'Sudah ditandatangani Kepala Bengkel. Approver berikutnya menyetujui bersamaan (paralel), urutannya bebas.',
    action: <>Tidak bisa diubah. Pantau saja, atau kirim pengingat lewat <b>Kirim WA</b>.</>,
  },
  { status: 'FINISH', meaning: 'Semua approver sudah menyetujui.', action: <>Cetak dokumen. Cancel Invoice: isi Nomor Invoice Pengganti. Input Stok Spare Part: isi No. Good Received. Promo Bengkel: isi Actual UE setelah promo berakhir.</> },
  {
    status: 'REJECTED',
    meaning: 'Ditolak, alasan tampil di detail.',
    action: <>Jika ditolak Kepala Bengkel: <b>Ubah & Kirim Ulang</b>. Jika ditolak setelah Kabeng menyetujui: buat pengajuan baru.</>,
  },
];

const FAQ: { q: string; a: ReactNode }[] = [
  {
    q: '"Masih ada N isian yang perlu dilengkapi"',
    a: 'Isian wajib yang kosong ditandai merah. Ringkasan di bagian bawah form (klik untuk detail) menunjukkan bagian mana yang belum lengkap.',
  },
  {
    q: '"Item dan Kategori sama"',
    a: 'Di Deklarasi Pengeluaran Bengkel, Item dan Kategori yang sama cukup 1 baris. Klik "Gabungkan jadi 1 baris" di popup agar nominalnya dijumlahkan otomatis, atau ubah Item / Kategori bila memang pengeluaran yang berbeda.',
  },
  {
    q: '"Pengajuan sudah ditandatangani Kepala Bengkel dan tidak dapat diubah lagi"',
    a: 'Setelah Kepala Bengkel menyetujui, pengajuan terkunci. Jika ada kesalahan data, hubungi HO agar dikoreksi oleh Super Admin atau minta approver menolak lalu buat pengajuan baru.',
  },
  {
    q: '"Status pengajuan baru saja berubah, silakan muat ulang"',
    a: 'Kepala Bengkel menyetujui atau menolak saat Anda sedang mengubah. Muat ulang halaman untuk melihat status terbaru.',
  },
  {
    q: 'Total pengajuan berubah setelah disetujui Kabeng',
    a: 'Item yang dihapus (tidak disetujui) oleh Kepala Bengkel tidak dihitung ke total, tetapi tetap tersimpan sebagai riwayat.',
  },
  {
    q: '"Pengajuan diblokir: lengkapi dulu Nomor Invoice Pengganti …"',
    a: 'Buka Cancel Invoice berstatus Selesai yang disebut di pesan, isi Nomor Invoice Pengganti, klik Simpan. Setelah itu Anda bisa mengajukan lagi.',
  },
  {
    q: '"Pengajuan diblokir: isi dulu No. Good Received …"',
    a: 'Buka Input Stok Spare Part berstatus Selesai yang disebut di pesan (atau klik nomornya di peringatan form), isi No. Good Received, klik Simpan. Setelah semua terisi, cabang bisa membuat pengajuan Input Stok baru.',
  },
  {
    q: '"Pengajuan diblokir: isi dulu Actual UE …"',
    a: 'Buka promo yang disebut di pesan (atau klik nomornya di peringatan form), isi Actual UE, klik Simpan. Setelah semua promo yang berakhir terisi, cabang bisa membuat promo baru.',
  },
  {
    q: '"No. Invoice … sudah pernah diajukan pembatalan"',
    a: 'Invoice tersebut sudah ada di pengajuan Cancel Invoice lain yang belum ditolak (nomor pengajuan dan cabangnya disebut di pesan). Periksa pengajuan tersebut.',
  },
  {
    q: 'Fee Mediator: "Ditemukan N nomor invoice ganda"',
    a: 'Nomor invoice yang sama sudah dipakai di form ini atau di pengajuan fee lain. Daftar konflik menunjukkan baris dan nomor pengajuannya; hapus atau perbaiki baris tersebut.',
  },
  {
    q: 'Fee Mediator: mediator tidak muncul di pencarian',
    a: 'Daftar hanya berisi mediator yang terdaftar di cabang penugasan. Pastikan cabang benar, atau klik Registrasi Baru.',
  },
  {
    q: 'Isian form hilang karena browser tertutup',
    a: 'Form pengajuan baru tersimpan sementara di browser yang sama. Saat dibuka lagi, isian dipulihkan otomatis; klik "Mulai dari awal" bila ingin membuangnya.',
  },
];

export default function UserGuide() {
  const { user } = useAuth();
  const [sp, setSp] = useSearchParams();
  const mods = Object.values(MODULES).filter((m) => !user || !m.deniedRoles?.includes(user.role));
  const active = (mods.find((m) => m.key === sp.get('m')) || mods[0]).key;
  const setActive = (k: ModuleKey) => setSp({ m: k }, { replace: true });

  return (
    <div className="max-w-5xl space-y-5">
      <PageHeader title="Panduan Admin Cabang" subtitle="Cara membuat, mengirim, memantau, dan mencetak setiap jenis pengajuan" />

      {/* Alur umum */}
      <section className="card p-4 sm:p-5">
        <SectionHead icon={BookOpen} title="Alur umum semua pengajuan" />
        <ol className="grid grid-cols-1 gap-3 sm:grid-cols-5">
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-700 dark:bg-slate-800/40">
              <div className="mb-1.5 flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">{i + 1}</span>
                <s.icon className="h-4 w-4 text-brand-700 dark:text-brand-300" />
                <span className="font-semibold">{s.title}</span>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Panduan per modul */}
      <section className="card overflow-hidden">
        <div className="border-b border-slate-200 px-4 pt-4 sm:px-5 dark:border-slate-700">
          <SectionHead icon={ClipboardList} title="Panduan per modul" />
          <div className="-mx-4 flex gap-1 overflow-x-auto px-4 sm:-mx-5 sm:px-5" role="tablist">
            {mods.map((m) => {
              const G = GUIDES[m.key];
              const on = m.key === active;
              return (
                <button
                  key={m.key}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  ref={on ? (el) => el?.scrollIntoView({ block: 'nearest', inline: 'center' }) : undefined}
                  onClick={() => setActive(m.key)}
                  className={cn(
                    'flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition-colors',
                    on
                      ? 'border-brand-600 text-brand-700 dark:text-brand-300'
                      : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200',
                  )}
                >
                  <G.icon className="h-4 w-4" /> {m.shortTitle}
                </button>
              );
            })}
          </div>
        </div>
        <ModuleTab k={active} canCreate={!MODULES[active].createRoles || (!!user && MODULES[active].createRoles!.includes(user.role))} />
      </section>

      {/* Status & hak ubah */}
      <section className="card p-4 sm:p-5">
        <SectionHead icon={Pencil} title="Arti status dan apa yang bisa Anda lakukan" />
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {STATUS_GUIDE.map((s) => (
            <div key={s.status} className="grid grid-cols-1 gap-1 py-2.5 text-sm sm:grid-cols-[180px_1fr_1fr] sm:gap-4">
              <div>
                <StatusBadge status={s.status} />
              </div>
              <div className="text-slate-600 dark:text-slate-300">{s.meaning}</div>
              <div>{s.action}</div>
            </div>
          ))}
        </div>
        <div className="mt-3 rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900 dark:border-sky-900/50 dark:bg-sky-900/20 dark:text-sky-100">
          <b>Ubah & Kirim Ulang.</b> Selama Kepala Bengkel belum menyetujui (status Menunggu Kabeng, atau Ditolak oleh Kabeng), Admin Cabang di
          cabang tersebut bisa membuka detail lalu klik <b>Ubah & Kirim Ulang</b>. Isi alasan perubahan (opsional), lalu simpan: pengajuan otomatis
          kembali ke Kepala Bengkel, semua item perlu dicentang ulang, dan perubahan tercatat di Riwayat Persetujuan.
        </div>
      </section>

      {/* Tips */}
      <section className="card p-4 sm:p-5">
        <SectionHead icon={Keyboard} title="Tips cepat" />
        <ul className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
          <Tip>
            <Kbd>Ctrl</Kbd>+<Kbd>S</Kbd> menyimpan draft. <Kbd>Enter</Kbd> di baris item terakhir menambah baris baru.
          </Tip>
          <Tip>
            <Kbd>Ctrl</Kbd>+<Kbd>K</Kbd> untuk mencari pengajuan berdasarkan nomor dari halaman mana pun.
          </Tip>
          <Tip>Ikon salin dan hapus di setiap baris item mempercepat input nota yang mirip.</Tip>
          <Tip>
            Tombol <b>Kirim WA</b> di detail dokumen membuka WhatsApp ke Kepala Bengkel atau approver lain untuk mengingatkan.
          </Tip>
          <Tip>
            Menu <b>Monitoring</b> menampilkan dokumen yang belum selesai, diurutkan dari yang paling lama tertahan.
          </Tip>
          <Tip>Pastikan No. HP dan tanda tangan di Profil Saya sudah benar, karena dipakai untuk notifikasi dan cetak dokumen.</Tip>
        </ul>
      </section>

      {/* FAQ */}
      <section className="card p-4 sm:p-5">
        <SectionHead icon={AlertTriangle} title="Pesan yang sering muncul" />
        <div className="space-y-2">
          {FAQ.map((f) => (
            <details key={f.q} className="group rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium">
                {f.q}
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
              </summary>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}

function ModuleTab({ k, canCreate }: { k: ModuleKey; canCreate: boolean }) {
  const m = MODULES[k];
  const g = GUIDES[k];
  const navigate = useNavigate();
  const [kabeng, ...rest] = m.steps;
  return (
    <div className="space-y-5 p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-semibold">{m.title}</h3>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{g.when}</p>
          <p className="mt-1 text-xs text-slate-500">
            Menu: {g.menu} • Nomor dokumen: <code>{m.prefix}-…</code>
          </p>
        </div>
        {canCreate && (
          <Button className="shrink-0" onClick={() => navigate(`${m.path}/new`)}>
            <FilePlus2 className="h-4 w-4" /> Buat Pengajuan
          </Button>
        )}
      </div>

      {/* Alur approval */}
      <div>
        <SubHead>Alur persetujuan</SubHead>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <Chip tone="slate">{m.noDraft ? 'Ajukan' : 'Draft → Ajukan'}</Chip>
          <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
          {!m.autoSubmitApprove && (
            <>
              <Chip tone="amber">{kabeng.label}</Chip>
              <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
            </>
          )}
          <span className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-dashed border-brand-300 p-1 dark:border-brand-800">
            {rest.map((s) => (
              <Chip key={s.status + s.label} tone="brand">
                {s.label}
                {s.adhOnly ? ' (jika aktif)' : ''}
              </Chip>
            ))}
          </span>
          <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
          <Chip tone="green">Selesai</Chip>
        </div>
        <p className="mt-1.5 text-xs text-slate-500">
          {rest.length === 1 && !rest[0].parallel && !m.autoSubmitApprove ? (
            <>
              Kepala Bengkel mengetahui lebih dulu, lalu cukup <b>salah satu</b> dari {rest[0].roles.map((r) => ROLE_LABELS[r]).join(' atau ')} yang menyetujui
              agar dokumen Selesai.{m.noAdhSignature ? ' Tidak ada approval maupun tanda tangan ADH.' : ''}
            </>
          ) : m.autoSubmitApprove ? (
            <>Tanpa pemeriksaan Kepala Bengkel: setelah diajukan, approver di kotak putus-putus menyetujui bersamaan; dokumen Selesai setelah semuanya menyetujui.</>
          ) : (
            <>
          Kepala Bengkel memeriksa lebih dulu{m.itemFields ? ' dan mencentang setiap item' : ''}. Setelah itu approver di kotak putus-putus menyetujui
          bersamaan; dokumen Selesai setelah semuanya menyetujui. ADH hanya ikut bila cabang Anda mengaktifkan approval ADH.
            </>
          )}
        </p>
      </div>

      {/* Field penting */}
      <div>
        <SubHead>Isian penting</SubHead>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {g.sections.map((s) => (
            <div key={s.title} className="rounded-xl border border-slate-200 dark:border-slate-700">
              <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold dark:border-slate-700 dark:bg-slate-800/50">{s.title}</div>
              <dl className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
                {s.rows.map(([label, desc, req]) => (
                  <div key={label} className="px-3 py-2">
                    <dt className="font-medium">
                      {label}
                      {req && <span className="ml-0.5 text-red-600">*</span>}
                    </dt>
                    <dd className="text-slate-600 dark:text-slate-300">{desc}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <InfoBox icon={Paperclip} title="Lampiran">
          {g.attachment}
        </InfoBox>
        <InfoBox icon={Printer} title="Cetak">
          {g.print}
        </InfoBox>
      </div>

      {g.rules.length > 0 && (
        <InfoBox icon={Lightbulb} title="Aturan khusus" tone="amber">
          <ul className="list-disc space-y-1 pl-4">
            {g.rules.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </InfoBox>
      )}
    </div>
  );
}

function SectionHead({ icon: Icon, title }: { icon: LucideIcon; title: string }) {
  return (
    <h2 className="mb-3 flex items-center gap-2 text-base font-semibold">
      <Icon className="h-5 w-5 text-brand-700 dark:text-brand-300" /> {title}
    </h2>
  );
}

const SubHead = ({ children }: { children: ReactNode }) => (
  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{children}</h4>
);

function Chip({ tone, children }: { tone: 'slate' | 'amber' | 'brand' | 'green'; children: ReactNode }) {
  const cls = {
    slate: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
    amber: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
    brand: 'bg-brand-50 text-brand-800 dark:bg-brand-900/40 dark:text-brand-200',
    green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
  }[tone];
  return <span className={cn('rounded-full px-2.5 py-1 font-semibold', cls)}>{children}</span>;
}

function InfoBox({ icon: Icon, title, tone = 'slate', children }: { icon: LucideIcon; title: string; tone?: 'slate' | 'amber'; children: ReactNode }) {
  return (
    <div
      className={cn(
        'rounded-xl border p-3 text-sm',
        tone === 'amber'
          ? 'border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-900/50 dark:bg-amber-900/20 dark:text-amber-100'
          : 'border-slate-200 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-800/40',
      )}
    >
      <div className="mb-1 flex items-center gap-1.5 font-semibold">
        <Icon className="h-4 w-4" /> {title}
      </div>
      <div className="text-slate-700 dark:text-slate-200">{children}</div>
    </div>
  );
}

const Tip = ({ children }: { children: ReactNode }) => (
  <li className="flex gap-2 rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800/40">
    <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
    <span>{children}</span>
  </li>
);

const Kbd = ({ children }: { children: ReactNode }) => (
  <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-600 dark:bg-slate-900">{children}</kbd>
);
