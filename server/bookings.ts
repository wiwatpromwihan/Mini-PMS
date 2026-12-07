import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { availableRooms, overlappingStays } from './availability.ts';

const conflictDateFormat = new Intl.DateTimeFormat('th-TH-u-ca-gregory', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});

function conflictDate(value: unknown) {
  return conflictDateFormat.format(new Date(String(value) + 'T00:00:00Z'));
}

class BookingError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function requireFields(body: unknown, allowed: string[]) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      !Object.keys(body).length || Object.keys(body).some(key => !allowed.includes(key))) {
    throw new BookingError(400, 'กรุณาตรวจช่องข้อมูลที่ส่งมา');
  }
}

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value);
}

function checkDates(from: unknown, until: unknown) {
  if (!validDate(from) || !validDate(until) || until <= from) {
    throw new BookingError(400, 'วันออกต้องหลังวันเข้า และทั้งสองวันต้องมีอยู่จริง');
  }
}

function transaction<T>(db: DatabaseSync, work: () => T) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

const editable = ['guest_name', 'contact', 'guest_count', 'notes', 'room_id', 'reserved_from', 'reserved_until', 'channel'];
const details = `SELECT bookings.*, rooms.number AS room_number,
  CASE WHEN status = 'cancelled' THEN 0 ELSE bookings.nightly_rate * CAST(
    julianday(COALESCE(actual_check_out, reserved_until)) - julianday(reserved_from) AS INTEGER)
  END AS total FROM bookings JOIN rooms ON rooms.id = bookings.room_id`;

export function bookingRoutes(db: DatabaseSync, today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Bangkok' }).format(new Date())) {
  const router = Router();
  db.exec('PRAGMA busy_timeout = 5000');
  function find(id: string | number | bigint) {
    const booking = db.prepare(details + ' WHERE bookings.id = ?').get(id);
    if (!booking) throw new BookingError(404, 'ไม่พบการจอง');
    return booking;
  }

  router.get('/availability', (req, res) => {
    const { from, until } = req.query;
    checkDates(from, until);
    res.json(availableRooms(db, String(from), String(until)));
  });
  router.get('/', (_req, res) => res.json(db.prepare(details + ' ORDER BY bookings.id DESC').all()));
  router.get('/:id', (req, res) => res.json(find(req.params.id)));

  function save(body: Record<string, unknown>, id?: string) {
    const old = id ? find(id) : undefined;
    if (old && !['confirmed', 'checked_in'].includes(String(old.status))) {
      throw new BookingError(409, 'การจองสิ้นสุดแล้ว');
    }
    requireFields(body, old?.status === 'checked_in' ? ['reserved_until'] : old ? editable : [...editable, 'guest_id']);
    const data = { ...old, ...body };
    const { guest_name, guest_count, room_id, reserved_from, reserved_until, contact, notes } = data;
    checkDates(reserved_from, reserved_until);
    if (old?.status === 'checked_in' && String(reserved_until) <= String(old.reserved_until))
      throw new BookingError(400, 'การขอพักต่อต้องเพิ่มวันออก');
    if (typeof guest_name !== 'string' || !guest_name.trim() ||
        typeof guest_count !== 'number' || !Number.isSafeInteger(guest_count) || guest_count < 1 ||
        typeof room_id !== 'number' || !Number.isSafeInteger(room_id) ||
        (contact != null && typeof contact !== 'string') || (notes != null && typeof notes !== 'string')) {
      throw new BookingError(400, 'กรุณาตรวจชื่อแขก จำนวนผู้เข้าพัก ห้อง และข้อมูลติดต่อ');
    }
    const channel = data.channel === undefined ? 'Walk-in' : data.channel;
    if (typeof channel !== 'string' || !['Walk-in','Direct','Agoda','Booking.com','Trip.com','Line OA','Corporate'].includes(channel)) {
      throw new BookingError(400, 'ช่องทางการจองไม่ถูกต้อง');
    }
    const room = db.prepare('SELECT number, nightly_rate FROM rooms WHERE id = ?').get(room_id);
    if (!room) throw new BookingError(400, 'ไม่มีห้องนี้');
    const conflicts = overlappingStays(db, room_id, String(reserved_from), String(reserved_until), old ? Number(old.id) : null);
    if (conflicts.length) {
      const ranges = conflicts.map(({ check_in, check_out }) =>
        `เช็คอิน ${conflictDate(check_in)} – เช็คเอาท์ ${conflictDate(check_out)}`);
      throw new BookingError(409, `ห้อง ${room.number} มีการจองเดิมที่ทับช่วงที่เลือก: ${ranges.join(' / ')}`);
    }
    const rate = old?.room_id === room_id ? old.nightly_rate : room.nightly_rate;
    const values = [guest_name.trim(), guest_count, room_id, String(reserved_from), String(reserved_until),
      contact ?? null, notes ?? null, rate, channel];
    if (id) {
      db.prepare(`UPDATE bookings SET guest_name=?, guest_count=?, room_id=?, reserved_from=?,
        reserved_until=?, contact=?, notes=?, nightly_rate=?, channel=? WHERE id=?`).run(...values, id);
      return find(id);
    }
    let guestId = body.guest_id;
    if (guestId == null) {
      const parts = (contact ?? '').split(' / ').map(value => value.trim()).filter(Boolean);
      guestId = db.prepare('INSERT INTO guests(full_name,phone,email) VALUES(?,?,?)').run(
        guest_name.trim(), parts.find(value => !value.includes('@')) ?? null,
        parts.find(value => value.includes('@')) ?? null
      ).lastInsertRowid;
    } else if (typeof guestId !== 'number' || !Number.isSafeInteger(guestId) ||
               !db.prepare('SELECT id FROM guests WHERE id=?').get(guestId)) {
      throw new BookingError(400, 'ไม่พบแขกที่ระบุ');
    }
    const result = db.prepare(`INSERT INTO bookings (guest_name,guest_count,room_id,reserved_from,
      reserved_until,contact,notes,nightly_rate,channel,guest_id,status) VALUES (?,?,?,?,?,?,?,?,?,?,'confirmed')`).run(...values, Number(guestId));
    return find(result.lastInsertRowid);
  }

  router.post('/import', (req, res) => {
    const rows: unknown = req.body?.rows;
    if (!Array.isArray(rows) || rows.length === 0 || rows.length > 1000) {
      return res.status(400).json({ error: 'กรุณาส่งรายการจอง 1–1,000 แถว' });
    }
    const findRoom = db.prepare('SELECT id FROM rooms WHERE number = ?');
    const result = transaction(db, () => rows.map((row: unknown) => {
      try {
        requireFields(row, ['guest_name', 'room_number', 'reserved_from', 'reserved_until', 'guest_count']);
        const { room_number, ...booking } = row as Record<string, unknown>;
        if (typeof room_number !== 'string' || !room_number.trim()) {
          throw new BookingError(400, 'กรุณากรอกเลขห้อง');
        }
        const room = findRoom.get(room_number.trim());
        if (!room) throw new BookingError(400, `ไม่พบห้อง ${room_number}`);
        save({ ...booking, room_id: room.id });
        return { saved: true };
      } catch (error) {
        if (!(error instanceof BookingError)) throw error;
        return { saved: false, error: error.message };
      }
    }));
    res.json(result);
  });

  router.post('/', (req, res) => res.status(201).json(transaction(db, () => save(req.body))));
  router.patch('/:id', (req, res) => res.json(transaction(db, () => save(req.body, req.params.id))));

  router.patch('/:id/status', (req, res) => {
    const id = req.params.id;
    const result = transaction(db, () => {
      const booking = find(id);
      requireFields(req.body, ['status']);
      const status = req.body.status;
      const day = today();
      if (booking.status === 'confirmed' && status === 'cancelled') {
        db.prepare("UPDATE bookings SET status='cancelled', cancelled_at=? WHERE id=?")
          .run(new Date().toISOString(), id);
      } else if (booking.status === 'confirmed' && status === 'checked_in') {
        if (day < String(booking.reserved_from) || day >= String(booking.reserved_until))
          throw new BookingError(409, 'วันนี้อยู่นอกช่วงเข้าพัก');
        const occupied = db.prepare("SELECT id FROM bookings WHERE room_id=? AND status='checked_in'").get(booking.room_id);
        const room = db.prepare('SELECT needs_cleaning FROM rooms WHERE id=?').get(booking.room_id);
        if (occupied || room?.needs_cleaning) throw new BookingError(409, 'ห้องยังไม่พร้อมเข้าพัก');
        db.prepare("UPDATE bookings SET status='checked_in', actual_check_in=? WHERE id=?").run(day, id);
      } else if (booking.status === 'checked_in' && status === 'checked_out') {
        if (day <= String(booking.actual_check_in)) throw new BookingError(409, 'วันออกต้องหลังวันเข้าจริง');
        db.prepare("UPDATE bookings SET status='checked_out', actual_check_out=? WHERE id=?").run(day, id);
        db.prepare('UPDATE rooms SET needs_cleaning=1 WHERE id=?').run(booking.room_id);
      } else {
        throw new BookingError(409, 'เปลี่ยนสถานะตามลำดับนี้ไม่ได้');
      }
      return find(id);
    });
    res.json(result);
  });
  router.use(((error, _req, res, next) => {
    if (error instanceof BookingError) return res.status(error.status).json({ error: error.message });
    next(error);
  }) satisfies import('express').ErrorRequestHandler);
  return router;
}
