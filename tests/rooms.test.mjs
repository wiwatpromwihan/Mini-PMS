import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { roomRoutes } from '../server/rooms.ts';

test('อ่านและแก้ไขห้องผ่าน HTTP และตรวจราคาต่อคืน', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../server/schema.sql', import.meta.url), 'utf8'));
  db.exec("INSERT INTO rooms(id,number,room_type,nightly_rate) VALUES (1,'101','Standard',1200),(2,'102','Standard',1200)");
  const app = express();
  app.use(express.json());
  app.use('/api/rooms', roomRoutes(db));
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port + '/api/rooms';
    const patch = body => fetch(url + '/1', {
      method: 'PATCH', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body)
    });
    assert.equal((await (await fetch(url)).json()).length, 2);
    assert.equal((await fetch(url + '/99')).status, 404);
    assert.equal((await patch({number:'102'})).status, 409);
    for (const body of [{}, {number:' '}, {room_type:'Other'}, {nightly_rate:0}, {nightly_rate:-1}, {nightly_rate:1200.5}, {nightly_rate:'1500'}, {nightly_rate:null}]) {
      assert.equal((await patch(body)).status, 400);
    }
    assert.equal((await patch({number:'119',room_type:'Suite'})).status, 200);
    assert.deepEqual(await (await fetch(url + '/1')).json(), {
      id:1, number:'119', room_type:'Suite', nightly_rate:1200, needs_cleaning:0
    });
    assert.equal((await patch({nightly_rate:3500})).status, 200);
    assert.deepEqual(await (await fetch(url + '/1')).json(), {
      id:1, number:'119', room_type:'Suite', nightly_rate:3500, needs_cleaning:0
    });
  } finally {
    server.close();
    db.close();
  }
});
