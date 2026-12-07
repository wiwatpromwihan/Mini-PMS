import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { bookingRoutes } from '../server/bookings.ts';

test('จองห้องพร้อมกัน มาช้า ออกก่อนกำหนด และยกเลิก', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pms-api-'));
  const db = new DatabaseSync(join(dir, 'test.sqlite'));
  db.exec(readFileSync(new URL('../server/schema.sql', import.meta.url), 'utf8'));
  db.exec("INSERT INTO rooms VALUES (205,'205','Deluxe',1800,0)");
  let day = '2026-12-25';
  const app = express();
  app.use(express.json(), bookingRoutes(db, () => day));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  const send = (path, method, body) => fetch(url + path, {
    method, headers: {'Content-Type':'application/json'}, body: JSON.stringify(body)
  });
  const data = {room_id:205, guest_name:'สมชาย', guest_count:2, reserved_from:'2026-12-24', reserved_until:'2026-12-27'};
  try {
    for (const invalid of [{guest_name:' '},{guest_count:0},{reserved_from:'2026-02-30'},{room_id:999},{total:1}])
      assert.equal((await send('/', 'POST', {...data,...invalid})).status, 400);
    const race = await Promise.all([send('/', 'POST', data), send('/', 'POST', data)]);
    assert.deepEqual(race.map(r => r.status).sort(), [201,409]);
    const change = (id,status) => send('/'+id+'/status','PATCH',{status});
    assert.equal((await (await change(1,'checked_in')).json()).total,5400);
    assert.equal((await change(1,'cancelled')).status,409);
    assert.equal((await send('/1','PATCH',{reserved_until:'2026-12-28'})).status,200);
    day = '2026-12-26';
    assert.equal((await (await change(1,'checked_out')).json()).total,3600);
    assert.equal((await send('/','POST',{...data,reserved_from:day})).status,201);
    assert.equal((await change(2,'checked_in')).status,409);
    const cancelled = await (await change(2,'cancelled')).json();
    assert.equal(cancelled.total,0);
    assert.ok(cancelled.cancelled_at);
    assert.equal((await (await fetch(url+'/availability?from=2026-12-26&until=2026-12-27')).json()).length,1);
  } finally {
    server.close();
    db.close();
    rmSync(dir,{recursive:true,force:true});
  }
});
