import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {monthlyReport,revenueReport,pickupReport,dashboardReport} from '../server/operations.ts';

test('ADR, RevPAR and channel totals use charged nights including late arrival',()=>{
  const db=new DatabaseSync(':memory:');
  try {
    db.exec(readFileSync(new URL('../server/schema.sql',import.meta.url),'utf8'));
    db.exec(`INSERT INTO rooms(id,number,room_type,nightly_rate) VALUES(1,'101','Standard',1200);
      INSERT INTO bookings(room_id,guest_name,guest_count,nightly_rate,status,reserved_from,reserved_until,actual_check_in,actual_check_out,channel,created_at)
      VALUES(1,'A',1,1200,'checked_out','2026-12-24','2026-12-27','2026-12-25','2026-12-27','Direct','2026-12-01T18:00:00Z'),
      (1,'B',1,1800,'checked_in','2026-12-28','2026-12-31','2026-12-28',NULL,'Agoda','2026-12-02T00:00:00Z'),
      (1,'C',1,1200,'cancelled','2026-12-01','2026-12-02',NULL,NULL,'Walk-in','2026-12-01T00:00:00Z');
      UPDATE bookings SET cancelled_at='2026-12-01T18:00:00Z' WHERE guest_name='C';`);
    const result=revenueReport(db,'2026-12-01','2027-01-01','2026-12-30');
    assert.equal(result.revenue,7200);
    assert.equal(result.roomNights,5);
    assert.equal(result.adr,1440);
    assert.equal(result.revpar,7200/930);
    assert.equal(result.channels.find(c=>c.channel==='Direct').revenueShare,50);
    assert.equal(result.channels.find(c=>c.channel==='Direct').roomNightsShare,60);
    const monthly=monthlyReport(db,'2026-12','2026-12-30');
    assert.equal(monthly.occupied,4);
    assert.equal(monthly.adr,1440);
    assert.equal(monthly.revpar,result.revpar);
    const pickup=pickupReport(db,'2026-12-02','2026-12-03');
    assert.deepEqual(pickup,{newBookings:2,cancelled:1,net:1,avgLos:3,avgLeadTime:24});
    const empty=revenueReport(db,'2025-01-01','2025-02-01','2026-12-30');
    assert.equal(empty.adr,0);assert.equal(empty.revpar,0);
  } finally {db.close();}
});

test('dashboard separates current housekeeping, tonight occupancy and future reservations',()=>{
  const db=new DatabaseSync(':memory:');
  try {
    db.exec(readFileSync(new URL('../server/schema.sql',import.meta.url),'utf8'));
    for(let id=1;id<=30;id++)db.prepare("INSERT INTO rooms(id,number,room_type,nightly_rate) VALUES(?,?,'Standard',1200)").run(id,String(id));
    db.exec(`UPDATE rooms SET hk_status='dirty' WHERE id=3;
      UPDATE rooms SET hk_status='ooo' WHERE id=4;
      INSERT INTO bookings(room_id,guest_name,guest_count,nightly_rate,status,reserved_from,reserved_until,actual_check_in,channel)
      VALUES(1,'A',1,1200,'checked_in','2026-12-07','2026-12-09','2026-12-07','Walk-in'),
      (2,'B',1,1200,'confirmed','2026-12-07','2026-12-08',NULL,'Direct');`);
    const result=dashboardReport(db,'2026-12-07');
    assert.equal(result.occupied,1);assert.equal(result.arrivals,2);assert.equal(result.arrived,1);
    assert.equal(result.ready,26);assert.equal(result.walkIn,1);
    assert.equal(result.forecast.length,7);
    assert.equal(result.forecast[0].inHouse,2);
    assert.equal(result.forecast[1].inHouse,1);
    assert.equal(result.forecast[2].inHouse,0);
    assert.equal(result.financial.adr,1200);
    assert.equal(result.financial.revpar,40);
  } finally {db.close();}
});
