import type { DbClient } from './adapter.js';
import { nowIso } from '../utils/normalize.js';

export const DEFAULT_INVOICE_DESIGN = {
  layoutStyle: 'classic',
  accentColor: '#D97706',
  showLogo: true,
  showQrOnInvoice: true,
  footerNote: 'Thank you for choosing Lokesh Motors.',
  termsText: 'All replaced spare parts and labour are covered under standard workshop terms discussed at delivery.',
};

export const DEFAULT_PREFERENCES = {
  defaultEstimatedHours: 4,
  defaultLabourNote: 'General two-wheeler service & labour',
  enableGstField: false,
};

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    username TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL DEFAULT '',
    mobile TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL CHECK (role IN ('ADMIN', 'STAFF')),
    permissions_json TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    must_change_password INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    recovery_key_hash TEXT NOT NULL DEFAULT '',
    failed_login_count INTEGER NOT NULL DEFAULT 0,
    locked_until TEXT,
    last_login_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    user_agent TEXT NOT NULL DEFAULT '',
    ip_address TEXT NOT NULL DEFAULT '',
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS password_resets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    created_by TEXT NOT NULL DEFAULT '',
    expires_at TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS media_assets (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('logo', 'upi_qr')),
    mime_type TEXT NOT NULL,
    file_name TEXT NOT NULL,
    data_base64 TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    created_by TEXT NOT NULL DEFAULT ''
  )`,

  `CREATE TABLE IF NOT EXISTS shop_settings (
    id TEXT PRIMARY KEY,
    shop_name TEXT NOT NULL DEFAULT 'LOKESH MOTORS',
    tagline TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    whatsapp_number TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    gst_number TEXT NOT NULL DEFAULT '',
    upi_id TEXT NOT NULL DEFAULT '',
    upi_payee_name TEXT NOT NULL DEFAULT 'LOKESH MOTORS',
    logo_asset_id TEXT NOT NULL DEFAULT '',
    qr_asset_id TEXT NOT NULL DEFAULT '',
    invoice_prefix TEXT NOT NULL DEFAULT 'LM-INV',
    invoice_design_json TEXT NOT NULL,
    default_theme TEXT NOT NULL DEFAULT 'light',
    preferences_json TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    updated_by TEXT NOT NULL DEFAULT ''
  )`,

  `CREATE TABLE IF NOT EXISTS customers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    mobile TEXT NOT NULL,
    mobile_normalized TEXT NOT NULL UNIQUE,
    alt_mobile TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    registered_at TEXT NOT NULL,
    created_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS vehicles (
    id TEXT PRIMARY KEY,
    customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    registration_number TEXT NOT NULL,
    registration_normalized TEXT NOT NULL UNIQUE,
    brand TEXT NOT NULL,
    model TEXT NOT NULL,
    vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('Bike', 'Scooty')),
    color TEXT NOT NULL DEFAULT '',
    year TEXT NOT NULL DEFAULT '',
    registered_at TEXT NOT NULL,
    created_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS services (
    id TEXT PRIMARY KEY,
    service_code TEXT NOT NULL UNIQUE,
    customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
    complaint TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN (
      'Vehicle Received',
      'Waiting for Inspection',
      'In Progress',
      'Waiting for Spare Parts',
      'Ready for Delivery',
      'Delivered'
    )),
    received_at TEXT NOT NULL,
    assigned_mechanic_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    assigned_mechanic_name TEXT NOT NULL DEFAULT '',
    estimated_delivery_at TEXT,
    delivered_at TEXT,
    odometer_km TEXT NOT NULL DEFAULT '',
    fuel_level TEXT NOT NULL DEFAULT '',
    service_notes TEXT NOT NULL DEFAULT '',
    spare_parts_json TEXT NOT NULL DEFAULT '[]',
    estimated_cost REAL NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS service_status_history (
    id TEXT PRIMARY KEY,
    service_id TEXT NOT NULL REFERENCES services(id) ON DELETE CASCADE,
    from_status TEXT,
    to_status TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    changed_by_id TEXT,
    changed_by_name TEXT NOT NULL,
    changed_at TEXT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS invoices (
    id TEXT PRIMARY KEY,
    invoice_number TEXT NOT NULL UNIQUE,
    service_id TEXT REFERENCES services(id) ON DELETE SET NULL,
    customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    vehicle_id TEXT NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
    service_description TEXT NOT NULL,
    spare_parts_json TEXT NOT NULL DEFAULT '[]',
    parts_subtotal REAL NOT NULL DEFAULT 0,
    labour_charges REAL NOT NULL DEFAULT 0,
    additional_charges REAL NOT NULL DEFAULT 0,
    additional_charges_note TEXT NOT NULL DEFAULT '',
    discount REAL NOT NULL DEFAULT 0,
    total_amount REAL NOT NULL DEFAULT 0,
    paid_amount REAL NOT NULL DEFAULT 0,
    balance_amount REAL NOT NULL DEFAULT 0,
    payment_status TEXT NOT NULL CHECK (payment_status IN ('Unpaid', 'Partial', 'Paid')),
    invoice_date TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    created_by_id TEXT,
    created_by_name TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS invoice_audit_logs (
    id TEXT PRIMARY KEY,
    invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    before_json TEXT,
    after_json TEXT NOT NULL,
    edited_by_id TEXT,
    edited_by_name TEXT NOT NULL,
    edited_at TEXT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    payment_code TEXT NOT NULL UNIQUE,
    invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
    customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    amount REAL NOT NULL CHECK (amount > 0),
    payment_type TEXT NOT NULL CHECK (payment_type IN ('Advance', 'Final', 'Partial', 'Settlement')),
    payment_method TEXT NOT NULL CHECK (payment_method IN ('Cash', 'UPI', 'Other')),
    reference_number TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    received_at TEXT NOT NULL,
    confirmed_by_id TEXT,
    confirmed_by_name TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS activity_logs (
    id TEXT PRIMARY KEY,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    action TEXT NOT NULL,
    summary TEXT NOT NULL,
    actor_id TEXT,
    actor_name TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS sequences (
    seq_key TEXT PRIMARY KEY,
    last_value INTEGER NOT NULL DEFAULT 0
  )`,

  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_vehicles_customer ON vehicles(customer_id)`,
  `CREATE INDEX IF NOT EXISTS idx_services_customer ON services(customer_id)`,
  `CREATE INDEX IF NOT EXISTS idx_services_vehicle ON services(vehicle_id)`,
  `CREATE INDEX IF NOT EXISTS idx_services_status ON services(status)`,
  `CREATE INDEX IF NOT EXISTS idx_services_received_at ON services(received_at)`,
  `CREATE INDEX IF NOT EXISTS idx_service_history_service ON service_status_history(service_id)`,
  `CREATE INDEX IF NOT EXISTS idx_invoices_customer ON invoices(customer_id)`,
  `CREATE INDEX IF NOT EXISTS idx_invoices_service ON invoices(service_id)`,
  `CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(payment_status)`,
  `CREATE INDEX IF NOT EXISTS idx_invoices_date ON invoices(invoice_date)`,
  `CREATE INDEX IF NOT EXISTS idx_payments_invoice ON payments(invoice_id)`,
  `CREATE INDEX IF NOT EXISTS idx_payments_received ON payments(received_at)`,
  `CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_logs(created_at)`
];

export async function initializeSchema(db: DbClient): Promise<void> {
  for (const stmt of SCHEMA_STATEMENTS) {
    await db.exec(stmt);
  }

  // Ensure single shop_settings configuration row exists (without creating any demo data or accounts!)
  const existingSettings = await db.get<{ id: string }>('SELECT id FROM shop_settings WHERE id = ?', ['default']);
  if (!existingSettings) {
    await db.run(
      `INSERT INTO shop_settings (
        id, shop_name, tagline, phone, whatsapp_number, address, gst_number,
        upi_id, upi_payee_name, logo_asset_id, qr_asset_id, invoice_prefix,
        invoice_design_json, default_theme, preferences_json, updated_at, updated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'default',
        'LOKESH MOTORS',
        'Two-Wheeler Service & Genuine Spares',
        '',
        '',
        '',
        '',
        '',
        'LOKESH MOTORS',
        '',
        '',
        'LM-INV',
        JSON.stringify(DEFAULT_INVOICE_DESIGN),
        'light',
        JSON.stringify(DEFAULT_PREFERENCES),
        nowIso(),
        'system',
      ],
    );
  }
}

export async function nextSequenceCode(db: DbClient, seqKey: string, prefix: string): Promise<string> {
  const year = new Date().getFullYear();
  const fullKey = `${seqKey}:${year}`;
  const existing = await db.get<{ last_value: number }>(
    'SELECT last_value FROM sequences WHERE seq_key = ?',
    [fullKey],
  );
  let nextVal = 1;
  if (!existing) {
    await db.run('INSERT INTO sequences (seq_key, last_value) VALUES (?, ?)', [fullKey, 1]);
  } else {
    nextVal = Number(existing.last_value) + 1;
    await db.run('UPDATE sequences SET last_value = ? WHERE seq_key = ?', [nextVal, fullKey]);
  }
  const padded = String(nextVal).padStart(4, '0');
  return `${prefix}-${year}-${padded}`;
}
