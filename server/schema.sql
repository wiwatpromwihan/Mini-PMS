CREATE TABLE IF NOT EXISTS rooms (
  id INTEGER PRIMARY KEY,
  number TEXT NOT NULL UNIQUE CHECK (trim(number) <> ''),
  room_type TEXT NOT NULL CHECK (room_type IN ('Standard', 'Deluxe', 'Suite')),
  nightly_rate INTEGER NOT NULL CHECK (nightly_rate > 0),
  needs_cleaning INTEGER NOT NULL DEFAULT 0 CHECK (needs_cleaning IN (0, 1))
) STRICT;
