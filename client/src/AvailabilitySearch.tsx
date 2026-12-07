import React, { useRef, useState } from 'react';
import { api, todayBangkok } from './api.ts';
import { StayDates } from './StayDates.tsx';
import { ROOM_TYPES } from './types.ts';
import type { Room } from './types.ts';

type Props = {
  refreshKey: number;
  onBookRoom: (roomId: number, from: string, until: string) => void;
};

function addDays(isoDate: string, offset: number): string {
  const date = new Date(isoDate + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function AvailabilitySearch({ onBookRoom, refreshKey }: Props) {
  const today = todayBangkok();
  const [from, setFrom] = useState(today);
  const [until, setUntil] = useState(addDays(today, 1));
  const [results, setResults] = useState<Room[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const latestSearch = useRef(0);

  const previousRefresh = useRef(refreshKey);
  if (previousRefresh.current !== refreshKey) {
    previousRefresh.current = refreshKey;
    latestSearch.current++;
    setResults(null);
    setLoading(false);
  }

  const nights =
    from && until && until > from
      ? Math.round((Date.parse(until + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86400000)
      : 0;

  async function handleSearch(searchFrom = from, searchUntil = until) {
    setError('');
    if (!searchFrom || !searchUntil || searchUntil <= searchFrom) {
      setError('กรุณาเลือกวันเช็คเอาท์ให้หลังวันเช็คอิน');
      return;
    }
    const searchId = ++latestSearch.current;
    setResults(null);
    setLoading(true);
    try {
      const freeRooms = await api<Room[]>(`bookings/availability?from=${searchFrom}&until=${searchUntil}`);
      if (searchId === latestSearch.current) setResults(freeRooms);
    } catch (err) {
      if (searchId !== latestSearch.current) return;
      setError(err instanceof Error ? err.message : 'ค้นหาห้องว่างไม่สำเร็จ กรุณาลองอีกครั้ง');
    } finally {
      if (searchId === latestSearch.current) setLoading(false);
    }
  }

  return (
    <div className="availability-page">
      <section className="card search-toolbar">
        <StayDates
          from={from}
          until={until}
          onChange={(start, end) => {
            setFrom(start);
            setUntil(end);
            void handleSearch(start, end);
          }}
        />
        <button
          type="button"
          className="btn-primary"
          disabled={loading}
          onClick={() => void handleSearch()}
        >
          {loading ? 'กำลังค้นหา...' : 'ค้นหาห้องว่าง'}
        </button>
      </section>

      {error && (
        <p className="drawer-error" role="alert">
          {error}
        </p>
      )}

      {loading && (
        <div className="card empty-state">กำลังตรวจสอบห้องว่าง...</div>
      )}

      {!loading && results === null && (
        <div className="card empty-state">
          เลือกช่วงวันเช็คอิน–เช็คเอาท์ แล้วกด <strong>ค้นหาห้องว่าง</strong>
        </div>
      )}

      {!loading && results !== null && results.length === 0 && (
        <div className="card empty-state">
          ไม่พบห้องว่างในช่วงวันที่เลือก กรุณาลองเปลี่ยนวันเข้าพัก
        </div>
      )}

      {!loading && results !== null && results.length > 0 && (
        <>
          <p className="search-count">
            พบห้องว่างทั้งหมด <strong>{results.length}</strong> ห้อง ({nights} คืน) · กดเลขห้องเพื่อจอง
          </p>
          <div className="room-gallery">
            {ROOM_TYPES.map((type) => {
              const group = results.filter((r) => r.room_type === type);
              if (group.length === 0) return null;
              const rate = group[0].nightly_rate;
              return (
                <article className="card availability-card" key={type}>
                  <img
                    src={`/rooms/${type}.webp`}
                    alt={`ห้องประเภท ${type}`}
                    width={1000}
                    height={562}
                  />
                  <div className="availability-card-body">
                    <div className="availability-card-head">
                      <h2 lang="en">{type}</h2>
                      <span className="room-type-tag">ว่าง {group.length} ห้อง</span>
                    </div>
                    <p className="availability-price">
                      {rate.toLocaleString('th-TH')} บาท/คืน
                      {nights > 0 && (
                        <span> · รวม {(rate * nights).toLocaleString('th-TH')} บาท</span>
                      )}
                    </p>
                    <div className="room-choices">
                      {group.map((room) => (
                        <button
                          key={room.id}
                          type="button"
                          className={`room-chip ${room.needs_cleaning === 1 ? 'is-cleaning' : 'is-ready'}`}
                          title={room.needs_cleaning === 1 ? `ห้อง ${room.number} (รอทำความสะอาด · จองล่วงหน้าได้)` : `จองห้อง ${room.number}`}
                          onClick={() => onBookRoom(room.id, from, until)}
                        >
                          {room.number}{room.needs_cleaning === 1 ? ' 🧹' : ''}
                        </button>
                      ))}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
