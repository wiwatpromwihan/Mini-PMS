import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api.ts';
import { AvailabilitySearch } from './AvailabilitySearch.tsx';
import { RoomDetails } from './RoomDetails.tsx';
import { BookingExcel } from './BookingExcel.tsx';
import { BookingDrawer } from './BookingDrawer.tsx';
import { Dashboard, Housekeeping, MonthlyReport } from './Operations.tsx';
import { Timeline } from './Timeline.tsx';
import type { Booking, PageId, Room } from './types.ts';
import './style.css';

const NAV_ITEMS: { id: PageId; label: string; shortLabel: string; icon: string }[] = [
  { id: 'dashboard', label: 'ภาพรวมวันนี้', shortLabel: 'วันนี้', icon: '▦' },
  { id: 'timeline', label: 'ไทม์ไลน์ห้องพัก', shortLabel: 'ไทม์ไลน์', icon: '📅' },
  { id: 'search', label: 'ค้นหาห้องว่าง', shortLabel: 'ห้องว่าง', icon: '🔍' },
  { id: 'rooms', label: 'รายละเอียดห้องพัก', shortLabel: 'ห้องพัก', icon: '🛏️' },
  { id: 'housekeeping', label: 'แม่บ้าน / เช็คเอาท์', shortLabel: 'แม่บ้าน', icon: '🧹' },
  { id: 'report', label: 'รายงานรายเดือน', shortLabel: 'รายงาน', icon: '📊' },
];

export function App() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [page, setPage] = useState<PageId>('dashboard');
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [message, setMessage] = useState('');
  const [drawerTarget, setDrawerTarget] = useState<
    | { mode: 'create'; roomId: number; from: string; until?: string }
    | { mode: 'edit'; booking: Booking }
    | null
  >(null);

  const refresh = useCallback(async () => {
    const [r, b] = await Promise.all([api<Room[]>('rooms'), api<Booking[]>('bookings')]);
    setRooms(r);
    setBookings(b);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    refresh()
      .catch((err) => {
        if (active) setMessage(err instanceof Error ? err.message : 'โหลดข้อมูลไม่สำเร็จ');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const currentNav = NAV_ITEMS.find((item) => item.id === page) ?? NAV_ITEMS[0];

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="เมนูหลัก">
        <div className="brand">
          <div className="brand-name"><span className="brand-logo"><img src="/pms-logo.png" alt="" /></span><strong>Mini PMS</strong></div>
          <span>ระบบจัดการห้องพัก 30 ห้อง</span>
        </div>

        <nav className="nav-list">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="nav-btn"
              aria-current={page === item.id ? 'page' : undefined}
              onClick={() => {
                setPage(item.id);
                setMessage('');
              }}
            >
              <span className="nav-icon" aria-hidden="true">{item.icon}</span>
              <span className="nav-label">{item.label}</span>
              <span className="nav-short">{item.shortLabel}</span>
            </button>
          ))}
        </nav>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="topbar-title">
            <div className="mobile-brand"><span className="brand-logo"><img src="/pms-logo.png" alt="" /></span><strong>Mini PMS</strong></div>
            <h1>{currentNav.label}</h1>
          </div>
        </header>

        {message && (
          <p className="status-banner" role="status">
            {message}
          </p>
        )}

        <section className="page-body">
          <BookingExcel active={page === 'timeline'} onUpdated={async () => {
            await refresh();
            setRefreshKey(key => key + 1);
          }} />
          {loading && rooms.length === 0 ? (
            <div className="card empty-state">กำลังโหลดข้อมูลห้องพักและการจอง...</div>
          ) : (
            <>
              {page === 'dashboard' && (
                <Dashboard bookings={bookings} onSelectBooking={(booking) => {
                  setMessage('');
                  setDrawerTarget({ mode: 'edit', booking });
                }} />
              )}
              {page === 'timeline' && (
                <Timeline
                  rooms={rooms}
                  bookings={bookings}
                  onCreateBooking={(roomId, date) => {
                    setMessage('');
                    setDrawerTarget({ mode: 'create', roomId, from: date });
                  }}
                  onSelectBooking={(booking) => {
                    setMessage('');
                    setDrawerTarget({ mode: 'edit', booking });
                  }}
                />
              )}

              {page === 'search' && (
                <AvailabilitySearch
                  refreshKey={refreshKey}
                  onBookRoom={(roomId, fromDate, untilDate) => {
                    setMessage('');
                    setDrawerTarget({ mode: 'create', roomId, from: fromDate, until: untilDate });
                  }}
                />
              )}

              {page === 'rooms' && (
                <RoomDetails
                  rooms={rooms}
                  bookings={bookings}
                  onUpdated={refresh}
                  onSelectBooking={(booking) => {
                    setMessage('');
                    setDrawerTarget({ mode: 'edit', booking });
                  }}
                  onCreateBooking={(roomId, date) => {
                    setMessage('');
                    setDrawerTarget({ mode: 'create', roomId, from: date });
                  }}
                />
              )}

              {page === 'housekeeping' && (
                <Housekeeping
                  rooms={rooms}
                  bookings={bookings}
                  onUpdated={refresh}
                />
              )}

              {page === 'report' && <MonthlyReport />}
            </>
          )}
        </section>
      </div>

      <BookingDrawer
        target={drawerTarget}
        rooms={rooms}
        bookings={bookings}
        onClose={() => setDrawerTarget(null)}
        onSaved={async (msg) => {
          setRefreshKey(key => key + 1);
          setMessage(msg);
          try { await refresh(); } catch { setMessage(msg + ' · โหลดข้อมูลล่าสุดไม่สำเร็จ กรุณารีเฟรชหน้า'); }
        }}
      />
    </div>
  );
}
