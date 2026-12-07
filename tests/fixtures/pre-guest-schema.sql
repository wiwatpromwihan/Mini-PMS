CREATE TABLE IF NOT EXISTS rooms (
  id INTEGER PRIMARY KEY,
  number TEXT NOT NULL UNIQUE CHECK (trim(number) <> ''),
  room_type TEXT NOT NULL CHECK (room_type IN ('Standard', 'Deluxe', 'Suite')),
  nightly_rate INTEGER NOT NULL CHECK (nightly_rate > 0),
  needs_cleaning INTEGER NOT NULL DEFAULT 0 CHECK (needs_cleaning IN (0, 1))
) STRICT;

CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY,
  room_id INTEGER NOT NULL REFERENCES rooms(id),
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
  cancelled_at TEXT
) STRICT;
