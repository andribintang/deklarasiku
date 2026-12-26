// Membangun DDL MySQL. Tabel transaksi dibangun dari definisi field di shared/config.ts
// sehingga skema database dan form aplikasi selalu sinkron.
import { MODULE_LIST, type Field } from '../shared/config.js';

export function sqlTypeOf(f: Field): string {
  switch (f.type) {
    case 'textarea':
      return 'TEXT NULL';
    case 'number':
      return 'DECIMAL(12,2) NULL';
    case 'money':
      return 'DECIMAL(15,2) NULL';
    case 'percent':
      return 'DECIMAL(9,2) NULL';
    case 'date':
      return 'DATE NULL';
    case 'select':
      return 'VARCHAR(60) NULL';
    case 'phone':
      return 'VARCHAR(30) NULL';
    case 'file':
      return 'VARCHAR(500) NULL';
    default:
      return 'VARCHAR(255) NULL';
  }
}

const T = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
const TS = `created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`;

const STATIC_TABLES = `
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
  ${TS}
) ${T};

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
  ${TS},
  INDEX idx_users_role (role)
) ${T};

CREATE TABLE IF NOT EXISTS employees (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nama VARCHAR(150) NOT NULL,
  cabang_id INT NULL,
  jabatan VARCHAR(100) NULL,
  no_wa VARCHAR(30) NULL,
  email VARCHAR(190) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  ${TS}
) ${T};

CREATE TABLE IF NOT EXISTS expense_categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nama_kategori VARCHAR(150) NOT NULL,
  no_akun VARCHAR(50) NULL,
  jenis VARCHAR(20) NOT NULL DEFAULT 'BENGKEL',
  is_service_activity TINYINT(1) NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  ${TS}
) ${T};

CREATE TABLE IF NOT EXISTS master_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  kode_item VARCHAR(50) NULL,
  kategori VARCHAR(150) NULL,
  nama_item VARCHAR(255) NOT NULL,
  satuan VARCHAR(30) NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  created_by VARCHAR(150) NULL,
  modified_by VARCHAR(150) NULL,
  ${TS}
) ${T};

CREATE TABLE IF NOT EXISTS master_parts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  part_number VARCHAR(80) NOT NULL UNIQUE,
  description VARCHAR(255) NULL,
  het DECIMAL(15,2) NOT NULL DEFAULT 0,
  cost DECIMAL(15,2) NOT NULL DEFAULT 0,
  created_by VARCHAR(150) NULL,
  modified_by VARCHAR(150) NULL,
  ${TS}
) ${T};

CREATE TABLE IF NOT EXISTS vendors (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  cabang_id INT NULL,
  contact_person VARCHAR(150) NULL,
  phone_number VARCHAR(30) NULL,
  address VARCHAR(255) NULL,
  notes TEXT NULL,
  ${TS}
) ${T};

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
  ${TS}
) ${T};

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
) ${T};

CREATE TABLE IF NOT EXISTS incentive_categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  description VARCHAR(255) NULL,
  ${TS}
) ${T};

CREATE TABLE IF NOT EXISTS alasan_cancel (
  id INT AUTO_INCREMENT PRIMARY KEY,
  alasan VARCHAR(255) NOT NULL,
  keterangan VARCHAR(255) NULL,
  ${TS}
) ${T};

CREATE TABLE IF NOT EXISTS password_resets (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  request_ip VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_pwreset_user (user_id)
) ${T};

CREATE TABLE IF NOT EXISTS settings (
  setting_key VARCHAR(60) PRIMARY KEY,
  setting_value JSON NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ${T};

CREATE TABLE IF NOT EXISTS template_wa (
  id INT AUTO_INCREMENT PRIMARY KEY,
  trigger_event VARCHAR(60) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  description VARCHAR(255) NULL,
  content TEXT NOT NULL,
  allowed_roles JSON NULL,
  category VARCHAR(60) NULL,
  ${TS}
) ${T};

CREATE TABLE IF NOT EXISTS popup_messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  content TEXT NULL,
  image_url VARCHAR(500) NULL,
  link VARCHAR(500) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  display_frequency VARCHAR(20) NOT NULL DEFAULT 'SESSION',
  target_pages VARCHAR(500) NULL,
  ${TS}
) ${T};

CREATE TABLE IF NOT EXISTS header_messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  content VARCHAR(500) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  ${TS}
) ${T};

CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  title VARCHAR(200) NOT NULL,
  message TEXT NULL,
  link VARCHAR(255) NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notif_user (user_id, is_read)
) ${T};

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
) ${T};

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
) ${T};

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
) ${T};

CREATE TABLE IF NOT EXISTS doc_counters (
  prefix VARCHAR(20) NOT NULL,
  period VARCHAR(20) NOT NULL,
  last_no INT NOT NULL DEFAULT 0,
  PRIMARY KEY (prefix, period)
) ${T};
`;

export function buildSchema(): string {
  const parts: string[] = [STATIC_TABLES.trim()];
  for (const m of MODULE_LIST) {
    const cols = m.headerFields.map((f) => `  \`${f.name}\` ${sqlTypeOf(f)}`);
    const extra =
      m.key === 'cancel_invoice'
        ? ['  no_invoice_pengganti_at DATETIME NULL', '  no_invoice_pengganti_by VARCHAR(150) NULL']
        : [];
    parts.push(`CREATE TABLE IF NOT EXISTS ${m.table} (
  id INT AUTO_INCREMENT PRIMARY KEY,
  cabang_id INT NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'DRAFT',
  submitted_by INT NOT NULL,
  nama_admin VARCHAR(150) NULL,
  no_wa_admin VARCHAR(30) NULL,
${cols.join(',\n')},
${extra.length ? extra.join(',\n') + ',\n' : ''}  parallel_approvals JSON NULL,
  rejection_reason TEXT NULL,
  revision_notes TEXT NULL,
  print_status VARCHAR(20) NOT NULL DEFAULT 'NOT_PRINTED',
  printed_by VARCHAR(150) NULL,
  printed_at DATETIME NULL,
  submitted_at DATETIME NULL,
  finished_at DATETIME NULL,
  last_action_at DATETIME NULL,
  deleted_at DATETIME NULL,
  ${TS},
  INDEX idx_${m.table}_status (status),
  INDEX idx_${m.table}_cabang (cabang_id),
  INDEX idx_${m.table}_date (\`${m.dateField}\`)
) ${T};`);
    if (m.itemsTable && m.itemFields) {
      const icols = m.itemFields.map((f) => `  \`${f.name}\` ${sqlTypeOf(f)}`);
      parts.push(`CREATE TABLE IF NOT EXISTS ${m.itemsTable} (
  id INT AUTO_INCREMENT PRIMARY KEY,
  parent_id INT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  no_urut INT NULL,
  is_approved TINYINT(1) NOT NULL DEFAULT 1,
${icols.join(',\n')},
  INDEX idx_${m.itemsTable}_parent (parent_id),
  CONSTRAINT fk_${m.itemsTable}_parent FOREIGN KEY (parent_id) REFERENCES ${m.table}(id) ON DELETE CASCADE
) ${T};`);
    }
  }
  return parts.join('\n\n') + '\n';
}
