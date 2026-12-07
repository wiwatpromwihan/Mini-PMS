import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api, todayBangkok } from './api.ts';
import { ROOM_TYPES, STATUS_LABELS } from './types.ts';
import type { Booking, Room, RoomType } from './types.ts';

type Props = {
  rooms: Room[];
  bookings: Booking[];
  onUpdated: () => Promise<void>;
  onSelectBooking: (booking: Booking) => void;
  onCreateBooking: (roomId: number, date: string) => void;
};

type StatusFilter = 'all' | 'ready' | 'occupied' | 'cleaning';

const SHORT_DATE = new Intl.DateTimeFormat('th-TH-u-ca-gregory', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

const ROOM_DESCRIPTIONS: Record<RoomType, string> = {
  Standard: 'ห้องมาตรฐานพร้อมหัวเตียงไม้และโต๊ะริมหน้าต่าง',
  Deluxe: 'ห้องดีลักซ์ที่มีผนังหัวเตียงสีเขียว',
  Suite: 'ห้องสวีทพร้อมชุดโซฟาปลายเตียง',
};

function formatRange(from: string, until: string): string {
  return `${SHORT_DATE.format(new Date(from + 'T00:00:00Z'))} – ${SHORT_DATE.format(new Date(until + 'T00:00:00Z'))}`;
}

export function RoomDetails({ rooms, bookings, onUpdated, onSelectBooking, onCreateBooking }: Props) {
  const today = todayBangkok();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [query, setQuery] = useState('');
  const [selectedRoomId, setSelectedRoomId] = useState<number | null>(null);
  const [previewType, setPreviewType] = useState<RoomType | null>(null);

  const [editNumber, setEditNumber] = useState('');
  const [editRate, setEditRate] = useState('');
  const [editType, setEditType] = useState<RoomType>('Standard');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const roomMeta = useMemo(() => {
    const map = new Map<
      number,
      {
        statusKey: Exclude<StatusFilter, 'all'>;
        statusShort: string;
        statusLabel: string;
        currentStay: Booking | null;
        nextBooking: Booking | null;
        roomBookings: Booking[];
      }
    >();

    for (const room of rooms) {
      const activeList = bookings
        .filter((b) => b.room_id === room.id && b.status !== 'cancelled')
        .sort((a, b) => a.reserved_from.localeCompare(b.reserved_from));

      const currentStay = activeList.find((b) => b.status === 'checked_in') ?? null;
      const nextBooking =
        activeList
          .filter((b) => b.status === 'confirmed' && b.reserved_until > today)
          .sort((a, b) => a.reserved_from.localeCompare(b.reserved_from))[0] ?? null;

      let statusKey: Exclude<StatusFilter, 'all'> = 'ready';
      let statusShort = '✓ ว่าง';
      let statusLabel = '✓ ว่าง · พร้อมเข้าพัก';
      if (room.needs_cleaning === 1) {
        statusKey = 'cleaning';
        statusShort = '🧹 รอทำความสะอาด';
        statusLabel = '🧹 รอทำความสะอาด';
      } else if (currentStay) {
        statusKey = 'occupied';
        statusShort = '👤 มีแขก';
        statusLabel = '● มีแขกพักอยู่';
      }

      map.set(room.id, {
        statusKey,
        statusShort,
        statusLabel,
        currentStay,
        nextBooking,
        roomBookings: activeList.slice().reverse(),
      });
    }
    return map;
  }, [rooms, bookings, today]);

  const counts = useMemo(() => {
    let ready = 0;
    let occupied = 0;
    let cleaning = 0;
    for (const room of rooms) {
      const key = roomMeta.get(room.id)?.statusKey;
      if (key === 'ready') ready += 1;
      else if (key === 'occupied') occupied += 1;
      else if (key === 'cleaning') cleaning += 1;
    }
    return { all: rooms.length, ready, occupied, cleaning };
  }, [rooms, roomMeta]);

  const filteredRooms = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rooms.filter((room) => {
      const meta = roomMeta.get(room.id);
      if (statusFilter !== 'all' && meta?.statusKey !== statusFilter) return false;
      if (q) {
        const matchRoom = room.number.toLowerCase().includes(q);
        const matchGuest = meta?.currentStay?.guest_name.toLowerCase().includes(q) ?? false;
        const matchNext = meta?.nextBooking?.guest_name.toLowerCase().includes(q) ?? false;
        if (!matchRoom && !matchGuest && !matchNext) return false;
      }
      return true;
    });
  }, [rooms, roomMeta, statusFilter, query]);

  const selectedRoom = rooms.find((r) => r.id === selectedRoomId) ?? null;
  const selectedMeta = selectedRoom ? roomMeta.get(selectedRoom.id) ?? null : null;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previewDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (selectedRoom && !dialog.open) dialog.showModal();
    else if (!selectedRoom && dialog.open) dialog.close();
  }, [selectedRoom]);

  useEffect(() => {
    const dialog = previewDialogRef.current;
    if (!dialog) return;
    if (previewType && !dialog.open) dialog.showModal();
    else if (!previewType && dialog.open) dialog.close();
  }, [previewType]);

  function openRoom(room: Room) {
    setSelectedRoomId(room.id);
    setEditNumber(room.number);
    setEditType(room.room_type);
    setEditRate(String(room.nightly_rate));
    setError('');
    setNotice('');
  }

  async function handleSaveRoom(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedRoom) return;
    setError('');
    setNotice('');
    const rate = Number(editRate);
    if (!Number.isSafeInteger(rate) || rate <= 0) {
      setError('ราคาต่อคืนต้องเป็นจำนวนเต็มมากกว่า 0 บาท');
      return;
    }
    setSaving(true);
    try {
      await api(`rooms/${selectedRoom.id}`, 'PATCH', {
        number: editNumber.trim(),
        room_type: editType,
        nightly_rate: rate,
      });
      await onUpdated();
      setNotice('บันทึกข้อมูลห้องเรียบร้อยแล้ว');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกข้อมูลห้องไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  }

  const filterTabs: { id: StatusFilter; label: string; count: number }[] = [
    { id: 'all', label: 'ทั้งหมด', count: counts.all },
    { id: 'ready', label: '✓ ว่าง', count: counts.ready },
    { id: 'occupied', label: '👤 มีแขก', count: counts.occupied },
    { id: 'cleaning', label: '🧹 รอทำความสะอาด', count: counts.cleaning },
  ];

  return (
    <div className="availability-page">
      <div className="floor-top-bar">
        <p className="floor-subtitle">
          จัดการสถานะห้องพักทั้ง {rooms.length} ห้อง · คลิกที่การ์ดห้องเพื่อดูรายละเอียดหรือแก้ไข
        </p>
        <div className="floor-legend" aria-label="คำอธิบายสถานะห้อง">
          <span className="legend-item"><span className="floor-dot is-ready" /> ว่าง</span>
          <span className="legend-item"><span className="floor-dot is-occupied" /> มีแขก</span>
          <span className="legend-item"><span className="floor-dot is-cleaning" /> รอทำความสะอาด</span>
        </div>
      </div>

      <section className="card floor-filter-bar">
        <div className="floor-filter-pills" role="tablist" aria-label="กรองตามสถานะห้อง">
          {filterTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={statusFilter === tab.id}
              className={`floor-pill ${statusFilter === tab.id ? 'is-active' : ''}`}
              onClick={() => setStatusFilter(tab.id)}
            >
              {tab.label} ({tab.count})
            </button>
          ))}
        </div>

        <label className="floor-search">
          <span className="sr-only">ค้นหาเลขห้อง / ชื่อแขก</span>
          <input
            type="search"
            value={query}
            placeholder="🔍 ค้นหาเลขห้อง / ชื่อแขก..."
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </section>

      {filteredRooms.length === 0 ? (
        <div className="card empty-state">ไม่พบห้องที่ตรงกับเงื่อนไข</div>
      ) : (
        <div className="floor-groups">
          {ROOM_TYPES.map((type, idx) => {
            const group = filteredRooms.filter((r) => r.room_type === type);
            if (group.length === 0) return null;
            const firstNum = group[0]?.number;
            const lastNum = group[group.length - 1]?.number;
            const rangeText = group.length > 1 ? `(${firstNum}–${lastNum})` : `(${firstNum})`;

            return (
              <section className="card floor-group-card" key={type}>
                <header className="floor-group-header">
                  <div className="floor-group-title">
                    <button
                      type="button"
                      className="floor-thumb-btn"
                      title={`ดูรูปห้อง ${type}`}
                      onClick={() => setPreviewType(type)}
                    >
                      <img
                        src={`/rooms/${type}.webp`}
                        alt={`ตัวอย่างห้อง ${type}`}
                        width={80}
                        height={45}
                      />
                      <span className="floor-thumb-zoom" aria-hidden="true">🔍</span>
                    </button>
                    <div>
                      <h2>
                        ชั้น {idx + 1} · {type} {rangeText}
                      </h2>
                      <p className="floor-group-desc">{ROOM_DESCRIPTIONS[type]}</p>
                    </div>
                  </div>
                  <span className="floor-group-count">{group.length} ห้อง</span>
                </header>

                <div className="floor-room-grid">
                  {group.map((room) => {
                    const meta = roomMeta.get(room.id)!;
                    const subText = meta.currentStay
                      ? meta.currentStay.guest_name
                      : meta.statusKey === 'cleaning'
                        ? 'รอแม่บ้านทำความสะอาด'
                        : 'พร้อมให้บริการ';

                    return (
                      <button
                        key={room.id}
                        type="button"
                        className={`floor-room-card is-${meta.statusKey}`}
                        onClick={() => openRoom(room)}
                      >
                        <div className="floor-room-top">
                          <strong className="floor-room-num">{room.number}</strong>
                          <span className={`floor-status-badge is-${meta.statusKey}`}>
                            {meta.statusShort}
                          </span>
                        </div>
                        <span className="floor-room-type">{room.room_type}</span>
                        <div className="floor-room-bottom">
                          <span>{room.nightly_rate.toLocaleString('th-TH')} บ./คืน</span>
                          <small className="floor-room-sub">{subText}</small>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Modal ดูรูปห้องตัวอย่างขนาดใหญ่ */}
      <dialog
        ref={previewDialogRef}
        className="calendar room-preview-dialog"
        aria-label={previewType ? `รูปห้องตัวอย่าง ${previewType}` : 'รูปห้องตัวอย่าง'}
        onCancel={() => setPreviewType(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setPreviewType(null);
        }}
      >
        {previewType && (
          <div className="room-preview-content">
            <div className="drawer-header">
              <div>
                <h2>ห้องตัวอย่าง {previewType}</h2>
                <p className="room-detail-sub">{ROOM_DESCRIPTIONS[previewType]}</p>
              </div>
              <button type="button" className="btn-secondary" onClick={() => setPreviewType(null)}>
                ✕ ปิด
              </button>
            </div>
            <img
              className="room-preview-img"
              src={`/rooms/${previewType}.webp`}
              alt={`ห้องประเภท ${previewType}`}
              width={1000}
              height={562}
            />
          </div>
        )}
      </dialog>

      {/* Slide-over Drawer รายละเอียดห้อง */}
      <dialog
        ref={dialogRef}
        className="drawer-backdrop"
        aria-label={selectedRoom ? `รายละเอียดห้อง ${selectedRoom.number}` : 'รายละเอียดห้อง'}
        onCancel={() => setSelectedRoomId(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setSelectedRoomId(null);
        }}
      >
        {selectedRoom && selectedMeta && (
          <div className="drawer-panel room-detail-panel">
            <div className="drawer-header">
              <div>
                <h2>รายละเอียดห้อง {selectedRoom.number}</h2>
                <p className="room-detail-sub">
                  รหัสห้อง #{selectedRoom.id} · {selectedRoom.nightly_rate.toLocaleString('th-TH')} บาท/คืน · {selectedMeta.statusLabel}
                </p>
              </div>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setSelectedRoomId(null)}
              >
                ปิด
              </button>
            </div>

            <div className="room-detail-body">
              <img
                className="room-drawer-photo"
                src={`/rooms/${selectedRoom.room_type}.webp`}
                alt={`ห้อง ${selectedRoom.number} (${selectedRoom.room_type})`}
                width={1000}
                height={562}
              />

              <form className="room-edit-form" onSubmit={handleSaveRoom}>
                <h3>แก้ไขข้อมูลห้อง</h3>
                <div className="room-edit-fields">
                  <label className="field">
                    <span>เลขห้อง</span>
                    <input
                      type="text"
                      value={editNumber}
                      onChange={(e) => setEditNumber(e.target.value)}
                      required
                    />
                  </label>
                  <label className="field">
                    <span>ประเภทห้อง</span>
                    <select
                      value={editType}
                      onChange={(e) => setEditType(e.target.value as RoomType)}
                    >
                      {ROOM_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>ราคาต่อคืน (บาท)</span>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={editRate}
                      onChange={(e) => setEditRate(e.target.value)}
                      required
                    />
                  </label>
                </div>
                {error && <p className="drawer-error" role="alert">{error}</p>}
                {notice && <p className="status-banner" role="status">{notice}</p>}
                <div className="room-edit-actions">
                  <button type="submit" className="btn-primary" disabled={saving}>
                    {saving ? 'กำลังบันทึก...' : 'บันทึกข้อมูลห้อง'}
                  </button>
                  {selectedMeta.statusKey === 'ready' && (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        const id = selectedRoom.id;
                        setSelectedRoomId(null);
                        onCreateBooking(id, today);
                      }}
                    >
                      + จองห้องนี้วันนี้
                    </button>
                  )}
                </div>
              </form>

              <section className="room-history-section">
                <h3>ประวัติและรายการจองของห้องนี้ ({selectedMeta.roomBookings.length})</h3>
                {selectedMeta.roomBookings.length === 0 ? (
                  <p className="empty-state">ยังไม่มีประวัติการจองสำหรับห้องนี้</p>
                ) : (
                  <ul className="room-booking-list">
                    {selectedMeta.roomBookings.slice(0, 15).map((b) => (
                      <li key={b.id}>
                        <button
                          type="button"
                          className="room-booking-item"
                          onClick={() => {
                            setSelectedRoomId(null);
                            onSelectBooking(b);
                          }}
                        >
                          <div>
                            <strong>{b.guest_name}</strong>
                            <span>{formatRange(b.reserved_from, b.reserved_until)} · {b.channel}</span>
                          </div>
                          <span className={`room-booking-status status-${b.status}`}>
                            {STATUS_LABELS[b.status]}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
