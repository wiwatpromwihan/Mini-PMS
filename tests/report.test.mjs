import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { monthlyReport } from '../server/operations.ts';

test('รายงานข้ามปี นับวันกันห้องสำหรับรายได้และวันเข้าจริงสำหรับ occupancy',()=>{
  const db=new DatabaseSync(':memory:');
  try {
    db.exec(readFileSync(new URL('../server/schema.sql',import.meta.url),'utf8'));
    db.exec("INSERT INTO rooms(id,number,room_type,nightly_rate,needs_cleaning) VALUES (205,'205','Deluxe',1800,0)");
    db.exec(`INSERT INTO bookings(room_id, guest_name, guest_count, reserved_from, reserved_until,
      actual_check_in, nightly_rate, status) VALUES (205,'guest',1,'2026-12-29','2027-01-04','2026-12-30',1800,'checked_in')`);
    const december=monthlyReport(db,'2026-12','2027-01-01');
    assert.equal(december.occupied,2);
    assert.equal(december.capacity,930);
    assert.equal(december.revenue,5400);
    assert.equal(monthlyReport(db,'2027-01','2027-01-01').revenue,0);
    db.exec("UPDATE bookings SET actual_check_out='2027-01-02',status='checked_out'");
    assert.equal(monthlyReport(db,'2027-01','2027-01-10').revenue,1800);
  } finally {db.close();}
});
