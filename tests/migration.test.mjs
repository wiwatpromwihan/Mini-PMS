import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { migrate } from '../server/database.ts';

test('upgrade legacy bookings twice and synchronize housekeeping in both directions', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(readFileSync(new URL('./fixtures/pre-guest-schema.sql', import.meta.url), 'utf8'));
    db.exec(`INSERT INTO rooms VALUES(99,'105','Deluxe',1800,1);
      INSERT INTO bookings(room_id,guest_name,guest_count,nightly_rate,status,reserved_from,reserved_until)
      VALUES(99,'แขกเดิม',2,1500,'confirmed','2026-12-01','2026-12-04')`);
    const original = db.prepare('SELECT * FROM bookings').get();
    migrate(db);
    migrate(db);
    assert.deepEqual({...db.prepare('SELECT * FROM bookings').get()}, {...original, guest_id:null, channel:'Walk-in', created_at:null});
    const room = () => ({...db.prepare('SELECT hk_status,needs_cleaning FROM rooms WHERE id=99').get()});
    assert.deepEqual(room(), {hk_status:'dirty', needs_cleaning:1});
    db.exec("UPDATE rooms SET hk_status='inspected'");
    assert.deepEqual(room(), {hk_status:'inspected', needs_cleaning:0});
    db.exec("UPDATE rooms SET needs_cleaning=1");
    assert.deepEqual(room(), {hk_status:'dirty', needs_cleaning:1});
    db.exec("UPDATE rooms SET hk_status='ooo'");
    assert.deepEqual(room(), {hk_status:'ooo', needs_cleaning:1});
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  } finally { db.close(); }
});
