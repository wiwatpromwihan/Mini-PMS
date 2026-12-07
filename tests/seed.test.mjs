import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

test('รัน seed ซ้ำได้และคงข้อมูลห้องเดิม', () => {
  const directory = mkdtempSync(join(tmpdir(), 'mini-pms-'));
  try {
    cpSync(new URL('../server/', import.meta.url), join(directory, 'server'), { recursive: true });
    const seed = () => execFileSync(process.execPath, ['server/seed.ts'], { cwd: directory });
    seed();
    for (let i=0; i<2; i++) {
      execFileSync(process.execPath, ['server/seed.ts','--demo'], {cwd: directory});
    }
    const demo = new DatabaseSync(join(directory,'data/demo.sqlite'));
    try {
      for (const table of ['users','guests','audit_logs','tax_invoices','folios','bookings']) {
        assert.equal(demo.prepare('SELECT count(*) AS n FROM '+table).get().n,1);
      }
      assert.equal(demo.prepare('SELECT count(*) AS n FROM roles').get().n,5);
      assert.deepEqual({...demo.prepare('SELECT count(*) AS n,sum(amount) AS balance FROM folio_transactions').get()},
        {n:2,balance:0});
      assert.deepEqual(demo.prepare('PRAGMA foreign_key_check').all(),[]);
    } finally {demo.close();}
    const db = new DatabaseSync(join(directory, 'data/hotel.sqlite'));
    try {
      const rooms = db.prepare('SELECT * FROM rooms ORDER BY id').all();
      assert.equal(rooms.length, 30);
      for (const [index, room] of rooms.entries()) {
        const number = index < 18 ? 101 + index : index < 28 ? 201 + index - 18 : 301 + index - 28;
        assert.equal(room.number, String(number));
        assert.equal(room.room_type, index < 18 ? 'Standard' : index < 28 ? 'Deluxe' : 'Suite');
        assert.equal(room.nightly_rate, index < 18 ? 1200 : index < 28 ? 1800 : 3500);
        assert.equal(room.needs_cleaning, 0);
      }
      db.exec("UPDATE rooms SET number = '119', needs_cleaning = 1 WHERE id = 101");
      seed();
      assert.equal(db.prepare('SELECT count(*) AS n FROM rooms').get().n, 30);
      assert.equal(db.prepare("SELECT needs_cleaning FROM rooms WHERE number = '119'").get().needs_cleaning, 1);
    } finally {
      db.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
