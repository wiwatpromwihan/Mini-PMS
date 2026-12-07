import { mkdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

export function migrate(db: DatabaseSync) {
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; BEGIN IMMEDIATE');
  try {
    // An empty column list means schema.sql will create the whole table.
    const rooms = db.prepare('PRAGMA table_info(rooms)').all();
    if (rooms.length && !rooms.some(column => column.name === 'hk_status')) {
      db.exec(`ALTER TABLE rooms ADD COLUMN hk_status TEXT NOT NULL DEFAULT 'clean'
        CHECK (hk_status IN ('clean','dirty','inspected','pickup','ooo','oos'));
        UPDATE rooms SET hk_status='dirty' WHERE needs_cleaning=1`);
    }
    const bookings = db.prepare('PRAGMA table_info(bookings)').all();
    if (bookings.length && !bookings.some(column => column.name === 'created_at')) {
      db.exec('ALTER TABLE bookings ADD COLUMN created_at TEXT');
    }
    if (bookings.length && !bookings.some(column => column.name === 'guest_id')) {
      db.exec('ALTER TABLE bookings ADD COLUMN guest_id INTEGER REFERENCES guests(id)');
    }
    if (bookings.length && !bookings.some(column => column.name === 'channel')) {
      db.exec(`ALTER TABLE bookings ADD COLUMN channel TEXT NOT NULL DEFAULT 'Walk-in'
        CHECK (channel IN ('Walk-in','Direct','Agoda','Booking.com','Trip.com','Line OA','Corporate'))`);
    }
    db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function openDatabase(filename: 'hotel.sqlite' | 'demo.sqlite' = 'hotel.sqlite') {
  const directory = new URL('../data/', import.meta.url);
  mkdirSync(directory, { recursive: true });
  const db = new DatabaseSync(fileURLToPath(new URL(filename, directory)));
  try {
    migrate(db);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
