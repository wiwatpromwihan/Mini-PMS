import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import { writeBookings } from '../client/src/bookingWorkbook.ts';

test('Excel export keeps the five booking fields and creation date on the check-in month sheet', async () => {
  const data = await writeBookings([{
    guest_name: 'สมชาย ใจดี', room_number: '205', reserved_from: '2026-12-24',
    reserved_until: '2026-12-27', guest_count: 2, created_at: '2026-12-01T18:00:00Z',
  }]);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(data);
  const sheet = workbook.getWorksheet('2026-12');
  assert.ok(sheet);
  assert.deepEqual(sheet.getRow(1).values.slice(1), [
    'ชื่อแขก', 'เลขห้อง', 'วันเช็คอิน', 'วันเช็คเอาท์', 'จำนวนผู้เข้าพัก', 'วันที่สร้างการจอง',
  ]);
  assert.deepEqual(sheet.getRow(2).values.slice(1), [
    'สมชาย ใจดี', '205', '2026-12-24', '2026-12-27', 2, '2026-12-02',
  ]);
});
