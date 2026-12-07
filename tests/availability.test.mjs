import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { availableRooms } from '../server/availability.ts';

const cases = [
  ['จองซ้อนบางส่วน', '23', '25', 'confirmed', null, false],
  ['จองครอบช่วงเดิม', '23', '28', 'confirmed', null, false],
  ['เข้าวันที่แขกเดิมออก', '27', '28', 'confirmed', null, true],
  ['จองห้องที่ยกเลิกแล้ว', '24', '27', 'cancelled', null, true],
  ['แก้รายการเดิม', '24', '27', 'confirmed', 1, true],
  ['ต่อวันพักชนแขกคนถัดไป', '24', '28', 'checked_in', 1, false],
  ['ขายคืนที่เหลือหลังออกก่อนกำหนด', '26', '27', 'checked_out', null, true],
];

for (const [name, start, end, status, excludeId, expected] of cases) {
  test(name, () => {
    const db = new DatabaseSync(':memory:');
    try {
      db.exec(readFileSync(new URL('../server/schema.sql', import.meta.url), 'utf8'));
      db.exec("INSERT INTO rooms(id,number,room_type,nightly_rate,needs_cleaning) VALUES (101,'101','Standard',1200,0),(102,'102','Standard',1200,0)");
      const book = db.prepare(`
        INSERT INTO bookings (room_id, guest_name, guest_count, nightly_rate,
          reserved_from, reserved_until, status, actual_check_out)
        VALUES (101, 'Guest', 1, 1200, ?, ?, ?, ?)
      `);
      book.run('2026-12-24', '2026-12-27', status, status === 'checked_out' ? '2026-12-26' : null);
      if (status === 'checked_in') book.run('2026-12-27', '2026-12-29', 'confirmed', null);
      const rooms = availableRooms(db, '2026-12-' + start, '2026-12-' + end, excludeId);
      assert.deepEqual(rooms.map(room => room.id), expected ? [101, 102] : [102]);
    } finally {
      db.close();
    }
  });
}

test('เลขห้องที่ยาวไม่เท่ากันเรียงตามค่าตัวเลข', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(readFileSync(new URL('../server/schema.sql', import.meta.url), 'utf8'));
    db.exec("INSERT INTO rooms(id,number,room_type,nightly_rate) VALUES (1,'1000','Standard',1200),(2,'99','Standard',1200)");
    assert.deepEqual(availableRooms(db,'2026-12-01','2026-12-02').map(room => room.number), ['99','1000']);
  } finally { db.close(); }
});
