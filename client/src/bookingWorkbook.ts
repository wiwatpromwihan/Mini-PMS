import ExcelJS from 'exceljs';
import { STATUS_LABELS } from './types.ts';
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
    sheet.addRow(['ชื่อแขก', 'เบอร์โทร / อีเมล', 'เลขห้อง', 'วันเช็คอิน', 'วันเช็คเอาท์',
      'จำนวนผู้เข้าพัก', 'สถานะ', 'หมายเหตุ', 'วันที่สร้างการจอง']);
    sheet.getRow(1).font = { bold: true };
    sheet.columns.forEach((column, index) => { column.width = index === 0 ? 32 : 20; });
    return sheet;
  }
  for (const booking of [...bookings].sort((a, b) => a.reserved_from.localeCompare(b.reserved_from))) {
    const name = booking.reserved_from.slice(0, 7);
    const sheet = workbook.getWorksheet(name) ?? addSheet(name);
    const created = booking.created_at ? new Date(booking.created_at) : null;
    sheet.addRow([
      booking.guest_name, booking.contact ?? '', booking.room_number, booking.reserved_from,
      booking.reserved_until, booking.guest_count, STATUS_LABELS[booking.status], booking.notes ?? '',
      created && Number.isFinite(created.getTime()) ? bangkokDay.format(created) : '',
    ]);
  }
  if (!workbook.worksheets.length) addSheet('รายการจอง');
  return workbook.xlsx.writeBuffer();
}

export type MonthlyReportExportInput = {
  month: string;
  current: {
    month: string;
    occupied: number;
    capacity: number;
    occupancy: number;
    revenue: number;
    adr: number;
    revpar: number;
  };
  series: Array<{
    month: string;
    occupied: number;
    capacity: number;
    occupancy: number;
    revenue: number;
  }>;
  channels: Array<{
    channel: string;
    revenue: number;
    revenueShare: number;
    roomNights: number;
    roomNightsShare: number;
  }>;
  pickup: {
    newBookings: number;
    cancelled: number;
    net: number;
  } | null;
  previous: {
    newBookings: number;
    cancelled: number;
    net: number;
  } | null;
};

export async function writeMonthlyReport(data: MonthlyReportExportInput) {
  const workbook = new ExcelJS.Workbook();

  const summarySheet = workbook.addWorksheet('สรุปรายเดือน');
  summarySheet.addRow(['หัวข้อ', 'ค่า']);
  summarySheet.getRow(1).font = { bold: true };
  summarySheet.addRow(['เดือนที่รายงาน', data.month]);
  summarySheet.addRow(['รายได้รวม (บาท)', data.current.revenue]);
  summarySheet.addRow(['อัตราการเข้าพัก (%)', Number(data.current.occupancy.toFixed(2))]);
  summarySheet.addRow(['ห้อง-คืนที่เข้าพักจริง', data.current.occupied]);
  summarySheet.addRow(['ความจุทั้งหมด (ห้อง-คืน)', data.current.capacity]);
  summarySheet.addRow(['ADR เฉลี่ยต่อคืน (บาท)', Number(data.current.adr.toFixed(2))]);
  summarySheet.addRow(['RevPAR (บาท/ห้อง)', Number(data.current.revpar.toFixed(2))]);
  summarySheet.columns = [{ width: 28 }, { width: 20 }];

  const seriesSheet = workbook.addWorksheet('ย้อนหลัง 6 เดือน');
  seriesSheet.addRow(['เดือน', 'ห้อง-คืนที่เข้าพักจริง', 'ความจุ (ห้อง-คืน)', 'อัตราเข้าพัก (%)', 'รายได้ค่าห้อง (บาท)']);
  seriesSheet.getRow(1).font = { bold: true };
  for (const row of data.series) {
    seriesSheet.addRow([row.month, row.occupied, row.capacity, Number(row.occupancy.toFixed(2)), row.revenue]);
  }
  seriesSheet.columns = [{ width: 16 }, { width: 22 }, { width: 16 }, { width: 18 }, { width: 22 }];

  const channelSheet = workbook.addWorksheet('แยกตามช่องทาง');
  channelSheet.addRow(['ช่องทาง', 'รายได้ (บาท)', 'สัดส่วนรายได้ (%)', 'ห้อง-คืนที่คิดค่าห้อง', 'สัดส่วน (%)']);
  channelSheet.getRow(1).font = { bold: true };
  for (const ch of data.channels) {
    channelSheet.addRow([
      ch.channel,
      ch.revenue,
      Number(ch.revenueShare.toFixed(2)),
      ch.roomNights,
      Number(ch.roomNightsShare.toFixed(2)),
    ]);
  }
  channelSheet.columns = [{ width: 18 }, { width: 16 }, { width: 18 }, { width: 22 }, { width: 16 }];

  if (data.pickup && data.previous) {
    const pickupSheet = workbook.addWorksheet('Reservation Pickup');
    pickupSheet.addRow(['ตัวชี้วัด', 'เดือนที่เลือก', 'เดือนก่อนหน้า', 'ผลต่าง']);
    pickupSheet.getRow(1).font = { bold: true };
    const rows: [string, number, number][] = [
      ['New Booking', data.pickup.newBookings, data.previous.newBookings],
      ['Cancelled', data.pickup.cancelled, data.previous.cancelled],
      ['Net', data.pickup.net, data.previous.net],
    ];
    for (const [label, cur, prev] of rows) {
      pickupSheet.addRow([label, cur, prev, cur - prev]);
    }
    pickupSheet.columns = [{ width: 20 }, { width: 16 }, { width: 16 }, { width: 14 }];
  }

  return workbook.xlsx.writeBuffer();
}
