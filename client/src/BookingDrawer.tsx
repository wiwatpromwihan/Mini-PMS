import React, { useEffect, useRef, useState } from 'react';
import { api } from './api.ts';
import { CHANNELS, STATUS_LABELS } from './types.ts';
import type { Booking, BookingChannel, BookingStatus, Room } from './types.ts';

type DrawerTarget =
  | { mode: 'create'; roomId: number; from: string; until?: string }
  | { mode: 'edit'; booking: Booking };

type Props = {
  target: DrawerTarget | null;
  rooms: Room[];
  bookings: Booking[];
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
};

const SHORT_THAI_DATE = new Intl.DateTimeFormat('th-TH-u-ca-gregory', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

function formatThaiRange(from: string, until: string): string {
  const start = SHORT_THAI_DATE.format(new Date(from + 'T00:00:00Z'));
  const end = SHORT_THAI_DATE.format(new Date(until + 'T00:00:00Z'));
  return `${start} – ${end}`;
}

function addDays(isoDate: string, offset: number): string {
  const date = new Date(isoDate + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function formatFriendlyError(rawMessage: string, roomNumber: string, conflicts: Booking[] = []): string {
  if (rawMessage.includes('จองซ้อน')) {
    if (conflicts.length > 0) {
      const details = conflicts
        .map((c) => `${formatThaiRange(c.reserved_from, c.reserved_until)} (${c.guest_name})`)
        .join(', ');
      return `ห้อง ${roomNumber} มีการจองแล้วในช่วง ${details}`;
    }
    return `ห้อง ${roomNumber} มีการจองซ้อนในช่วงวันที่เลือก`;
  }
  if (rawMessage.includes('ยังไม่พร้อมเข้าพัก')) {
    return `ห้อง ${roomNumber} ยังไม่พร้อมเข้าพัก (มีแขกอยู่หรือรอแม่บ้านทำความสะอาด)`;
  }
  if (rawMessage.includes('นอกช่วงเข้าพัก')) {
    return 'ไม่สามารถเช็คอินได้ เนื่องจากวันนี้อยู่นอกช่วงวันที่จองไว้';
  }
  if (/^\d{3}\b|SQLITE|Fetch|NetworkError|Failed to fetch/i.test(rawMessage)) {
    return 'ไม่สามารถเชื่อมต่อระบบได้ กรุณาลองใหม่อีกครั้ง';
  }
  return rawMessage;
}

export function BookingDrawer({ target, rooms, bookings, onClose, onSaved }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const isEdit = target?.mode === 'edit';
  const existing = isEdit ? target.booking : null;

  const [channel, setChannel] = useState<BookingChannel>('Walk-in');
  const [roomId, setRoomId] = useState<number>(rooms[0]?.id ?? 0);
  const [guestName, setGuestName] = useState('');
  const [guestCount, setGuestCount] = useState('1');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [reservedFrom, setReservedFrom] = useState('');
  const [reservedUntil, setReservedUntil] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!target) return;
    setError('');
    if (target.mode === 'create') {
      setChannel('Walk-in');
      setRoomId(target.roomId);
      setGuestName('');
      setGuestCount('1');
      setPhone('');
      setEmail('');
      setNotes('');
      setReservedFrom(target.from);
      setReservedUntil(target.until || addDays(target.from, 1));
    } else {
      const b = target.booking;
      setChannel(b.channel);
      setRoomId(b.room_id);
      setGuestName(b.guest_name);
      setGuestCount(String(b.guest_count));
      const contact = b.contact ?? '';
      const separator = contact.lastIndexOf(' / ');
      const lastPart = separator >= 0 ? contact.slice(separator + 3) : contact;
      const hasEmail = /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(lastPart);
      setPhone(hasEmail && separator >= 0 ? contact.slice(0, separator) : hasEmail ? '' : contact);
      setEmail(hasEmail ? lastPart : '');
      setNotes(b.notes ?? '');
      setReservedFrom(b.reserved_from);
      setReservedUntil(b.reserved_until);
    }
  }, [target]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !target) return;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [target]);

  if (!target) return null;

  const selectedRoom = rooms.find((r) => r.id === roomId);
  const roomNumber = selectedRoom?.number ?? existing?.room_number ?? '';
  const isCheckedIn = existing?.status === 'checked_in';
  const isFinished = existing?.status === 'checked_out' || existing?.status === 'cancelled';

  const nights =
    reservedFrom && reservedUntil && reservedUntil > reservedFrom
      ? Math.round((Date.parse(reservedUntil + 'T00:00:00Z') - Date.parse(reservedFrom + 'T00:00:00Z')) / 86400000)
      : 0;
  const nightlyRate = existing?.room_id === roomId
    ? existing.nightly_rate ?? selectedRoom?.nightly_rate
    : selectedRoom?.nightly_rate;
  const estimatedTotal = nights * (nightlyRate ?? 0);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (!reservedFrom || !reservedUntil || reservedUntil <= reservedFrom) {
      setError('วันเช็คเอาท์ต้องหลังวันเช็คอิน');
      return;
    }

    if (isCheckedIn && existing) {
      if (reservedUntil <= existing.reserved_until) {
        setError('การขอพักต่อต้องเลือกวันเช็คเอาท์หลังวันเดิม');
        return;
      }
    } else {
      if (!guestName.trim()) {
        setError('กรุณากรอกชื่อแขก');
        return;
      }
      const countNum = Number(guestCount);
      if (!Number.isInteger(countNum) || countNum < 1 || countNum > 2) {
        setError('ห้องหนึ่งเข้าพักได้ไม่เกิน 2 คน (1–2 คน)');
        return;
      }
    }

    setBusy(true);
    try {
      const body = isCheckedIn
        ? { reserved_until: reservedUntil }
        : {
          channel,
          guest_name: guestName.trim(),
          guest_count: Number(guestCount),
          room_id: roomId,
          reserved_from: reservedFrom,
          reserved_until: reservedUntil,
          contact: [phone.trim(), email.trim()].filter(Boolean).join(' / ') || null,
          notes: notes.trim() || null,
        };

      const saved = await api<Booking>(
        existing ? `bookings/${existing.id}` : 'bookings',
        existing ? 'PATCH' : 'POST',
        body,
      );
      await onSaved(`บันทึกการจองห้อง ${saved.room_number} แล้ว`);
      onClose();
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'ทำรายการไม่สำเร็จ กรุณาลองอีกครั้ง';
      const conflicts = bookings.filter((b) => {
        if (b.room_id !== roomId) return false;
        if (existing && b.id === existing.id) return false;
        if (b.status !== 'confirmed' && b.status !== 'checked_in') return false;
        return b.reserved_from < reservedUntil && b.reserved_until > reservedFrom;
      });
      setError(formatFriendlyError(raw, roomNumber, conflicts));
    } finally {
      setBusy(false);
    }
  }

  async function handleStatusChange(nextStatus: BookingStatus) {
    if (!existing) return;
    if (nextStatus === 'cancelled' && !window.confirm(`ยืนยันการยกเลิกการจองของ ${existing.guest_name} หรือไม่?`)) {
      return;
    }
    setError('');
    setBusy(true);
    try {
      await api(`bookings/${existing.id}/status`, 'PATCH', { status: nextStatus });
      await onSaved(`ห้อง ${existing.room_number} · ${STATUS_LABELS[nextStatus]}`);
      onClose();
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'ทำรายการไม่สำเร็จ กรุณาลองอีกครั้ง';
      setError(formatFriendlyError(raw, existing.room_number));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="modal-backdrop"
      aria-labelledby="drawer-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal-panel">
        <header className="modal-header">
          <div className="modal-title-row">
            <h2 id="drawer-title">
              {existing ? `จัดการการจอง · ห้อง ${existing.room_number} (#${existing.id})` : 'จองห้องพักใหม่'}
            </h2>
            {existing && (
              <span className={`drawer-status-badge status-${existing.status}`}>
                {STATUS_LABELS[existing.status]}
              </span>
            )}
          </div>
          <button
            type="button"
            className="modal-close-btn"
            aria-label="ปิดหน้าต่าง"
            disabled={busy}
            onClick={onClose}
          >
            ✕
          </button>
        </header>

        <form className="modal-form" onSubmit={handleSubmit} noValidate>
          {error && (
            <p className="drawer-error" role="alert">
              {error}
            </p>
          )}

          <div className="field-row">
            <label className="field">
              <span>ชื่อ-นามสกุลลูกค้า *</span>
              <input
                type="text"
                value={guestName}
                disabled={busy || isCheckedIn || isFinished}
                placeholder="Your Name"
                onChange={(e) => setGuestName(e.target.value)}
              />
            </label>

            <label className="field">
              <span>ห้องพัก {!isEdit ? '(ล็อกตามห้องที่เลือก)' : ''}</span>
              {!isEdit || isCheckedIn || isFinished ? (
                <input
                  type="text"
                  readOnly
                  value={
                    selectedRoom
                      ? `ห้อง ${selectedRoom.number} · ${selectedRoom.room_type} (${selectedRoom.nightly_rate.toLocaleString('th-TH')} บ./คืน)`
                      : `ห้อง ${roomNumber}`
                  }
                />
              ) : (
                <select
                  value={roomId}
                  disabled={busy}
                  onChange={(e) => setRoomId(Number(e.target.value))}
                >
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      ห้อง {r.number} · {r.room_type} ({r.nightly_rate.toLocaleString('th-TH')} บ./คืน)
                    </option>
                  ))}
                </select>
              )}
            </label>
          </div>

          <div className="field">
            <span>ช่องทางการจอง</span>
            <div className="channel-pills" role="radiogroup" aria-label="ช่องทางการจอง">
              {CHANNELS.map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={channel === value}
                  disabled={busy || isCheckedIn || isFinished}
                  className={`channel-pill ${channel === value ? 'is-selected' : ''}`}
                  onClick={() => setChannel(value as BookingChannel)}
                >
                  {value}
                </button>
              ))}
            </div>
          </div>

          <div className="field-row">
            <label className="field">
              <span>วันที่เช็คอิน</span>
              <input
                type="date"
                value={reservedFrom}
                disabled={busy || isCheckedIn || isFinished}
                onChange={(e) => setReservedFrom(e.target.value)}
              />
            </label>

            <label className="field">
              <span>{isCheckedIn ? 'วันเช็คเอาท์ใหม่ (ขอพักต่อ)' : 'วันที่เช็คเอาท์'}</span>
              <input
                type="date"
                value={reservedUntil}
                disabled={busy || isFinished}
                onChange={(e) => setReservedUntil(e.target.value)}
              />
            </label>
          </div>

          <div className="field-row-3">
            <label className="field">
              <span>จำนวนผู้เข้าพัก (ไม่เกิน 2)</span>
              <input
                type="number"
                min={1}
                max={2}
                value={guestCount}
                disabled={busy || isCheckedIn || isFinished}
                onChange={(e) => setGuestCount(e.target.value)}
              />
            </label>

            <label className="field">
              <span>เบอร์โทร</span>
              <input
                type="tel"
                value={phone}
                disabled={busy || isCheckedIn || isFinished}
                onChange={(e) => setPhone(e.target.value)}
              />
            </label>

            <label className="field">
              <span>อีเมล</span>
              <input
                type="email"
                value={email}
                disabled={busy || isCheckedIn || isFinished}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
          </div>

          <label className="field">
            <span>หมายเหตุเพิ่มเติม</span>
            <input
              type="text"
              value={notes}
              disabled={busy || isCheckedIn || isFinished}
              placeholder="ระบุความต้องการพิเศษของลูกค้า"
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>

          <div className="modal-summary-box">
            <div>
              <span className="modal-summary-label">
                {existing ? 'สรุปยอดชำระ (คำนวณจากระบบ)' : 'สรุปยอดชำระ (คำนวณแบบไม่นับวันออก)'}
              </span>
              <strong>
                {selectedRoom ? `ห้อง ${selectedRoom.room_type}` : ''} · {nights > 0 ? `${nights} คืน` : '-'}
                {nightlyRate !== undefined ? ` × ${nightlyRate.toLocaleString('th-TH')} บาท` : ''}
              </strong>
            </div>
            <div className="modal-summary-right">
              <span className="modal-summary-label">ยอดรวมทั้งหมด</span>
              <strong className="modal-total-amount">
                {(existing ? existing.total : estimatedTotal).toLocaleString('th-TH')} บาท
              </strong>
            </div>
          </div>

          {existing && !isFinished && (
            <div className="modal-status-bar">
              <div className="modal-status-left">
                {existing.status === 'confirmed' && (
                  <button
                    type="button"
                    className="btn-checkin"
                    disabled={busy}
                    onClick={() => handleStatusChange('checked_in')}
                  >
                    → เช็คอิน (Check-in)
                  </button>
                )}
                {existing.status === 'checked_in' && (
                  <button
                    type="button"
                    className="btn-checkout"
                    disabled={busy}
                    onClick={() => handleStatusChange('checked_out')}
                  >
                    ↪ เช็คเอาท์ (Check-out)
                  </button>
                )}
              </div>
              {existing.status === 'confirmed' && (
                <button
                  type="button"
                  className="btn-danger"
                  disabled={busy}
                  onClick={() => handleStatusChange('cancelled')}
                >
                  ⊗ ยกเลิกการจอง
                </button>
              )}
            </div>
          )}

          <footer className="modal-footer">
            <button
              type="button"
              className="btn-secondary"
              disabled={busy}
              onClick={onClose}
            >
              {existing ? 'ปิด' : 'ยกเลิก'}
            </button>
            {!isFinished && (
              <button type="submit" className="btn-primary" disabled={busy}>
                {busy ? 'กำลังบันทึก...' : existing ? 'บันทึกการแก้ไข' : 'บันทึกการจอง'}
              </button>
            )}
          </footer>
        </form>
      </div>
    </dialog>
  );
}
