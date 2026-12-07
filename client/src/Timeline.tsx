import React, { useEffect, useState } from 'react';
import { todayBangkok } from './api.ts';
import { ROOM_TYPES, STATUS_LABELS } from './types.ts';
import type { Booking, BookingStatus, Room, RoomType } from './types.ts';

type Props = {
  rooms: Room[];
  bookings: Booking[];
  onCreateBooking: (roomId: number, date: string) => void;
  onSelectBooking: (booking: Booking) => void;
};

const THAI_DAY = new Intl.DateTimeFormat('th-TH-u-ca-gregory', {
  weekday: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

const THAI_MONTH_SHORT = new Intl.DateTimeFormat('th-TH-u-ca-gregory', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

function addDays(isoDate: string, offset: number): string {
  const date = new Date(isoDate + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function diffDays(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(toIso + 'T00:00:00Z') - Date.parse(fromIso + 'T00:00:00Z')) / 86400000);
}

function useViewportMode(): 'mobile' | 'tablet' | 'desktop' {
  const getMode = () => {
    if (typeof window === 'undefined') return 'desktop';
    if (window.innerWidth < 640) return 'mobile';
    if (window.innerWidth < 1024) return 'tablet';
    return 'desktop';
  };
  const [mode, setMode] = useState<'mobile' | 'tablet' | 'desktop'>(getMode);

  useEffect(() => {
    const onResize = () => setMode(getMode());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return mode;
}

const BOOKING_BADGE_ICON: Record<Exclude<BookingStatus, 'cancelled'>, string> = {
  confirmed: '◷',
  checked_in: '●',
  checked_out: '↪',
};

function getRoomStatus(room: Room, bookings: Booking[]) {
  if (room.needs_cleaning === 1) {
    return { key: 'cleaning', icon: '🧹', label: 'รอทำความสะอาด' };
  }
  if (bookings.some((b) => b.room_id === room.id && b.status === 'checked_in')) {
    return { key: 'occupied', icon: '●', label: 'มีแขก' };
  }
  return { key: 'ready', icon: '✓', label: 'ว่าง' };
}

function isRoomFreeOnDate(roomId: number, dateIso: string, bookings: Booking[]): boolean {
  return !bookings.some(
    (b) =>
      (b.status === 'confirmed' || b.status === 'checked_in') &&
      b.room_id === roomId &&
      b.reserved_from <= dateIso &&
      dateIso < b.reserved_until,
  );
}

export function Timeline({ rooms, bookings, onCreateBooking, onSelectBooking }: Props) {
  const today = todayBangkok();
  const [startDate, setStartDate] = useState(today);
  const [collapsed, setCollapsed] = useState<Record<RoomType, boolean>>({
    Standard: false,
    Deluxe: false,
    Suite: false,
  });

  const mode = useViewportMode();
  const daysCount = mode === 'desktop' ? 14 : 7;
  const days = Array.from({ length: daysCount }, (_, i) => addDays(startDate, i));
  const visibleBookings = bookings.filter((b) => b.status !== 'cancelled');

  function toggleGroup(type: RoomType) {
    setCollapsed((prev) => ({ ...prev, [type]: !prev[type] }));
  }

  return (
    <div className="timeline-page">
      {/* แถบควบคุมวันที่และคำอธิบายสัญลักษณ์ */}
      <div className="card timeline-toolbar">
        <div className="date-controls">
          <button
            type="button"
            className="btn-secondary"
            aria-label="ช่วงก่อนหน้า"
            onClick={() => setStartDate((d) => addDays(d, mode === 'mobile' ? -1 : -daysCount))}
          >
            ‹
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setStartDate(today)}
          >
            วันนี้
          </button>
          <button
            type="button"
            className="btn-secondary"
            aria-label="ช่วงถัดไป"
            onClick={() => setStartDate((d) => addDays(d, mode === 'mobile' ? 1 : daysCount))}
          >
            ›
          </button>
          <label className="date-picker-label">
            <span className="sr-only">เลือกวันเริ่มต้น</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                if (e.target.value) setStartDate(e.target.value);
              }}
            />
          </label>
        </div>

        <div className="legend" aria-label="คำอธิบายสถานะ">
          <span className="legend-item">
            <span className="legend-swatch status-confirmed">◷</span> ยืนยันแล้ว
          </span>
          <span className="legend-item">
            <span className="legend-swatch status-checked_in">●</span> เช็คอินแล้ว
          </span>
          <span className="legend-item">
            <span className="legend-swatch status-checked_out">↪</span> เช็คเอาท์แล้ว
          </span>
          <span className="legend-divider" aria-hidden="true">|</span>
          <span className="legend-item">✓ ว่าง</span>
          <span className="legend-item">● มีแขก</span>
          <span className="legend-item">🧹 รอทำความสะอาด</span>
        </div>
      </div>

      {/* มุมมองมือถือ (< 640px): รายวันแบบการ์ด */}
      {mode === 'mobile' ? (
        <div className="daily-view">
          <p className="daily-date-heading">
            รายการห้องวันที่ {THAI_MONTH_SHORT.format(new Date(startDate + 'T00:00:00Z'))}
          </p>
          {ROOM_TYPES.map((type) => {
            const groupRooms = rooms.filter((r) => r.room_type === type);
            const freeToday = groupRooms.filter((r) => isRoomFreeOnDate(r.id, today, visibleBookings)).length;
            const isCollapsed = collapsed[type];

            return (
              <section className="card group-card" key={type}>
                <button
                  type="button"
                  className="group-header-btn"
                  aria-expanded={!isCollapsed}
                  onClick={() => toggleGroup(type)}
                >
                  <span>
                    {isCollapsed ? '▸' : '▾'} <strong>{type}</strong>
                  </span>
                  <span className="free-badge">ว่างวันนี้ {freeToday}/{groupRooms.length}</span>
                </button>

                {!isCollapsed && (
                  <div className="daily-room-list">
                    {groupRooms.map((room) => {
                      const roomStatus = getRoomStatus(room, visibleBookings);
                      const activeBookings = visibleBookings.filter(
                        (b) =>
                          b.room_id === room.id &&
                          b.reserved_from <= startDate &&
                          startDate <= (b.actual_check_out ?? b.reserved_until),
                      );
                      const canBook = isRoomFreeOnDate(room.id, startDate, visibleBookings);

                      return (
                        <article className="daily-room-card" key={room.id}>
                          <div className="daily-room-top">
                            <div className="room-title-row">
                              <strong>ห้อง {room.number}</strong>
                              <span
                                className={`room-status-pill room-status-${roomStatus.key}`}
                                title={roomStatus.label}
                              >
                                {roomStatus.icon} {roomStatus.label}
                              </span>
                            </div>
                            {canBook && (
                              <button
                                type="button"
                                className="btn-secondary btn-compact"
                                onClick={() => onCreateBooking(room.id, startDate)}
                              >
                                + จอง
                              </button>
                            )}
                          </div>

                          {activeBookings.map((b) => {
                            const statusKey = b.status as Exclude<BookingStatus, 'cancelled'>;
                            return (
                              <button
                                key={b.id}
                                type="button"
                                className={`daily-booking-btn status-${b.status}`}
                                onClick={() => onSelectBooking(b)}
                              >
                                <span>
                                  {BOOKING_BADGE_ICON[statusKey]} {b.guest_name}
                                </span>
                                <small>
                                  {STATUS_LABELS[b.status]} · {b.reserved_from} ถึง {b.reserved_until}
                                </small>
                              </button>
                            );
                          })}
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        /* มุมมองแท็บเล็ต (7 วัน) และเดสก์ท็อป (14 วัน): ตารางไทม์ไลน์ */
        <div className="card timeline-container">
          <div className="timeline-scroll">
            <div className="timeline-table" style={{ '--days': daysCount } as React.CSSProperties}>
              {/* แถวหัวตารางวันที่ */}
              <div className="timeline-header">
                <div className="room-col-header">ห้องพัก</div>
                <div className="days-grid-header">
                  {days.map((day) => {
                    const isToday = day === today;
                    const label = THAI_DAY.format(new Date(day + 'T00:00:00Z'));
                    return (
                      <div key={day} className={`day-header-cell ${isToday ? 'is-today' : ''}`}>
                        <span>{label}</span>
                        {day.slice(8, 10) === '01' || day === days[0] ? (
                          <small>{THAI_MONTH_SHORT.format(new Date(day + 'T00:00:00Z')).split(' ')[1]}</small>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* แถวแบ่งตามประเภทห้อง */}
              {ROOM_TYPES.map((type) => {
                const groupRooms = rooms.filter((r) => r.room_type === type);
                const freeToday = groupRooms.filter((r) => isRoomFreeOnDate(r.id, today, visibleBookings)).length;
                const isCollapsed = collapsed[type];

                return (
                  <div className="timeline-group" key={type}>
                    <button
                      type="button"
                      className="timeline-group-row"
                      aria-expanded={!isCollapsed}
                      onClick={() => toggleGroup(type)}
                    >
                      <span className="group-name">
                        {isCollapsed ? '▸' : '▾'} {type}
                      </span>
                      <span className="free-badge">ว่างวันนี้ {freeToday}/{groupRooms.length} ห้อง</span>
                    </button>

                    {!isCollapsed &&
                      groupRooms.map((room) => {
                        const roomStatus = getRoomStatus(room, visibleBookings);
                        const roomBookings = visibleBookings.filter((b) => b.room_id === room.id);

                        return (
                          <div className="timeline-row" key={room.id}>
                            <div className="room-col-cell">
                              <strong>{room.number}</strong>
                              <span
                                className={`room-status-dot room-status-${roomStatus.key}`}
                                title={roomStatus.label}
                                aria-label={`ห้อง ${room.number} ${roomStatus.label}`}
                              >
                                {roomStatus.icon}
                              </span>
                            </div>

                            <div className="days-track">
                              {/* พื้นหลังช่องวันสำหรับคลิกสร้างการจอง */}
                              <div className="days-bg-grid">
                                {days.map((day) => (
                                  <button
                                    key={day}
                                    type="button"
                                    className={`day-slot ${day === today ? 'is-today' : ''}`}
                                    aria-label={`จองห้อง ${room.number} เช็คอิน ${day}`}
                                    onClick={() => onCreateBooking(room.id, day)}
                                  />
                                ))}
                              </div>

                              {/* แถบการจอง [เช็คอิน, เช็คเอาท์) เริ่มกลางเซลล์วันเข้า - จบกลางเซลล์วันออก */}
                              <div className="bars-layer">
                                {roomBookings.map((b) => {
                                  const endIso =
                                    b.status === 'checked_out' && b.actual_check_out
                                      ? b.actual_check_out
                                      : b.reserved_until;
                                  const startPos = diffDays(startDate, b.reserved_from) + 0.5;
                                  const endPos = diffDays(startDate, endIso) + 0.5;
                                  const visibleStart = Math.max(0, startPos);
                                  const visibleEnd = Math.min(daysCount, endPos);

                                  if (visibleEnd <= visibleStart) return null;

                                  const leftPct = (visibleStart / daysCount) * 100;
                                  const widthPct = ((visibleEnd - visibleStart) / daysCount) * 100;
                                  const statusKey = b.status as Exclude<BookingStatus, 'cancelled'>;

                                  return (
                                    <button
                                      key={b.id}
                                      type="button"
                                      className={`booking-bar status-${b.status}`}
                                      style={{
                                        left: `calc(${leftPct}% + 2px)`,
                                        width: `calc(${widthPct}% - 4px)`,
                                      }}
                                      title={`${b.guest_name} (${STATUS_LABELS[b.status]}: ${b.reserved_from} ถึง ${endIso})`}
                                      onClick={() => onSelectBooking(b)}
                                    >
                                      <span className="bar-icon" aria-hidden="true">
                                        {BOOKING_BADGE_ICON[statusKey]}
                                      </span>
                                      <span className="bar-text">{b.guest_name}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
