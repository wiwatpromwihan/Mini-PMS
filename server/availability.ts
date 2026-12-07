import type { DatabaseSync } from 'node:sqlite';

const overlapCondition = `
  status <> 'cancelled'
  AND id IS NOT ?
  AND ? < COALESCE(actual_check_out, reserved_until)
  AND ? > reserved_from
`;

export function overlappingStays(db: DatabaseSync, roomId: number, from: string, until: string, excludeBookingId: number | null) {
  return db.prepare(`
    SELECT reserved_from AS check_in, COALESCE(actual_check_out, reserved_until) AS check_out
    FROM bookings WHERE room_id = ? AND ${overlapCondition}
    ORDER BY check_in, check_out
  `).all(roomId, excludeBookingId, from, until);
}

export function availableRooms(db: DatabaseSync, from: string, until: string, excludeBookingId: number | null = null) {
  return db.prepare(`
    SELECT rooms.* FROM rooms
    WHERE NOT EXISTS (
      SELECT 1 FROM bookings
      WHERE bookings.room_id = rooms.id
        AND ${overlapCondition}
    )
    ORDER BY CAST(rooms.number AS INTEGER), rooms.number
  `).all(excludeBookingId, from, until);
}
