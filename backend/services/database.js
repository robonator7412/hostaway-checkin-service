const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '../data/notifier.db');

// Ensure data directory exists
const fs = require('fs');
const dataDir = path.dirname(DB_PATH);
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const db = new Database(DB_PATH);

// Enable WAL mode for better concurrent performance
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS clients (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    inbound_address TEXT NOT NULL UNIQUE,
    notify_email TEXT NOT NULL,
    custom_subject TEXT DEFAULT 'New Airbnb Booking!',
    active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS properties (
    id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL,
    name TEXT NOT NULL,
    airbnb_listing_id TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (client_id) REFERENCES clients(id)
  );

  CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL,
    property_id TEXT,
    guest_name TEXT,
    check_in TEXT,
    check_out TEXT,
    guests_count TEXT,
    raw_email TEXT,
    notified_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (client_id) REFERENCES clients(id)
  );

  CREATE TABLE IF NOT EXISTS email_logs (
    id TEXT PRIMARY KEY,
    client_id TEXT,
    inbound_from TEXT,
    inbound_to TEXT,
    parsed_guest TEXT,
    parsed_checkin TEXT,
    parsed_checkout TEXT,
    status TEXT,
    error TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS hostaway_checkins (
    id TEXT PRIMARY KEY,
    reservation_id TEXT,
    client_id TEXT,
    property_code TEXT NOT NULL,
    guest_name TEXT NOT NULL,
    arrival_date TEXT NOT NULL,   -- YYYY-MM-DD
    departure_date TEXT,
    client_email TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    notified_at TEXT,
    last_attempt_at TEXT,
    last_error TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    last_seen_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (client_id) REFERENCES clients(id),
    UNIQUE(property_code, guest_name, arrival_date)
  );

  CREATE INDEX IF NOT EXISTS idx_hostaway_checkins_arrival_notified
    ON hostaway_checkins(arrival_date, notified_at);

  CREATE INDEX IF NOT EXISTS idx_hostaway_checkins_reservation_id
    ON hostaway_checkins(reservation_id);
`);

module.exports = db;
