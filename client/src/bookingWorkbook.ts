import ExcelJS from 'exceljs';
import type { Booking } from './types.ts';

const fields = [
  ['guest_name', 'ชื่อแขก'],
  ['room_number', 'เลขห้อง'],
  ['reserved_from', 'วันเช็คอิน'],
  ['reserved_until', 'วันเช็คเอาท์'],
  ['guest_count', 'จำนวนผู้เข้าพัก'],
] as const;

export type ImportRow = Record<typeof fields[number][0], string>;
export type SheetRow = { sheet: string; line: number; values: ImportRow };

function dateCell(value: ExcelJS.CellValue): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const text = typeof value === 'string' ? value.trim() : '';
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (!match) return text;
  const [, day, month, year] = match;
  const gregorian = Number(year) >= 2400 ? Number(year) - 543 : Number(year);
  return `${gregorian}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

export async function readBookings(buffer: ArrayBuffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const rows: SheetRow[] = [];
  for (const sheet of workbook.worksheets) {
    if (!sheet.actualRowCount) continue;
    const columns = new Map<string, number>();
    sheet.getRow(1).eachCell((cell, column) => columns.set(cell.text.trim(), column));
    const missing = fields.filter(([, label]) => !columns.has(label));
    if (missing.length) {
      throw new Error(`ชีต ${sheet.name} ขาดหัวคอลัมน์: ${missing.map(([, label]) => label).join(', ')}`);
    }
    sheet.eachRow((row, line) => {
      if (line === 1) return;
      const values = Object.fromEntries(fields.map(([key, label]) => {
        const cell = row.getCell(columns.get(label)!);
        const value = key === 'reserved_from' || key === 'reserved_until' ? dateCell(cell.value) : cell.text.trim();
        return [key, value];
      })) as ImportRow;
      if (Object.values(values).some(Boolean)) rows.push({ sheet: sheet.name, line, values });
    });
  }
  if (!rows.length || rows.length > 1000) throw new Error('ไฟล์ต้องมีรายการจอง 1–1,000 แถว');
  return rows;
}

const bangkokDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Bangkok' });

export async function writeBookings(bookings: Booking[]) {
  const workbook = new ExcelJS.Workbook();
  function addSheet(name: string) {
    const sheet = workbook.addWorksheet(name);
    sheet.addRow([...fields.map(([, label]) => label), 'วันที่สร้างการจอง']);
    sheet.getRow(1).font = { bold: true };
    sheet.columns.forEach((column, index) => { column.width = index === 0 ? 32 : 20; });
    return sheet;
  }
  for (const booking of [...bookings].sort((a, b) => a.reserved_from.localeCompare(b.reserved_from))) {
    const name = booking.reserved_from.slice(0, 7);
    const sheet = workbook.getWorksheet(name) ?? addSheet(name);
    const created = booking.created_at ? new Date(booking.created_at) : null;
    sheet.addRow([
      booking.guest_name, booking.room_number, booking.reserved_from, booking.reserved_until,
      booking.guest_count, created && Number.isFinite(created.getTime()) ? bangkokDay.format(created) : '',
    ]);
  }
  if (!workbook.worksheets.length) addSheet('รายการจอง');
  return workbook.xlsx.writeBuffer();
}
