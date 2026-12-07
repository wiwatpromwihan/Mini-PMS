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
  db.exec("INSERT INTO rooms(id,number,room_type,nightly_rate,needs_cleaning) VALUES (205,'205','Deluxe',1800,0)");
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
    const overlap = await send('/', 'POST', {...data, reserved_from:'2026-12-26', reserved_until:'2026-12-29'});
    assert.equal(overlap.status, 409);
    const {error} = await overlap.json();
    assert.match(error, /ห้อง 205.*เช็คอิน 24 ธ\.ค\. 2026 – เช็คเอาท์ 27 ธ\.ค\. 2026/);
    assert.doesNotMatch(error, /26 ธ\.ค\.|29 ธ\.ค\./);
    const original = await (await fetch(url+'/1')).json();
    assert.equal(original.channel, 'Walk-in');
    assert.ok(original.guest_id);
    assert.equal(db.prepare('SELECT count(*) AS n FROM guests').get().n, 1);
    assert.equal((await send('/1','PATCH',{channel:'Unknown'})).status,400);
    assert.equal((await (await send('/1','PATCH',{channel:'Agoda'})).json()).channel,'Agoda');
    const later = {...data, reserved_from:'2027-01-01', reserved_until:'2027-01-02', channel:'Direct'};
    assert.equal((await send('/','POST',{...later,guest_id:999})).status,400);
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
    const linked = await (await send('/','POST',{...later,guest_id:original.guest_id})).json();
    assert.equal(linked.guest_id, original.guest_id);
    assert.equal(linked.channel, 'Direct');
    assert.equal(db.prepare('SELECT count(*) AS n FROM guests').get().n, 2);
  } finally {
    server.close();
    db.close();
    rmSync(dir,{recursive:true,force:true});
  }
});

test('นำเข้า Excel 400 รายการ บันทึกแถวที่ผ่าน และตรวจซ้ำเมื่อแก้แถวที่ชน', async () => {
  const { Workbook } = (await import('exceljs')).default;
  const { readBookings, writeBookings } = await import('../client/src/bookingWorkbook.ts');
  const workbook = new Workbook();
  const sheet = workbook.addWorksheet('ต้นทาง');
  sheet.addRow(['ชื่อแขก', 'เลขห้อง', 'วันเช็คอิน', 'วันเช็คเอาท์', 'จำนวนผู้เข้าพัก']);
  const date = (offset) => new Date(Date.UTC(2026, 11, 30 + offset));
  for (let i = 0; i < 400; i++) {
    const offset = i === 1 ? 0 : i * 2;
    sheet.addRow([`แขก ${i + 1}`, 205, date(offset), date(offset + 2), 1]);
  }
  const source = await readBookings(await workbook.xlsx.writeBuffer());
  assert.equal(source.length, 400);
  assert.equal(source[0].values.reserved_from, '2026-12-30');
  assert.equal(source[1].line, 3);

  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../server/schema.sql', import.meta.url), 'utf8'));
  db.exec("INSERT INTO rooms(id,number,room_type,nightly_rate) VALUES (205,'205','Deluxe',1800),(206,'206','Deluxe',1800)");
  const app = express();
  app.use(express.json(), bookingRoutes(db));
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;
    const send = async rows => {
      const response = await fetch(base + '/import', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({rows: rows.map(values => ({...values, guest_count:Number(values.guest_count)}))}),
      });
      assert.equal(response.status, 200);
      return response.json();
    };
    const result = await send(source.map(row => row.values));
    assert.equal(result.filter(row => row.saved).length, 399);
    assert.match(result[1].error, /30 ธ\.ค\. 2026.*1 ม\.ค\. 2027/);
    assert.equal((await send([source[1].values]))[0].saved, false);
    assert.deepEqual(await send([{...source[1].values, room_number:'206'}]), [{saved:true}]);
    const available = await (await fetch(base + '/availability?from=2026-12-31&until=2027-01-01')).json();
    assert.equal(available.length, 0);

    const bookings = await (await fetch(base)).json();
    assert.equal(bookings.length, 400);
    assert.ok(bookings.every(booking => booking.status === 'confirmed' && booking.created_at));
    const exported = new Workbook();
    const buffer = await writeBookings(bookings);
    await exported.xlsx.load(buffer);
    assert.equal(exported.getWorksheet('2026-12').actualRowCount, 3);
    assert.equal(exported.getWorksheet('2026-12').getCell('F1').text, 'วันที่สร้างการจอง');
    assert.match(exported.getWorksheet('2026-12').getCell('F2').text, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal((await readBookings(buffer)).length, 400);
  } finally {
    server.close();
    db.close();
  }
});
