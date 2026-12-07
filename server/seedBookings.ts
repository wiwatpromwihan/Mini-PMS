import { openDatabase } from './database.ts';
import { availableRooms } from './availability.ts';

const FIRST_NAMES = [
  'สมชาย', 'สมหญิง', 'วิชัย', 'นภา', 'ธนา', 'พิมพ์ใจ', 'กิตติ', 'อรุณ', 'สุดา', 'ปิยะ',
  'ณัฐพล', 'กัญญา', 'อนุชา', 'ศิริพร', 'ภาคิน', 'มนัสนันท์', 'ธีรภัทร', 'วราภรณ์', 'จิรายุ', 'ชุติมา',
  'John', 'Emma', 'Liam', 'Sophia', 'Kenji', 'Yuki', 'David', 'Sarah', 'Lucas', 'Chloe',
];
const LAST_NAMES = [
  'ใจดี', 'รักไทย', 'สุขสันต์', 'เจริญสุข', 'พัฒนา', 'วงศ์สุวรรณ', 'ศรีสวัสดิ์', 'ทองคำ', 'มั่นคง', 'สมบูรณ์',
  'Smith', 'Johnson', 'Tanaka', 'Sato', 'Brown', 'Miller', 'Wilson', 'Taylor', 'Anderson', 'Lee',
];
const CHANNELS = ['Walk-in', 'Direct', 'Agoda', 'Booking.com', 'Trip.com', 'Line OA', 'Corporate'] as const;

const TODAY = '2026-12-07';
const START_DATE = '2026-04-01';
const END_DATE = '2026-12-31';
const TARGET_COUNT = 400;

function addDays(iso: string, days: number): string {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function diffDays(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick<T>(arr: readonly T[]): T {
  return arr[randInt(0, arr.length - 1)];
}

const db = openDatabase('hotel.sqlite');
try {
  db.exec('BEGIN IMMEDIATE');
  const rooms = db.prepare('SELECT id, room_type, nightly_rate FROM rooms').all() as {
    id: number;
    room_type: string;
    nightly_rate: number;
  }[];
  if (rooms.length === 0) {
    throw new Error('ไม่พบข้อมูลห้องพัก กรุณารัน npm run seed ก่อน');
  }

  const totalSpan = diffDays(START_DATE, END_DATE); // Apr 1 -> Dec 31
  const insertGuest = db.prepare('INSERT INTO guests (full_name, phone) VALUES (?, ?)');
  const insertBooking = db.prepare(`
    INSERT INTO bookings (
      room_id, guest_id, channel, guest_name, contact, guest_count, notes,
      reserved_from, reserved_until, actual_check_in, actual_check_out,
      nightly_rate, status, created_at, cancelled_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let created = 0;
  let attempts = 0;
  while (created < TARGET_COUNT && attempts < TARGET_COUNT * 25) {
    attempts++;
    const offset = randInt(0, totalSpan - 1);
    const from = addDays(START_DATE, offset);
    const maxNights = Math.min(4, diffDays(from, END_DATE));
    if (maxNights < 1) continue;
    const nights = randInt(1, maxNights);
    const until = addDays(from, nights);

    const isCancelled = Math.random() < 0.08;
    const free = isCancelled ? rooms : availableRooms(db, from, until);
    if (free.length === 0) continue;

    const chosen = pick(free);
    const room = rooms.find((r) => r.id === chosen.id)!;
    const guestName = `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`;
    const phone = `08${randInt(1, 9)}-${randInt(100, 999)}-${randInt(1000, 9999)}`;
    const guestCount = room.room_type === 'Suite' ? randInt(1, 4) : randInt(1, 2);
    const channel = from > TODAY ? pick(CHANNELS.filter((c) => c !== 'Walk-in')) : pick(CHANNELS);
    const leadDays = channel === 'Walk-in' ? 0 : randInt(1, 30);
    const createdAt = `${addDays(from, -leadDays)} 10:00:00`;

    let status: 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled';
    let actualIn: string | null = null;
    let actualOut: string | null = null;
    let cancelledAt: string | null = null;

    if (isCancelled) {
      status = 'cancelled';
      cancelledAt = `${addDays(from, -Math.min(leadDays, randInt(0, 3)))} 14:00:00`;
    } else if (until <= TODAY) {
      status = 'checked_out';
      actualIn = from;
      actualOut = until;
    } else if (from <= TODAY && until > TODAY) {
      status = 'checked_in';
      actualIn = from;
    } else {
      status = 'confirmed';
    }

    const guestRes = insertGuest.run(guestName, phone);
    insertBooking.run(
      room.id,
      guestRes.lastInsertRowid,
      channel,
      guestName,
      phone,
      guestCount,
      'ข้อมูลจำลอง (เม.ย.–ธ.ค.)',
      from,
      until,
      actualIn,
      actualOut,
      room.nightly_rate,
      status,
      createdAt,
      cancelledAt,
    );
    created++;
  }

  db.exec('COMMIT');
  console.log(`สร้างข้อมูลจำลองการจองสำเร็จ ${created} รายการ (ช่วง ${START_DATE} ถึง ${END_DATE})`);
} catch (err) {
  db.exec('ROLLBACK');
  throw err;
} finally {
  db.close();
}
