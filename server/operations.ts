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
  const financial = revenueReport(db, first, end, today);
  return {month, occupied, capacity, occupancy:100 * occupied / capacity, revenue,
    adr:financial.adr, revpar:financial.revpar, roomNights:financial.roomNights};
}

export function operationsRoutes(db:DatabaseSync) {
  const router = Router();
  const today = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok'}).format(new Date());
  router.get('/dashboard', (_req,res) => res.json(dashboardReport(db,today())));
  router.get('/reports/analytics', (req,res) => {
    const {from,until} = req.query;
    if (!validDay(from) || !validDay(until) || until <= from || nights(from,until)>366)
      return res.status(400).json({error:'เลือกช่วงวันจริง โดยวันสิ้นสุดต้องหลังวันเริ่ม และไม่เกิน 366 วัน'});
    const previousFrom = addDays(from,-nights(from,until));
    res.json({from,until, ...revenueReport(db,from,until,today()),
      pickup:pickupReport(db,from,until), previous:pickupReport(db,previousFrom,from),
      previousFrom, unknownCreatedAt:Number(db.prepare('SELECT count(*) AS n FROM bookings WHERE created_at IS NULL').get()!.n)});
  });
  router.get('/reports/monthly', (req,res) => {
    const month = req.query.month;
    if (typeof month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
      return res.status(400).json({error:'กรุณาเลือกเดือนและปี'});
    const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok'}).format(new Date());
    res.json(monthlyReport(db,month,today));
  });
  router.get('/housekeeping', (_req,res) => {
    res.json(db.prepare('SELECT id, number FROM rooms WHERE needs_cleaning=1 ORDER BY CAST(number AS INTEGER), number').all());
  });
  router.post('/housekeeping/:id/ready',(req,res) => {
    const result = db.prepare('UPDATE rooms SET needs_cleaning=0 WHERE id=? AND needs_cleaning=1').run(req.params.id);
    if (!result.changes && !db.prepare('SELECT id FROM rooms WHERE id=?').get(req.params.id))
      return res.status(404).json({error:'ไม่พบห้อง'});
    if (!result.changes) return res.status(409).json({error:'ห้องนี้ไม่มีงานทำความสะอาดค้างอยู่'});
    res.json({ready:true});
  });
  return router;
}

function addDays(day:string, count:number) {
  return new Date(Date.parse(day+'T00:00:00Z')+count*86400000).toISOString().slice(0,10);
}

function validDay(value:unknown): value is string {
  return typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
}

export function revenueReport(db:DatabaseSync, from:string, until:string, cutoff:string) {
  const channels = ['Walk-in','Direct','Agoda','Booking.com','Trip.com','Line OA','Corporate']
    .map(channel => ({channel,revenue:0,roomNights:0,revenueShare:0,roomNightsShare:0}));
  const stays = db.prepare("SELECT * FROM bookings WHERE status IN ('checked_in','checked_out')").all();
  for (const stay of stays) {
    const stop = String(stay.actual_check_out ?? cutoff);
    const count = nights(String(stay.reserved_from)>from ? String(stay.reserved_from):from, stop<until?stop:until);
    const channel = channels.find(item=>item.channel===stay.channel)!;
    channel.roomNights += count;
    channel.revenue += count*Number(stay.nightly_rate);
  }
  const roomNights = channels.reduce((sum,item)=>sum+item.roomNights,0);
  const revenue = channels.reduce((sum,item)=>sum+item.revenue,0);
  for (const item of channels) {
    item.revenueShare = revenue ? item.revenue/revenue*100:0;
    item.roomNightsShare = roomNights ? item.roomNights/roomNights*100:0;
  }
  const capacity = 30*nights(from,until);
  return {revenue,roomNights,adr:roomNights?revenue/roomNights:0,revpar:capacity?revenue/capacity:0,channels};
}

export function pickupReport(db:DatabaseSync, from:string, until:string) {
  // ISO timestamps are converted to Bangkok calendar dates before filtering.
  const rows = db.prepare(`SELECT *, date(created_at,'+7 hours') AS created_day,
    date(cancelled_at,'+7 hours') AS cancelled_day FROM bookings`).all();
  const created = rows.filter(row=>row.created_day && String(row.created_day)>=from && String(row.created_day)<until);
  const cancelled = rows.filter(row=>row.cancelled_day && String(row.cancelled_day)>=from && String(row.cancelled_day)<until).length;
  const avgLos = created.length ? created.reduce((sum,row)=>sum+nights(String(row.reserved_from),String(row.reserved_until)),0)/created.length:0;
  const avgLeadTime = created.length ? created.reduce((sum,row)=>sum+(Date.parse(String(row.reserved_from))-Date.parse(String(row.created_day)))/86400000,0)/created.length:0;
  return {newBookings:created.length,cancelled,net:created.length-cancelled,avgLos,avgLeadTime};
}

export function dashboardReport(db:DatabaseSync, today:string) {
  const rooms = db.prepare('SELECT * FROM rooms').all();
  const bookings = db.prepare("SELECT * FROM bookings WHERE status!='cancelled'").all();
  const inHouse = bookings.filter(b=>b.status==='checked_in' && String(b.actual_check_in)<=today && String(b.reserved_until)>today);
  const occupiedNow = new Set(bookings.filter(b=>b.status==='checked_in').map(b=>b.room_id));
  const arrivals = bookings.filter(b=>b.reserved_from===today);
  const departures = bookings.filter(b=>b.reserved_until===today);
  const summary = [0,1].map(needsCleaning=>({
    status:needsCleaning ? 'dirty' : 'clean',
    vacant:rooms.filter(r=>['clean','dirty'].includes(String(r.hk_status)) && r.needs_cleaning===needsCleaning && !occupiedNow.has(r.id)).length,
    occupied:rooms.filter(r=>['clean','dirty'].includes(String(r.hk_status)) && r.needs_cleaning===needsCleaning && occupiedNow.has(r.id)).length
  }));
  const legacyRooms = rooms.filter(r=>!['clean','dirty'].includes(String(r.hk_status)));
  if (legacyRooms.length) summary.push({status:'legacy',
    vacant:legacyRooms.filter(r=>!occupiedNow.has(r.id)).length,
    occupied:legacyRooms.filter(r=>occupiedNow.has(r.id)).length});
  const forecast = Array.from({length:7},(_,i)=>{
    const day=addDays(today,i);
    const active=bookings.filter(b=>['confirmed','checked_in'].includes(String(b.status)));
    const count=new Set(active.filter(b=>String(b.reserved_from)<=day && String(b.reserved_until)>day).map(b=>b.room_id)).size;
    return {day,arrival:active.filter(b=>b.reserved_from===day).length,
      departure:active.filter(b=>b.reserved_until===day).length,inHouse:count,occupancy:count/30*100};
  });
  const soldTonight=new Set(bookings.filter(b=>String(b.reserved_from)<=today &&
    String(b.actual_check_out ?? b.reserved_until)>today).map(b=>b.room_id));
  const occupied=new Set(inHouse.map(b=>b.room_id)).size;
  return {today,occupied,occupancy:occupied/30*100,inHouse:occupied,
    arrivals:arrivals.length,arrived:arrivals.filter(b=>b.actual_check_in!=null).length,
    departures:departures.length,departed:departures.filter(b=>b.actual_check_out!=null).length,
    walkIn:bookings.filter(b=>b.channel==='Walk-in' && b.actual_check_in===today).length,
    ready:rooms.filter(r=>r.needs_cleaning===0 && ['clean','inspected'].includes(String(r.hk_status)) && !occupiedNow.has(r.id) && !soldTonight.has(r.id)).length,
    summary,forecast,financial:revenueReport(db,today,addDays(today,1),addDays(today,1))};
}
