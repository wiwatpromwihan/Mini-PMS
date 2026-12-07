import type { DatabaseSync } from 'node:sqlite';

export function availableRooms(db: DatabaseSync, from: string, until: string, excludeBookingId: number | null = null) {
  return db.prepare(`
    SELECT rooms.* FROM rooms
    WHERE NOT EXISTS (
      SELECT 1 FROM bookings
      WHERE bookings.room_id = rooms.id
        AND status <> 'cancelled'
        AND id IS NOT ?
        AND ? < COALESCE(actual_check_out, reserved_until)
        AND ? > reserved_from
    )
    ORDER BY rooms.number
  `).all(excludeBookingId, from, until);
}
