import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import { writeBookings, writeMonthlyReport } from '../client/src/bookingWorkbook.ts';

test('Excel export includes booking contact, status, notes, and creation date', async () => {
  const data = await writeBookings([{
    guest_name: 'สมชาย ใจดี', room_number: '205', reserved_from: '2026-12-24',
    reserved_until: '2026-12-27', guest_count: 2, created_at: '2026-12-01T18:00:00Z',
    contact: '081-234-5678 / somchai@example.com', status: 'confirmed', notes: 'ขอเตียงเสริม',
  }]);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(data);
  const sheet = workbook.getWorksheet('2026-12');
  assert.ok(sheet);
  assert.deepEqual(sheet.getRow(1).values.slice(1), [
    'ชื่อแขก', 'เบอร์โทร / อีเมล', 'เลขห้อง', 'วันเช็คอิน', 'วันเช็คเอาท์',
    'จำนวนผู้เข้าพัก', 'สถานะ', 'หมายเหตุ', 'วันที่สร้างการจอง',
  ]);
  assert.deepEqual(sheet.getRow(2).values.slice(1), [
    'สมชาย ใจดี', '081-234-5678 / somchai@example.com', '205', '2026-12-24',
    '2026-12-27', 2, 'ยืนยันแล้ว', 'ขอเตียงเสริม', '2026-12-02',
  ]);
});

test('monthly report export keeps room nights and money in separate sheets', async () => {
  const data = await writeMonthlyReport({
    month: '2026-12',
    current: { month: '2026-12', occupied: 2, capacity: 930, occupancy: 2 / 930 * 100,
      revenue: 5400, adr: 1800, revpar: 5400 / 930 },
    series: [{ month: '2026-12', occupied: 2, capacity: 930, occupancy: 2 / 930 * 100,
      revenue: 5400 }],
    channels: [{ channel: 'Direct', revenue: 5400, revenueShare: 100,
      roomNights: 3, roomNightsShare: 100 }],
    pickup: { newBookings: 1, cancelled: 0, net: 1 },
    previous: { newBookings: 0, cancelled: 0, net: 0 },
  });
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(data);
  assert.equal(workbook.getWorksheet('สรุปรายเดือน').getCell('B3').value, 5400);
  assert.equal(workbook.getWorksheet('ย้อนหลัง 6 เดือน').getCell('B2').value, 2);
  assert.equal(workbook.getWorksheet('แยกตามช่องทาง').getCell('D2').value, 3);
  assert.equal(workbook.getWorksheet('Reservation Pickup').getCell('D2').value, 1);
});
