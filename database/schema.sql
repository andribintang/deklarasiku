-- Dibuat otomatis oleh: npm run db:migrate
-- Bisa juga di-import manual lewat phpMyAdmin.

CREATE TABLE IF NOT EXISTS cabang (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  code VARCHAR(20) NOT NULL UNIQUE,
  adh_approval_active TINYINT(1) NOT NULL DEFAULT 0,
  nama_adh VARCHAR(150) NULL,
  nama_kabeng VARCHAR(150) NULL,
  area_operasional VARCHAR(30) NULL,
  wilayah VARCHAR(100) NULL,
  alamat VARCHAR(255) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  display_name VARCHAR(150) NOT NULL,
  role VARCHAR(40) NOT NULL DEFAULT 'ADMIN_CABANG',
  cabang_id INT NULL,
  cabang_ids JSON NULL,
  area_operasional VARCHAR(30) NULL,
  wilayah VARCHAR(100) NULL,
  phone_number VARCHAR(30) NULL,
  signature MEDIUMTEXT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 0,
  last_login_at DATETIME NULL,
  password_changed_at DATETIME NULL,
  approved_at DATETIME NULL,
  token_version INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS employees (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nama VARCHAR(150) NOT NULL,
  cabang_id INT NULL,
  jabatan VARCHAR(100) NULL,
  no_wa VARCHAR(30) NULL,
  email VARCHAR(190) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS expense_categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nama_kategori VARCHAR(150) NOT NULL,
  no_akun VARCHAR(50) NULL,
  jenis VARCHAR(20) NOT NULL DEFAULT 'BENGKEL',
  is_service_activity TINYINT(1) NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS master_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  kode_item VARCHAR(50) NULL,
  kategori VARCHAR(150) NULL,
  nama_item VARCHAR(255) NOT NULL,
  satuan VARCHAR(30) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  created_by VARCHAR(150) NULL,
  modified_by VARCHAR(150) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS master_parts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  part_number VARCHAR(80) NOT NULL UNIQUE,
  description VARCHAR(255) NULL,
  het DECIMAL(15,2) NOT NULL DEFAULT 0,
  cost DECIMAL(15,2) NOT NULL DEFAULT 0,
  created_by VARCHAR(150) NULL,
  modified_by VARCHAR(150) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS vendors (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  cabang_id INT NULL,
  contact_person VARCHAR(150) NULL,
  phone_number VARCHAR(30) NULL,
  address VARCHAR(255) NULL,
  notes TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mediators (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nama VARCHAR(150) NOT NULL,
  alamat VARCHAR(255) NULL,
  no_hp VARCHAR(30) NULL,
  cabang_id INT NULL,
  ktp_url VARCHAR(500) NULL,
  rekening_bank VARCHAR(100) NULL,
  rekening_nomor VARCHAR(60) NULL,
  rekening_nama VARCHAR(150) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS mediator_changes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  mediator_id INT NOT NULL,
  field VARCHAR(40) NOT NULL,
  old_value VARCHAR(500) NULL,
  new_value VARCHAR(500) NULL,
  source VARCHAR(20) NOT NULL DEFAULT 'MASTER',
  doc_no VARCHAR(60) NULL,
  user_id INT NULL,
  user_name VARCHAR(150) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_mediator_changes_med (mediator_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS incentive_categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  description VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS alasan_cancel (
  id INT AUTO_INCREMENT PRIMARY KEY,
  alasan VARCHAR(255) NOT NULL,
  keterangan VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS password_resets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  request_ip VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_pwreset_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS settings (
  setting_key VARCHAR(60) PRIMARY KEY,
  setting_value JSON NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS template_wa (
  id INT AUTO_INCREMENT PRIMARY KEY,
  trigger_event VARCHAR(60) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  description VARCHAR(255) NULL,
  content TEXT NOT NULL,
  allowed_roles JSON NULL,
  category VARCHAR(60) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS popup_messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  content TEXT NULL,
  image_url VARCHAR(500) NULL,
  link VARCHAR(500) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  display_frequency VARCHAR(20) NOT NULL DEFAULT 'SESSION',
  target_pages VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS header_messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  content VARCHAR(500) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  title VARCHAR(200) NOT NULL,
  message TEXT NULL,
  link VARCHAR(255) NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notif_user (user_id, is_read)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Langganan Web Push per perangkat (browser/HP) per user
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  endpoint VARCHAR(700) NOT NULL,
  endpoint_hash CHAR(64) NOT NULL,
  p256dh VARCHAR(255) NOT NULL,
  auth VARCHAR(255) NOT NULL,
  user_agent VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_push_endpoint (endpoint_hash),
  INDEX idx_push_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS approval_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  module VARCHAR(40) NOT NULL,
  doc_id INT NOT NULL,
  action VARCHAR(20) NOT NULL,
  status_from VARCHAR(40) NULL,
  status_to VARCHAR(40) NULL,
  user_id INT NULL,
  user_name VARCHAR(150) NULL,
  role VARCHAR(40) NULL,
  notes TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_logs_doc (module, doc_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wa_queue (
  id INT AUTO_INCREMENT PRIMARY KEY,
  to_number VARCHAR(30) NOT NULL,
  message TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  attempts INT NOT NULL DEFAULT 0,
  response TEXT NULL,
  trigger_event VARCHAR(60) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at DATETIME NULL,
  INDEX idx_wa_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS doc_counters (
  prefix VARCHAR(20) NOT NULL,
  period VARCHAR(20) NOT NULL,
  last_no INT NOT NULL DEFAULT 0,
  PRIMARY KEY (prefix, period)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS workshop_expenses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cabang_id INT NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'DRAFT',
  submitted_by INT NOT NULL,
  nama_admin VARCHAR(150) NULL,
  no_wa_admin VARCHAR(30) NULL,
  `no_pengajuan` VARCHAR(255) NULL,
  `tanggal_deklarasi` DATE NULL,
  `grand_total` DECIMAL(15,2) NULL,
  `lampiran_url` VARCHAR(500) NULL,
  parallel_approvals JSON NULL,
  rejection_reason TEXT NULL,
  revision_notes TEXT NULL,
  print_status VARCHAR(20) NOT NULL DEFAULT 'NOT_PRINTED',
  printed_by VARCHAR(150) NULL,
  printed_at DATETIME NULL,
  submitted_at DATETIME NULL,
  finished_at DATETIME NULL,
  last_action_at DATETIME NULL,
  deleted_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_workshop_expenses_status (status),
  INDEX idx_workshop_expenses_cabang (cabang_id),
  INDEX idx_workshop_expenses_date (`tanggal_deklarasi`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS workshop_expense_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  parent_id INT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  no_urut INT NULL,
  is_approved TINYINT(1) NOT NULL DEFAULT 1,
  `tanggal_transaksi` DATE NULL,
  `item_keterangan` VARCHAR(255) NULL,
  `kategori_id` VARCHAR(255) NULL,
  `no_akun` VARCHAR(255) NULL,
  `qty` DECIMAL(12,2) NULL,
  `harga` DECIMAL(15,2) NULL,
  `subtotal` DECIMAL(15,2) NULL,
  `catatan` VARCHAR(255) NULL,
  INDEX idx_workshop_expense_items_parent (parent_id),
  CONSTRAINT fk_workshop_expense_items_parent FOREIGN KEY (parent_id) REFERENCES workshop_expenses(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS third_party_expenses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cabang_id INT NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'DRAFT',
  submitted_by INT NOT NULL,
  nama_admin VARCHAR(150) NULL,
  no_wa_admin VARCHAR(30) NULL,
  `no_pengajuan` VARCHAR(255) NULL,
  `tanggal_deklarasi` DATE NULL,
  `grand_total_beli` DECIMAL(15,2) NULL,
  `grand_total_jual` DECIMAL(15,2) NULL,
  `lampiran_url` VARCHAR(500) NULL,
  parallel_approvals JSON NULL,
  rejection_reason TEXT NULL,
  revision_notes TEXT NULL,
  print_status VARCHAR(20) NOT NULL DEFAULT 'NOT_PRINTED',
  printed_by VARCHAR(150) NULL,
  printed_at DATETIME NULL,
  submitted_at DATETIME NULL,
  finished_at DATETIME NULL,
  last_action_at DATETIME NULL,
  deleted_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_third_party_expenses_status (status),
  INDEX idx_third_party_expenses_cabang (cabang_id),
  INDEX idx_third_party_expenses_date (`tanggal_deklarasi`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS third_party_expense_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  parent_id INT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  no_urut INT NULL,
  is_approved TINYINT(1) NOT NULL DEFAULT 1,
  `tanggal_transaksi` DATE NULL,
  `item_pekerjaan` VARCHAR(255) NULL,
  `kategori_id` VARCHAR(255) NULL,
  `no_akun` VARCHAR(255) NULL,
  `no_work_order` VARCHAR(255) NULL,
  `no_polisi` VARCHAR(255) NULL,
  `vendor_id` VARCHAR(255) NULL,
  `nama_vendor` VARCHAR(255) NULL,
  `qty` DECIMAL(12,2) NULL,
  `harga_beli` DECIMAL(15,2) NULL,
  `subtotal_beli` DECIMAL(15,2) NULL,
  `harga_jual` DECIMAL(15,2) NULL,
  `subtotal_jual` DECIMAL(15,2) NULL,
  `catatan` VARCHAR(255) NULL,
  INDEX idx_third_party_expense_items_parent (parent_id),
  CONSTRAINT fk_third_party_expense_items_parent FOREIGN KEY (parent_id) REFERENCES third_party_expenses(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sparepart_purchases (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cabang_id INT NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'DRAFT',
  submitted_by INT NOT NULL,
  nama_admin VARCHAR(150) NULL,
  no_wa_admin VARCHAR(30) NULL,
  `no_pengajuan` VARCHAR(255) NULL,
  `tanggal` DATE NULL,
  `nomor_apr` VARCHAR(255) NULL,
  `supplier_id` VARCHAR(255) NULL,
  `supplier` VARCHAR(255) NULL,
  `grand_total_cost` DECIMAL(15,2) NULL,
  `grand_total_jual` DECIMAL(15,2) NULL,
  `lampiran_url` VARCHAR(500) NULL,
  parallel_approvals JSON NULL,
  rejection_reason TEXT NULL,
  revision_notes TEXT NULL,
  print_status VARCHAR(20) NOT NULL DEFAULT 'NOT_PRINTED',
  printed_by VARCHAR(150) NULL,
  printed_at DATETIME NULL,
  submitted_at DATETIME NULL,
  finished_at DATETIME NULL,
  last_action_at DATETIME NULL,
  deleted_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_sparepart_purchases_status (status),
  INDEX idx_sparepart_purchases_cabang (cabang_id),
  INDEX idx_sparepart_purchases_date (`tanggal`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sparepart_purchase_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  parent_id INT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  no_urut INT NULL,
  is_approved TINYINT(1) NOT NULL DEFAULT 1,
  `supplier_id` VARCHAR(255) NULL,
  `supplier` VARCHAR(255) NULL,
  `nomor_apr` VARCHAR(255) NULL,
  `part_number` VARCHAR(255) NULL,
  `description` VARCHAR(255) NULL,
  `harga_het` DECIMAL(15,2) NULL,
  `diskon` DECIMAL(9,2) NULL,
  `cost` DECIMAL(15,2) NULL,
  `up_harga` DECIMAL(9,2) NULL,
  `harga_jual` DECIMAL(15,2) NULL,
  `qty` DECIMAL(12,2) NULL,
  `subtotal` DECIMAL(15,2) NULL,
  `subtotal_jual` DECIMAL(15,2) NULL,
  INDEX idx_sparepart_purchase_items_parent (parent_id),
  CONSTRAINT fk_sparepart_purchase_items_parent FOREIGN KEY (parent_id) REFERENCES sparepart_purchases(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS external_incentives (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cabang_id INT NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'DRAFT',
  submitted_by INT NOT NULL,
  nama_admin VARCHAR(150) NULL,
  no_wa_admin VARCHAR(30) NULL,
  `no_pengajuan` VARCHAR(255) NULL,
  `tanggal` DATE NULL,
  `mediator_id` VARCHAR(255) NULL,
  `nama_mediator` VARCHAR(255) NULL,
  `alamat_instansi` VARCHAR(255) NULL,
  `nama_customer` VARCHAR(255) NULL,
  `lokasi_event` VARCHAR(255) NULL,
  `kategori_insentif_id` VARCHAR(255) NULL,
  `fee_perunit` DECIMAL(15,2) NULL,
  `payment_method` VARCHAR(60) NULL,
  `alasan_cash` TEXT NULL,
  `bank_name` VARCHAR(255) NULL,
  `bank_account_no` VARCHAR(255) NULL,
  `bank_account_name` VARCHAR(255) NULL,
  `ktp_url` VARCHAR(500) NULL,
  `total_unit` DECIMAL(12,2) NULL,
  `grand_total` DECIMAL(15,2) NULL,
  `tanggal_bayar` DATE NULL,
  parallel_approvals JSON NULL,
  rejection_reason TEXT NULL,
  revision_notes TEXT NULL,
  print_status VARCHAR(20) NOT NULL DEFAULT 'NOT_PRINTED',
  printed_by VARCHAR(150) NULL,
  printed_at DATETIME NULL,
  submitted_at DATETIME NULL,
  finished_at DATETIME NULL,
  last_action_at DATETIME NULL,
  deleted_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_external_incentives_status (status),
  INDEX idx_external_incentives_cabang (cabang_id),
  INDEX idx_external_incentives_date (`tanggal`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS external_incentive_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  parent_id INT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  no_urut INT NULL,
  is_approved TINYINT(1) NOT NULL DEFAULT 1,
  `plat_nomor` VARCHAR(255) NULL,
  `no_invoice` VARCHAR(255) NULL,
  `nominal_fee` DECIMAL(15,2) NULL,
  INDEX idx_external_incentive_items_parent (parent_id),
  CONSTRAINT fk_external_incentive_items_parent FOREIGN KEY (parent_id) REFERENCES external_incentives(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS service_activity_declarations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cabang_id INT NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'DRAFT',
  submitted_by INT NOT NULL,
  nama_admin VARCHAR(150) NULL,
  no_wa_admin VARCHAR(30) NULL,
  `nomor_deklarasi` VARCHAR(255) NULL,
  `tanggal_deklarasi` DATE NULL,
  `nama_kegiatan` VARCHAR(255) NULL,
  `kategori_kegiatan` VARCHAR(60) NULL,
  `nama_pic` VARCHAR(255) NULL,
  `no_hp_pic` VARCHAR(30) NULL,
  `tanggal_mulai` DATE NULL,
  `tanggal_selesai` DATE NULL,
  `lokasi_kegiatan` VARCHAR(255) NULL,
  `nama_instansi_mitra` VARCHAR(255) NULL,
  `tim_peserta` TEXT NULL,
  `target_unit_entry` DECIMAL(12,2) NULL,
  `actual_unit_entry` DECIMAL(12,2) NULL,
  `target_revenue` DECIMAL(15,2) NULL,
  `pendapatan_jasa` DECIMAL(15,2) NULL,
  `pendapatan_part` DECIMAL(15,2) NULL,
  `actual_revenue` DECIMAL(15,2) NULL,
  `achievement_rate` DECIMAL(9,2) NULL,
  `total_pengeluaran` DECIMAL(15,2) NULL,
  `cost_per_unit` DECIMAL(15,2) NULL,
  `laba_operasional` DECIMAL(15,2) NULL,
  `catatan_hasil` TEXT NULL,
  `lampiran_url` VARCHAR(500) NULL,
  parallel_approvals JSON NULL,
  rejection_reason TEXT NULL,
  revision_notes TEXT NULL,
  print_status VARCHAR(20) NOT NULL DEFAULT 'NOT_PRINTED',
  printed_by VARCHAR(150) NULL,
  printed_at DATETIME NULL,
  submitted_at DATETIME NULL,
  finished_at DATETIME NULL,
  last_action_at DATETIME NULL,
  deleted_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_service_activity_declarations_status (status),
  INDEX idx_service_activity_declarations_cabang (cabang_id),
  INDEX idx_service_activity_declarations_date (`tanggal_deklarasi`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS service_activity_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  parent_id INT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  no_urut INT NULL,
  is_approved TINYINT(1) NOT NULL DEFAULT 1,
  `keterangan` VARCHAR(255) NULL,
  `kategori_id` VARCHAR(255) NULL,
  `no_akun` VARCHAR(255) NULL,
  `qty` DECIMAL(12,2) NULL,
  `harga` DECIMAL(15,2) NULL,
  `subtotal` DECIMAL(15,2) NULL,
  INDEX idx_service_activity_items_parent (parent_id),
  CONSTRAINT fk_service_activity_items_parent FOREIGN KEY (parent_id) REFERENCES service_activity_declarations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cancel_invoices (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cabang_id INT NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'DRAFT',
  submitted_by INT NOT NULL,
  nama_admin VARCHAR(150) NULL,
  no_wa_admin VARCHAR(30) NULL,
  `no_pengajuan` VARCHAR(255) NULL,
  `tanggal_invoice` DATE NULL,
  `no_work_order` VARCHAR(255) NULL,
  `no_invoice` VARCHAR(255) NULL,
  `no_invoice_2` VARCHAR(255) NULL,
  `nama_konsumen` VARCHAR(255) NULL,
  `no_polisi` VARCHAR(255) NULL,
  `no_mesin` VARCHAR(255) NULL,
  `no_hp_konsumen` VARCHAR(30) NULL,
  `nama_mekanik` VARCHAR(255) NULL,
  `alasan_cancel` VARCHAR(255) NULL,
  `amount` DECIMAL(15,2) NULL,
  `attachment_url` VARCHAR(500) NULL,
  `no_invoice_pengganti` VARCHAR(255) NULL,
  no_invoice_pengganti_at DATETIME NULL,
  no_invoice_pengganti_by VARCHAR(150) NULL,
  parallel_approvals JSON NULL,
  rejection_reason TEXT NULL,
  revision_notes TEXT NULL,
  print_status VARCHAR(20) NOT NULL DEFAULT 'NOT_PRINTED',
  printed_by VARCHAR(150) NULL,
  printed_at DATETIME NULL,
  submitted_at DATETIME NULL,
  finished_at DATETIME NULL,
  last_action_at DATETIME NULL,
  deleted_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_cancel_invoices_status (status),
  INDEX idx_cancel_invoices_cabang (cabang_id),
  INDEX idx_cancel_invoices_date (`tanggal_invoice`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sparepart_stock_inputs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cabang_id INT NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'DRAFT',
  submitted_by INT NOT NULL,
  nama_admin VARCHAR(150) NULL,
  no_wa_admin VARCHAR(30) NULL,
  `no_pengajuan` VARCHAR(255) NULL,
  `tanggal` DATE NULL,
  `sumber_barang` VARCHAR(60) NULL,
  `sumber_lainnya` VARCHAR(255) NULL,
  `no_good_received` VARCHAR(255) NULL,
  `total_qty` DECIMAL(12,2) NULL,
  `grand_total_beli` DECIMAL(15,2) NULL,
  `grand_total` DECIMAL(15,2) NULL,
  `lampiran_url` VARCHAR(500) NULL,
  parallel_approvals JSON NULL,
  rejection_reason TEXT NULL,
  revision_notes TEXT NULL,
  print_status VARCHAR(20) NOT NULL DEFAULT 'NOT_PRINTED',
  printed_by VARCHAR(150) NULL,
  printed_at DATETIME NULL,
  submitted_at DATETIME NULL,
  finished_at DATETIME NULL,
  last_action_at DATETIME NULL,
  deleted_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_sparepart_stock_inputs_status (status),
  INDEX idx_sparepart_stock_inputs_cabang (cabang_id),
  INDEX idx_sparepart_stock_inputs_date (`tanggal`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sparepart_stock_input_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  parent_id INT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  no_urut INT NULL,
  is_approved TINYINT(1) NOT NULL DEFAULT 1,
  `part_number` VARCHAR(255) NULL,
  `description` VARCHAR(255) NULL,
  `qty` DECIMAL(12,2) NULL,
  `harga_beli` DECIMAL(15,2) NULL,
  `harga_jual` DECIMAL(15,2) NULL,
  `subtotal` DECIMAL(15,2) NULL,
  INDEX idx_sparepart_stock_input_items_parent (parent_id),
  CONSTRAINT fk_sparepart_stock_input_items_parent FOREIGN KEY (parent_id) REFERENCES sparepart_stock_inputs(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS workshop_promos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cabang_id INT NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'DRAFT',
  submitted_by INT NOT NULL,
  nama_admin VARCHAR(150) NULL,
  no_wa_admin VARCHAR(30) NULL,
  `no_pengajuan` VARCHAR(255) NULL,
  `tanggal` DATE NULL,
  `kepala_bengkel` VARCHAR(255) NULL,
  `nama_promo` VARCHAR(255) NULL,
  `target_konsumen` VARCHAR(255) NULL,
  `metode_sosialisasi` VARCHAR(255) NULL,
  `metode_lainnya` VARCHAR(255) NULL,
  `sosialisasi_mulai` DATE NULL,
  `sosialisasi_selesai` DATE NULL,
  `berlaku_mulai` DATE NULL,
  `berlaku_selesai` DATE NULL,
  `biaya_per_unit` DECIMAL(15,2) NULL,
  `target_ue` DECIMAL(12,2) NULL,
  `total_estimasi_biaya` DECIMAL(15,2) NULL,
  `actual_ue` DECIMAL(12,2) NULL,
  `syarat_ketentuan` TEXT NULL,
  `materi_desain_url` VARCHAR(500) NULL,
  `lampiran_url` VARCHAR(500) NULL,
  parallel_approvals JSON NULL,
  rejection_reason TEXT NULL,
  revision_notes TEXT NULL,
  print_status VARCHAR(20) NOT NULL DEFAULT 'NOT_PRINTED',
  printed_by VARCHAR(150) NULL,
  printed_at DATETIME NULL,
  submitted_at DATETIME NULL,
  finished_at DATETIME NULL,
  last_action_at DATETIME NULL,
  deleted_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_workshop_promos_status (status),
  INDEX idx_workshop_promos_cabang (cabang_id),
  INDEX idx_workshop_promos_date (`tanggal`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS workshop_promo_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  parent_id INT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  no_urut INT NULL,
  is_approved TINYINT(1) NOT NULL DEFAULT 1,
  `part_number` VARCHAR(255) NULL,
  `item_name` VARCHAR(255) NULL,
  `het` DECIMAL(15,2) NULL,
  `diskon_persen` DECIMAL(9,2) NULL,
  `potongan` DECIMAL(15,2) NULL,
  `harga_promo` DECIMAL(15,2) NULL,
  INDEX idx_workshop_promo_items_parent (parent_id),
  CONSTRAINT fk_workshop_promo_items_parent FOREIGN KEY (parent_id) REFERENCES workshop_promos(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
