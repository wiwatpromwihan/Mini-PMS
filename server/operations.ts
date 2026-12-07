import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';

function nights(start:string, end:string) {
  return Math.max(0, (Date.parse(end) - Date.parse(start)) / 86400000);
}

export function monthlyReport(db:DatabaseSync, month:string, today:string) {
  const first = month + '-01';
  const next = new Date(first);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const end = next.toISOString().slice(0,10);
  const capacity = 30 * nights(first, end);
  let occupied = 0;
  let revenue = 0;
  const stays = db.prepare(`SELECT reserved_from, actual_check_in, actual_check_out, nightly_rate
    FROM bookings WHERE status IN ('checked_in','checked_out') AND reserved_from < ?
    AND (actual_check_out IS NULL OR actual_check_out > ?)`).all(end,first);
  for (const stay of stays) {
    const departure = String(stay.actual_check_out ?? today);
    const stop = departure < end ? departure : end;
    const arrival = String(stay.actual_check_in);
    const reserved = String(stay.reserved_from);
    occupied += nights(arrival > first ? arrival : first, stop);
    revenue += nights(reserved > first ? reserved : first, stop) * Number(stay.nightly_rate);
  }
  return {month, occupied, capacity, occupancy:100 * occupied / capacity, revenue};
}

export function operationsRoutes(db:DatabaseSync) {
  const router = Router();
  router.get('/reports/monthly', (req,res) => {
    const month = req.query.month;
    if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
      return res.status(400).json({error:'กรุณาเลือกเดือนและปี'});
    const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok'}).format(new Date());
    res.json(monthlyReport(db,month,today));
  });
  router.get('/housekeeping', (_req,res) => {
    res.json(db.prepare('SELECT id, number FROM rooms WHERE needs_cleaning=1 ORDER BY number').all());
  });
  router.post('/housekeeping/:id/ready',(req,res) => {
    const result = db.prepare('UPDATE rooms SET needs_cleaning=0 WHERE id=? AND needs_cleaning=1').run(req.params.id);
    if (!result.changes) return res.status(409).json({error:'ห้องนี้ไม่มีงานทำความสะอาดค้างอยู่'});
    res.json({ready:true});
  });
  return router;
}
