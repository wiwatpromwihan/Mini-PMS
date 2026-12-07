import { randomBytes, scryptSync } from 'node:crypto';
import { openDatabase } from './database.ts';

const groups = [
  { first: 101, last: 118, type: 'Standard', rate: 1200 },
  { first: 201, last: 210, type: 'Deluxe', rate: 1800 },
  { first: 301, last: 302, type: 'Suite', rate: 3500 },
];

const demo = process.argv.includes('--demo');
const db = openDatabase(demo ? 'demo.sqlite' : 'hotel.sqlite');
try {
  db.exec('BEGIN IMMEDIATE');

  const insert = db.prepare(`
    INSERT INTO rooms (id, number, room_type, nightly_rate)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(id) DO NOTHING
  `);
  for (const group of groups) {
    for (let number = group.first; number <= group.last; number++) {
      // รหัสภายในคงเดิมแม้พนักงานเปลี่ยนเลขห้องที่แสดง
      insert.run(number, String(number), group.type, group.rate);
    }
  }
  const insertRole = db.prepare('INSERT INTO roles(name) VALUES(?) ON CONFLICT(name) DO NOTHING');
  for (const role of ['admin','manager','front_desk','housekeeping','accounting']) insertRole.run(role);

  if (demo && !db.prepare("SELECT id FROM tax_invoices WHERE invoice_no='DEMO-001'").get()) {
    const salt = randomBytes(16).toString('hex');
    const hash = scryptSync(randomBytes(32), salt, 64).toString('hex');
    db.prepare(`INSERT INTO users(username,password_hash,full_name,role_id,is_active)
      SELECT 'demo-clerk', ?, 'พนักงานตัวอย่าง', id, 0 FROM roles WHERE name='front_desk'`)
      .run('scrypt:' + salt + ':' + hash);
    db.exec(`
      INSERT INTO guests(full_name) VALUES ('แขกตัวอย่าง');
      INSERT INTO bookings(guest_id,guest_name,guest_count,room_id,nightly_rate,reserved_from,reserved_until,
        actual_check_in,actual_check_out,status,channel)
      VALUES(last_insert_rowid(),'แขกตัวอย่าง',1,101,1200,'2025-01-01','2025-01-02',
        '2025-01-01','2025-01-02','checked_out','Direct');
      INSERT INTO folios(booking_id,status,closed_at) VALUES(last_insert_rowid(),'closed',CURRENT_TIMESTAMP);
      INSERT INTO tax_invoices(invoice_no,folio_id,customer_name,subtotal,vat_amount,grand_total,issued_by)
        SELECT 'DEMO-001',last_insert_rowid(),'แขกตัวอย่าง',112150,7850,120000,id FROM users WHERE username='demo-clerk';
      INSERT INTO folio_transactions(folio_id,business_date,category,description,amount,posted_by)
        SELECT folio_id,'2025-01-02','room','ค่าห้องตัวอย่าง',120000,issued_by FROM tax_invoices WHERE invoice_no='DEMO-001';
      INSERT INTO folio_transactions(folio_id,business_date,category,amount,posted_by)
        SELECT folio_id,'2025-01-02','payment',-120000,issued_by FROM tax_invoices WHERE invoice_no='DEMO-001';
      INSERT INTO audit_logs(user_id,action,entity_type,entity_id,detail_json)
        SELECT issued_by,'issue','tax_invoice',id,'{"demo":true}' FROM tax_invoices WHERE invoice_no='DEMO-001';
    `);
  }
  db.exec('COMMIT');
  console.log('เตรียมข้อมูลห้องพักเรียบร้อย');
} finally {
  db.close();
}
