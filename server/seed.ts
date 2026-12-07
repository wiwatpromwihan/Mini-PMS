import { readFileSync } from 'node:fs';
import { openDatabase } from './database.ts';

const groups = [
  { first: 101, last: 118, type: 'Standard', rate: 1200 },
  { first: 201, last: 210, type: 'Deluxe', rate: 1800 },
  { first: 301, last: 302, type: 'Suite', rate: 3500 },
];

const db = openDatabase();
try {
  db.exec('BEGIN IMMEDIATE');
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  const insert = db.prepare(`
    INSERT INTO rooms (id, number, room_type, nightly_rate)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO NOTHING
  `);
  for (const group of groups) {
    for (let number = group.first; number <= group.last; number++) {
      // รหัสภายในคงเดิมแม้พนักงานเปลี่ยนเลขห้องที่แสดง
      insert.run(number, String(number), group.type, group.rate);
    }
  }
  db.exec('COMMIT');
  console.log('เตรียมข้อมูลห้องพักเรียบร้อย');
} finally {
  db.close();
}
