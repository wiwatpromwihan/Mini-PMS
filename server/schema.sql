CREATE TABLE IF NOT EXISTS guests (
  id INTEGER PRIMARY KEY,
  full_name TEXT NOT NULL CHECK (trim(full_name) <> ''),
  nationality TEXT,
  id_type TEXT CHECK (id_type IN ('thai_id','passport')),
  id_number TEXT,
  gender TEXT,
  birth_date TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  occupation TEXT,
  company TEXT,
  is_vip INTEGER NOT NULL DEFAULT 0 CHECK (is_vip IN (0,1)),
  preferences TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

CREATE TABLE IF NOT EXISTS rooms (
  id INTEGER PRIMARY KEY,
  hk_status TEXT NOT NULL DEFAULT 'clean' CHECK (hk_status IN ('clean','dirty','inspected','pickup','ooo','oos')),
  number TEXT NOT NULL UNIQUE CHECK (trim(number) <> ''),
  room_type TEXT NOT NULL CHECK (room_type IN ('Standard', 'Deluxe', 'Suite')),
  nightly_rate INTEGER NOT NULL CHECK (nightly_rate > 0),
  needs_cleaning INTEGER NOT NULL DEFAULT 0 CHECK (needs_cleaning IN (0, 1))
) STRICT;

CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY,
  room_id INTEGER NOT NULL REFERENCES rooms(id),
  guest_id INTEGER REFERENCES guests(id),
  channel TEXT NOT NULL DEFAULT 'Walk-in' CHECK (channel IN ('Walk-in','Direct','Agoda','Booking.com','Trip.com','Line OA','Corporate')),
  guest_name TEXT NOT NULL CHECK (trim(guest_name) <> ''),
  contact TEXT,
  guest_count INTEGER NOT NULL CHECK (guest_count > 0),
  notes TEXT,
  reserved_from TEXT NOT NULL,
  reserved_until TEXT NOT NULL CHECK (reserved_until > reserved_from),
  actual_check_in TEXT,
  actual_check_out TEXT,
  nightly_rate INTEGER NOT NULL CHECK (nightly_rate > 0),
  status TEXT NOT NULL CHECK (status IN ('confirmed', 'checked_in', 'checked_out', 'cancelled')),
  created_at TEXT,
  cancelled_at TEXT
) STRICT;

CREATE TABLE IF NOT EXISTS roles (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE CHECK (name IN ('admin','manager','front_desk','housekeeping','accounting')),
  permissions_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(permissions_json))
) STRICT;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role_id INTEGER NOT NULL REFERENCES roles(id),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  detail_json TEXT CHECK (json_valid(detail_json)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

CREATE TABLE IF NOT EXISTS folios (
  id INTEGER PRIMARY KEY,
  booking_id INTEGER NOT NULL UNIQUE REFERENCES bookings(id),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  closed_at TEXT
) STRICT;

-- Monetary amounts in the following two tables are integer satang.
CREATE TABLE IF NOT EXISTS folio_transactions (
  id INTEGER PRIMARY KEY,
  folio_id INTEGER NOT NULL REFERENCES folios(id),
  business_date TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('room','extra_bed','abf','lunch','dinner','other','payment')),
  description TEXT,
  amount INTEGER NOT NULL CHECK (CASE WHEN category='payment' THEN amount<=0 ELSE amount>=0 END),
  is_void INTEGER NOT NULL DEFAULT 0 CHECK (is_void IN (0,1)),
  posted_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;

CREATE TABLE IF NOT EXISTS tax_invoices (
  id INTEGER PRIMARY KEY,
  invoice_no TEXT NOT NULL UNIQUE,
  folio_id INTEGER NOT NULL REFERENCES folios(id),
  customer_name TEXT NOT NULL,
  tax_id TEXT,
  branch_code TEXT,
  customer_address TEXT,
  subtotal INTEGER NOT NULL,
  vat_amount INTEGER NOT NULL,
  grand_total INTEGER NOT NULL,
  issued_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  issued_by INTEGER REFERENCES users(id)
) STRICT;

CREATE TRIGGER IF NOT EXISTS rooms_hk_update AFTER UPDATE OF hk_status ON rooms
WHEN NEW.hk_status NOT IN ('ooo','oos') AND NEW.needs_cleaning != (NEW.hk_status IN ('dirty','pickup'))
BEGIN
  UPDATE rooms SET needs_cleaning = (NEW.hk_status IN ('dirty','pickup')) WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS rooms_cleaning_update AFTER UPDATE OF needs_cleaning ON rooms
WHEN NEW.hk_status NOT IN ('ooo','oos') AND NEW.needs_cleaning != (NEW.hk_status IN ('dirty','pickup'))
BEGIN
  UPDATE rooms SET hk_status = CASE NEW.needs_cleaning WHEN 1 THEN 'dirty' ELSE 'clean' END WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS rooms_hk_insert AFTER INSERT ON rooms
WHEN NEW.hk_status NOT IN ('ooo','oos') AND NEW.needs_cleaning != (NEW.hk_status IN ('dirty','pickup'))
BEGIN
  UPDATE rooms SET
    hk_status = CASE WHEN NEW.hk_status='clean' AND NEW.needs_cleaning=1 THEN 'dirty' ELSE NEW.hk_status END,
    needs_cleaning = (NEW.hk_status IN ('dirty','pickup') OR (NEW.hk_status='clean' AND NEW.needs_cleaning=1))
  WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS bookings_created_at AFTER INSERT ON bookings
WHEN NEW.created_at IS NULL
BEGIN
  UPDATE bookings SET created_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=NEW.id;
END;
