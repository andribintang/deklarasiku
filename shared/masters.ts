// Definisi master data (CRUD generik) dipakai backend & frontend.
import { ADMIN_ROLES, HO_ROLES, MASTER_ROLES, ROLES, type Field, type Role } from './config.js';

/** Bentuk baku Part Number untuk simpan & cek duplikat: huruf besar, tanpa spasi */
export const normPartNumber = (v: unknown) => String(v ?? '').toUpperCase().replace(/\s+/g, '');

export interface MasterDef {
  key: string;
  title: string;
  path: string;
  table: string;
  fields: (Field & { boolean?: boolean })[];
  readRoles: Role[];
  writeRoles: Role[];
  deleteRoles: Role[];
  /** data dibatasi cabang untuk role cabang (cabang_id NULL = semua cabang) */
  branchScoped?: boolean;
  orderBy: string;
  description?: string;
}

const ALL = [...ROLES];
const noAdhFin = ALL.filter((r) => r !== 'ADH' && r !== 'FINANCE_MANAGER');
const HO_MASTER: Role[] = [...MASTER_ROLES, 'SERVICE_MANAGER', 'OPERATIONAL_MANAGER', 'FINANCE_MANAGER'];

export const MASTERS: Record<string, MasterDef> = {
  cabang: {
    key: 'cabang',
    title: 'Cabang',
    path: '/management/cabang',
    table: 'cabang',
    readRoles: ALL,
    writeRoles: ADMIN_ROLES,
    deleteRoles: ['SUPER_ADMIN'],
    orderBy: 'name',
    fields: [
      { name: 'code', label: 'Kode', type: 'text', required: true, uppercase: true, list: true },
      { name: 'name', label: 'Nama Cabang', type: 'text', required: true, list: true },
      { name: 'adh_approval_active', label: 'Approval ADH Aktif', type: 'select', options: ['0', '1'], boolean: true, list: true, default: '0' },
      { name: 'nama_kabeng', label: 'Nama Kabeng', type: 'text', list: true },
      { name: 'nama_adh', label: 'Nama ADH', type: 'text' },
      { name: 'area_operasional', label: 'Area Operasional', type: 'select', options: ['Jawa', 'Luar Jawa'], list: true },
      { name: 'wilayah', label: 'Wilayah', type: 'text' },
      { name: 'alamat', label: 'Alamat', type: 'text' },
      { name: 'is_active', label: 'Aktif', type: 'select', options: ['1', '0'], boolean: true, default: '1' },
    ],
  },
  employees: {
    key: 'employees',
    title: 'Direktori Karyawan',
    path: '/employees',
    table: 'employees',
    readRoles: HO_MASTER,
    writeRoles: MASTER_ROLES,
    deleteRoles: MASTER_ROLES,
    branchScoped: true,
    orderBy: 'nama',
    fields: [
      { name: 'nama', label: 'Nama', type: 'text', required: true, uppercase: true, list: true },
      { name: 'cabang_id', label: 'Cabang', type: 'select', list: true },
      { name: 'jabatan', label: 'Jabatan', type: 'text', list: true },
      { name: 'no_wa', label: 'No. WA', type: 'phone', list: true },
      { name: 'email', label: 'Email', type: 'text' },
      { name: 'status', label: 'Status', type: 'select', options: ['ACTIVE', 'NON-ACTIVE'], default: 'ACTIVE', list: true },
    ],
  },
  expense_categories: {
    key: 'expense_categories',
    title: 'Kategori Pengeluaran & No. Akun',
    path: '/expenses/categories',
    table: 'expense_categories',
    readRoles: ALL,
    writeRoles: HO_MASTER,
    deleteRoles: MASTER_ROLES,
    orderBy: 'jenis, nama_kategori',
    fields: [
      { name: 'nama_kategori', label: 'Nama Kategori', type: 'text', required: true, uppercase: true, list: true },
      { name: 'no_akun', label: 'No. Akun', type: 'text', required: true, list: true },
      { name: 'jenis', label: 'Jenis', type: 'select', options: ['BENGKEL', 'PIHAK_KETIGA'], required: true, default: 'BENGKEL', list: true },
      { name: 'is_service_activity', label: 'Untuk Kegiatan Servis', type: 'select', options: ['0', '1'], boolean: true, default: '0', list: true },
      { name: 'status', label: 'Status', type: 'select', options: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE', list: true },
    ],
  },
  master_items: {
    key: 'master_items',
    title: 'Master Item Operasional',
    path: '/expenses/master-items',
    table: 'master_items',
    readRoles: ALL,
    writeRoles: ALL,
    deleteRoles: MASTER_ROLES,
    orderBy: 'nama_item',
    fields: [
      { name: 'kode_item', label: 'Kode Item', type: 'text', uppercase: true, list: true },
      { name: 'nama_item', label: 'Nama Item', type: 'text', required: true, uppercase: true, list: true },
      { name: 'kategori', label: 'Kategori', type: 'text', uppercase: true, list: true },
      { name: 'satuan', label: 'Satuan', type: 'text', uppercase: true, list: true },
      { name: 'status', label: 'Status', type: 'select', options: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE', list: true },
    ],
  },
  master_parts: {
    key: 'master_parts',
    title: 'Master Spare Part',
    path: '/spareparts/master',
    table: 'master_parts',
    readRoles: ALL,
    writeRoles: [...HO_MASTER, 'KABENG', 'ADMIN_CABANG'],
    deleteRoles: MASTER_ROLES,
    orderBy: 'part_number',
    fields: [
      { name: 'part_number', label: 'Part Number', type: 'text', required: true, uppercase: true, list: true },
      { name: 'description', label: 'Deskripsi', type: 'text', required: true, uppercase: true, list: true },
      { name: 'het', label: 'HET', type: 'money', required: true, list: true },
      { name: 'cost', label: 'Cost', type: 'money', list: true },
    ],
  },
  vendors: {
    key: 'vendors',
    title: 'Master Vendor / Supplier',
    path: '/vendors',
    table: 'vendors',
    readRoles: ALL,
    writeRoles: noAdhFin,
    deleteRoles: [...MASTER_ROLES, 'KABENG'],
    branchScoped: true,
    orderBy: 'name',
    fields: [
      { name: 'name', label: 'Nama Vendor', type: 'text', required: true, uppercase: true, list: true },
      { name: 'cabang_id', label: 'Cabang (kosong = semua)', type: 'select', list: true },
      { name: 'contact_person', label: 'Contact Person', type: 'text', list: true },
      { name: 'phone_number', label: 'No. Telepon', type: 'phone', list: true },
      { name: 'address', label: 'Alamat', type: 'text' },
      { name: 'notes', label: 'Catatan', type: 'textarea' },
    ],
  },
  mediators: {
    key: 'mediators',
    title: 'Data Mediator',
    path: '/incentives/mediators',
    table: 'mediators',
    readRoles: ALL,
    writeRoles: ALL,
    // Nonaktifkan / hapus: Kepala Bengkel & role HO (hapus hanya bila belum punya pengajuan)
    deleteRoles: [...HO_ROLES, 'KABENG'],
    branchScoped: true,
    orderBy: 'nama',
    fields: [
      { name: 'nama', label: 'Nama Mediator', type: 'text', required: true, uppercase: true, list: true },
      { name: 'cabang_id', label: 'Cabang', type: 'select', list: true },
      { name: 'no_hp', label: 'No. HP', type: 'phone', list: true },
      { name: 'alamat', label: 'Alamat', type: 'text' },
      { name: 'rekening_bank', label: 'Bank', type: 'text', uppercase: true, list: true },
      { name: 'rekening_nomor', label: 'No. Rekening', type: 'text', list: true },
      { name: 'rekening_nama', label: 'Nama Rekening', type: 'text', uppercase: true },
      { name: 'ktp_url', label: 'Foto KTP', type: 'file' },
    ],
  },
  incentive_categories: {
    key: 'incentive_categories',
    title: 'Kategori Fee Mediator',
    path: '/incentives/categories',
    table: 'incentive_categories',
    readRoles: ALL,
    writeRoles: HO_MASTER,
    deleteRoles: MASTER_ROLES,
    orderBy: 'name',
    fields: [
      { name: 'name', label: 'Nama Kategori', type: 'text', required: true, uppercase: true, list: true },
      { name: 'description', label: 'Deskripsi', type: 'text', list: true },
    ],
  },
  alasan_cancel: {
    key: 'alasan_cancel',
    title: 'Alasan Pembatalan Faktur',
    path: '/reasons/cancel',
    table: 'alasan_cancel',
    readRoles: ALL,
    writeRoles: [...MASTER_ROLES, 'SERVICE_MANAGER'],
    deleteRoles: MASTER_ROLES,
    orderBy: 'alasan',
    fields: [
      { name: 'alasan', label: 'Alasan', type: 'text', required: true, list: true },
      { name: 'keterangan', label: 'Keterangan', type: 'text', list: true },
    ],
  },
  popup_messages: {
    key: 'popup_messages',
    title: 'Popup Pengumuman',
    path: '/management/popup',
    table: 'popup_messages',
    readRoles: ADMIN_ROLES,
    writeRoles: ADMIN_ROLES,
    deleteRoles: ADMIN_ROLES,
    orderBy: 'id DESC',
    fields: [
      { name: 'title', label: 'Judul', type: 'text', required: true, list: true },
      { name: 'content', label: 'Isi', type: 'textarea' },
      { name: 'image_url', label: 'Gambar', type: 'file' },
      { name: 'link', label: 'Link', type: 'text' },
      { name: 'display_frequency', label: 'Frekuensi', type: 'select', options: ['SESSION', 'ALWAYS', 'ONCE'], default: 'SESSION', list: true },
      { name: 'target_pages', label: 'Halaman Target (kosong = semua halaman)', type: 'pages', list: true },
      { name: 'is_active', label: 'Aktif', type: 'select', options: ['1', '0'], boolean: true, default: '1', list: true },
    ],
  },
  header_messages: {
    key: 'header_messages',
    title: 'Banner Header',
    path: '/management/header',
    table: 'header_messages',
    readRoles: ADMIN_ROLES,
    writeRoles: ADMIN_ROLES,
    deleteRoles: ADMIN_ROLES,
    orderBy: 'id DESC',
    fields: [
      { name: 'content', label: 'Teks Banner', type: 'text', required: true, list: true },
      { name: 'is_active', label: 'Aktif', type: 'select', options: ['1', '0'], boolean: true, default: '1', list: true },
    ],
  },
};
