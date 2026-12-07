import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';

export function roomRoutes(db: DatabaseSync) {
  const router = Router();
  const byId = db.prepare('SELECT * FROM rooms WHERE id = ?');

  router.get('/', (_req, res) => {
    res.json(db.prepare('SELECT * FROM rooms ORDER BY number').all());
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
        !Object.keys(body).length || Object.keys(body).some(key => !['number', 'room_type'].includes(key))) {
      return res.status(400).json({ error: 'กรุณาส่งเลขห้องหรือประเภทห้องเท่านั้น' });
    }
    const number = 'number' in body ? body.number : room.number;
    const type = 'room_type' in body ? body.room_type : room.room_type;
    if (typeof number !== 'string' || !number.trim() || !['Standard', 'Deluxe', 'Suite'].includes(type)) {
      return res.status(400).json({ error: 'กรุณาตรวจเลขห้องและประเภทห้อง' });
    }
    try {
      db.prepare('UPDATE rooms SET number = ?, room_type = ? WHERE id = ?')
        .run(number.trim(), type, req.params.id);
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
