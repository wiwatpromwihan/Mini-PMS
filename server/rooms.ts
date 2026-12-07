import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';

export function roomRoutes(db: DatabaseSync) {
  const router = Router();
  const selectRooms = 'SELECT id, number, room_type, nightly_rate, needs_cleaning FROM rooms';
  const byId = db.prepare(selectRooms + ' WHERE id = ?');

  router.get('/', (_req, res) => {
    res.json(db.prepare(selectRooms + ' ORDER BY CAST(number AS INTEGER), number').all());
  });

  router.get('/:id', (req, res) => {
    const room = byId.get(req.params.id);
    if (!room) return res.status(404).json({ error: 'ไม่พบห้อง' });
    res.json(room);
  });

  router.patch('/:id', (req, res) => {
    const room = byId.get(req.params.id);
    if (!room) return res.status(404).json({ error: 'ไม่พบห้อง' });
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        !Object.keys(body).length || Object.keys(body).some(key => !['number', 'room_type', 'nightly_rate'].includes(key))) {
      return res.status(400).json({ error: 'กรุณาส่งเลขห้อง ประเภทห้อง หรือราคาต่อคืน' });
    }
    const number = 'number' in body ? body.number : room.number;
    const type = 'room_type' in body ? body.room_type : room.room_type;
    if (typeof number !== 'string' || !number.trim() || !['Standard', 'Deluxe', 'Suite'].includes(type)) {
      return res.status(400).json({ error: 'กรุณาตรวจเลขห้องและประเภทห้อง' });
    }
    const rate = 'nightly_rate' in body ? body.nightly_rate : room.nightly_rate;
    if (typeof rate !== 'number' || !Number.isSafeInteger(rate) || rate <= 0) {
      return res.status(400).json({ error: 'ราคาต่อคืนต้องเป็นจำนวนเต็มมากกว่า 0 บาท' });
    }
    try {
      db.prepare('UPDATE rooms SET number = ?, room_type = ?, nightly_rate = ? WHERE id = ?')
        .run(number.trim(), type, rate, req.params.id);
    } catch (error) {
      if (error instanceof Error && 'errcode' in error && error.errcode === 2067) {
        return res.status(409).json({ error: 'เลขห้องนี้มีผู้ใช้แล้ว' });
      }
      throw error;
    }
    res.json(byId.get(req.params.id));
  });
  return router;
}
