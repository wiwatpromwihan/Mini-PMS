import React, { useEffect, useState } from 'react';
import { STATUS_LABELS } from './types.ts';
import { api, todayBangkok } from './api.ts';
import type { AnalyticsReport, DashboardReport, Pickup, Booking, Room } from './types.ts';

type Report = { month: string; occupied: number; capacity: number; occupancy: number; revenue: number; adr:number; revpar:number };
type Task = { id: number; number: string };

type HousekeepingProps = {
  rooms: Room[];
  bookings: Booking[];
  onUpdated: () => Promise<void>;
};

export function Housekeeping({ rooms, bookings, onUpdated }: HousekeepingProps) {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [message, setMessage] = useState('');

  const today = todayBangkok();

  useEffect(() => {
    let active = true;
    async function refreshTasks() {
      try {
        const rows = await api<Task[]>('housekeeping');
        if (active) {
          setTasks(rows);
          setMessage('');
          try { await onUpdated(); } catch { setMessage('โหลดข้อมูลห้องและการจองไม่สำเร็จ ระบบจะลองใหม่'); }
        }
      } catch {
        if (active) setMessage('โหลดคิวทำความสะอาดไม่สำเร็จ ระบบจะลองใหม่');
      }
    }
    void refreshTasks();
    const timer = setInterval(refreshTasks, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [onUpdated]);

  async function markReady(id: number, roomNumber: string) {
    setBusyId(id);
    setMessage('');
    try {
      await api(`housekeeping/${id}/ready`, 'POST');
      setTasks((rows) => rows?.filter((row) => row.id !== id) ?? null);
      await onUpdated();
      setMessage(`บันทึกห้อง ${roomNumber} พร้อมเข้าพักแล้ว`);
    } catch {
      setMessage('บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง');
    } finally {
      setBusyId(null);
    }
  }

  const checkoutsToday = bookings.filter((b) => {
    if (b.status === 'checked_in' && b.reserved_until === today) return true;
    if (b.status === 'checked_out' && b.actual_check_out === today) {
      return rooms.find((r) => r.id === b.room_id)?.needs_cleaning === 1;
    }
    return false;
  });

  return (
    <div className="hk-page">
      {message && (
        <p className="status-banner" role="status">
          {message}
        </p>
      )}

      <section className="card hk-section">
        <div className="hk-section-header">
          <h2>🧹 ห้องรอทำความสะอาด</h2>
          <span className="free-badge">{tasks ? `${tasks.length} ห้อง` : '...'}</span>
        </div>

        {tasks === null ? (
          <p className="empty-state">กำลังโหลดคิวทำความสะอาด...</p>
        ) : tasks.length === 0 ? (
          <p className="empty-state">✓ ไม่มีห้องรอทำความสะอาดในตอนนี้</p>
        ) : (
          <div className="hk-grid">
            {tasks.map((task) => {
              const room = rooms.find((r) => r.id === task.id);
              return (
                <article className="hk-card hk-card-cleaning" key={task.id}>
                  <div className="hk-card-top">
                    <strong className="hk-room-number">ห้อง {task.number}</strong>
                    {room && <span className="room-type-tag">{room.room_type}</span>}
                  </div>
                  <p className="hk-status-text">◷ รอทำความสะอาด</p>
                  <button
                    type="button"
                    className="btn-checkin hk-ready-btn"
                    disabled={busyId === task.id}
                    onClick={() => markReady(task.id, task.number)}
                  >
                    {busyId === task.id ? 'กำลังบันทึก...' : '✓ พร้อมเข้าพัก'}
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="card hk-section">
        <div className="hk-section-header">
          <h2>🧳 ห้องที่เช็คเอาท์วันนี้ ({today})</h2>
          <span className="free-badge">{checkoutsToday.length} ห้อง</span>
        </div>

        {checkoutsToday.length === 0 ? (
          <p className="empty-state">ไม่มีรายการเช็คเอาท์วันนี้</p>
        ) : (
          <div className="hk-grid">
            {checkoutsToday.map((b) => {
              const room = rooms.find((r) => r.id === b.room_id);
              const isOut = b.status === 'checked_out';
              return (
                <article className="hk-card" key={b.id}>
                  <div className="hk-card-top">
                    <strong className="hk-room-number">ห้อง {b.room_number}</strong>
                    {room && <span className="room-type-tag">{room.room_type}</span>}
                  </div>
                  <p className="hk-guest-name">ผู้เข้าพัก: {b.guest_name}</p>
                  <p className={`hk-checkout-badge ${isOut ? 'is-out' : 'is-pending'}`}>
                    {isOut ? '↪ เช็คเอาท์แล้ว' : '● กำหนดออกวันนี้ (ยังไม่เช็คเอาท์)'}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

const THAI_MONTH = new Intl.DateTimeFormat('th-TH-u-ca-gregory', {
  month: 'short',
  year: '2-digit',
  timeZone: 'UTC',
});

function prevMonths(selectedMonth: string, count: number): string[] {
  const [yearStr, monthStr] = selectedMonth.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const list: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(year, month - 1 - i, 1));
    list.push(d.toISOString().slice(0, 7));
  }
  return list;
}

const MONTH_NAME = new Intl.DateTimeFormat('th-TH-u-ca-gregory', { month: 'long', timeZone: 'UTC' });

function MonthNavigator({ month, onChange }: { month: string; onChange: (month: string) => void }) {
  const year = Number(month.slice(0, 4));
  const monthNumber = Number(month.slice(5, 7));
  const shift = (delta: number) => {
    const date = new Date(Date.UTC(year, monthNumber - 1 + delta, 1));
    onChange(date.toISOString().slice(0, 7));
  };
  return <div className="month-selector" aria-label="เลือกเดือนที่รายงาน">
    <button type="button" aria-label="เดือนก่อน" onClick={() => shift(-1)}>‹</button>
    <strong aria-live="polite">{MONTH_NAME.format(new Date(Date.UTC(year, monthNumber - 1, 1)))}</strong>
    <button type="button" aria-label="เดือนถัดไป" onClick={() => shift(1)}>›</button>
    <label>ปี ค.ศ. <input type="number" min="1900" max="9999" value={year}
      onChange={event => {
        const nextYear = Number(event.target.value);
        if (nextYear >= 1900 && nextYear <= 9999) onChange(String(nextYear).padStart(4, '0') + month.slice(4));
      }} /></label>
  </div>;
}

const CHANNEL_COLORS = ['#9b3a1a', '#2d5a43', '#c07a55', '#d9a48f', '#6b7280', '#0284c7'];

export function MonthlyReport() {
  const [month, setMonth] = useState(todayBangkok().slice(0, 7));
  const [series, setSeries] = useState<Report[] | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      setSeries(null);
      setAnalytics(null);
      setError('กรุณาเลือกเดือนและปี');
      return;
    }
    let active = true;
    const months = prevMonths(month, 6);
    const from = month + '-01';
    const until = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1))
      .toISOString()
      .slice(0, 10);

    setLoading(true);
    setError('');

    Promise.all([
      Promise.all(months.map((m) => api<Report>('reports/monthly?month=' + m))),
      api<AnalyticsReport>(`reports/analytics?from=${from}&until=${until}`).catch(() => null),
    ])
      .then(([rows, analyticsData]) => {
        if (active) {
          setSeries(rows);
          setAnalytics(analyticsData);
        }
      })
      .catch(() => {
        if (active) setError('โหลดรายงานไม่สำเร็จ กรุณาลองอีกครั้ง');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [month]);

  const current = series?.find((r) => r.month === month) ?? null;
  const previousMonth = series && series.length >= 2 ? series[series.length - 2] : null;
  const maxRevenue = Math.max(1, ...(series?.map((r) => r.revenue) ?? [0]));
  const selectedMonthLabel = /^\d{4}-(0[1-9]|1[0-2])$/.test(month)
    ? MONTH_NAME.format(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1)))
    : '';

  const activeChannels = analytics?.channels.filter((c) => c.revenue > 0 || c.roomNights > 0) ?? [];
  const totalChannelNights = activeChannels.reduce((sum, c) => sum + c.roomNights, 0);
  const topChannel = [...activeChannels].sort((a, b) => b.revenue - a.revenue)[0] ?? null;

  const revenueDeltaPct =
    current && previousMonth && previousMonth.revenue > 0
      ? ((current.revenue - previousMonth.revenue) / previousMonth.revenue) * 100
      : null;
  const occDelta = current && previousMonth ? current.occupancy - previousMonth.occupancy : null;

  // คำนวณจุดสำหรับกราฟเส้น SVG (6 เดือน)
  const svgWidth = 600;
  const svgHeight = 160;
  const padX = 40;
  const padTop = 28;
  const padBottom = 18;
  const plotW = svgWidth - padX * 2;
  const plotH = svgHeight - padTop - padBottom;
  const linePoints = (series ?? []).map((item, idx, arr) => {
    const x = arr.length > 1 ? padX + (idx / (arr.length - 1)) * plotW : svgWidth / 2;
    const y = padTop + plotH - (item.revenue / maxRevenue) * plotH;
    return { x, y, item };
  });
  const linePath = linePoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const areaPath =
    linePoints.length > 0
      ? `${linePath} L ${linePoints[linePoints.length - 1].x} ${padTop + plotH} L ${linePoints[0].x} ${padTop + plotH} Z`
      : '';

  // Donut chart segments
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let cumulativeShare = 0;

  const pickupMetrics: { key: keyof Pickup; label: string }[] = [
    { key: 'newBookings', label: 'New Booking' },
    { key: 'cancelled', label: 'Cancelled' },
    { key: 'net', label: 'Net' },
  ];

  async function handleExportExcel() {
    if (!current || !series) return;
    setExporting(true);
    setError('');
    try {
      const { writeMonthlyReport } = await import('./bookingWorkbook.ts');
      const buffer = await writeMonthlyReport({
        month,
        current,
        series,
        channels: activeChannels,
        pickup: analytics ? analytics.pickup : null,
        previous: analytics ? analytics.previous : null,
      });
      const url = URL.createObjectURL(
        new Blob([buffer], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = `mini-pms-report-${month}.xlsx`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError('ส่งออกรายงาน Excel ไม่สำเร็จ กรุณาลองอีกครั้ง');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="mr-page">
      <header className="mr-header">
        <div>
          <h2 className="mr-title">รายงานผลการดำเนินงาน</h2>
          <p className="mr-subtitle">
            สรุปภาพรวมรายได้ อัตราการเข้าพัก และช่องทางการจองประจำเดือน{selectedMonthLabel}
          </p>
        </div>
        <div className="mr-header-actions">
          <div className="card mr-month-card">
            <MonthNavigator month={month} onChange={setMonth} />
          </div>
          <button
            type="button"
            className="btn-secondary mr-export-btn"
            disabled={loading || exporting || !current}
            onClick={() => void handleExportExcel()}
          >
            {exporting ? 'กำลังส่งออก...' : '⬇ ส่งออก Excel'}
          </button>
        </div>
      </header>

      {error && (
        <p className="drawer-error" role="alert">
          {error}
        </p>
      )}

      {loading && <div className="card empty-state">กำลังโหลดข้อมูลรายงาน...</div>}

      {!loading && current && (
        <>
          {/* 4 KPI Cards */}
          <section className="mr-kpi-grid">
            <article className="card mr-kpi-card">
              <div className="mr-kpi-top">
                <span className="kpi-label">รายได้รวมเดือนนี้</span>
                <span className="mr-kpi-icon" aria-hidden="true">฿</span>
              </div>
              <strong className="mr-kpi-value">
                {current.revenue.toLocaleString('th-TH')} <small>บาท</small>
              </strong>
              <span className="kpi-sub">
                {revenueDeltaPct !== null
                  ? `${revenueDeltaPct >= 0 ? '↗ +' : '↘ '}${revenueDeltaPct.toFixed(1)}% เทียบเดือนก่อน`
                  : 'ยอดค่าห้องที่เรียกเก็บตามคืน'}
              </span>
            </article>

            <article className="card mr-kpi-card">
              <div className="mr-kpi-top">
                <span className="kpi-label">อัตราการเข้าพักเฉลี่ย</span>
                <span className="mr-kpi-icon is-sage" aria-hidden="true">🛏</span>
              </div>
              <strong className="mr-kpi-value">
                {current.occupancy.toFixed(1)}% <small>ของห้องทั้งหมด</small>
              </strong>
              <span className="kpi-sub">
                ใช้ไป {current.occupied.toLocaleString('th-TH')} / {current.capacity.toLocaleString('th-TH')} ห้อง-คืน
                {occDelta !== null ? ` (${occDelta >= 0 ? '+' : ''}${occDelta.toFixed(1)}%)` : ''}
              </span>
            </article>

            <article className="card mr-kpi-card">
              <div className="mr-kpi-top">
                <span className="kpi-label">ADR เฉลี่ยต่อคืน</span>
                <span className="mr-kpi-icon" aria-hidden="true">🏷</span>
              </div>
              <strong className="mr-kpi-value">
                {numberText(current.adr)} <small>บาท / คืน</small>
              </strong>
              <span className="kpi-sub">ต่อห้อง-คืนที่คิดเงิน</span>
            </article>

            <article className="card mr-kpi-card">
              <div className="mr-kpi-top">
                <span className="kpi-label">RevPAR</span>
                <span className="mr-kpi-icon" aria-hidden="true">📊</span>
              </div>
              <strong className="mr-kpi-value">
                {numberText(current.revpar)} <small>บาท / ห้อง</small>
              </strong>
              <span className="kpi-sub">ต่อห้อง-คืนทั้งหมด</span>
            </article>
          </section>

          {/* 2-Column Charts: 6-Month Occupancy + Channel Donut */}
          {series && (
            <section className="mr-charts-row">
              <article className="card mr-chart-card">
                <div className="mr-card-head">
                  <div>
                    <h3>อัตราการเข้าพักย้อนหลัง 6 เดือน</h3>
                    <p className="mr-card-sub">เปรียบเทียบรายเดือน (%)</p>
                  </div>
                </div>
                <div className="bar-chart mr-bar-chart" role="img" aria-label="กราฟแท่งอัตราการเข้าพัก 6 เดือน">
                  {series.map((item) => {
                    const heightPct = Math.min(100, Math.max(2, item.occupancy));
                    const isSelected = item.month === month;
                    return (
                      <div className="bar-col" key={item.month}>
                        <span className={`bar-value ${isSelected ? 'is-selected-text' : ''}`}>
                          {item.occupancy.toLocaleString('th-TH', { maximumFractionDigits: 1 })}%
                        </span>
                        <div className="bar-track mr-bar-track">
                          <div
                            className={`bar-fill ${isSelected ? 'is-selected' : 'is-muted-bar'}`}
                            style={{ height: `${heightPct}%` }}
                          />
                        </div>
                        <span className={`bar-label ${isSelected ? 'is-selected-text' : ''}`}>
                          {THAI_MONTH.format(new Date(item.month + '-01T00:00:00Z'))}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </article>

              <article className="card mr-chart-card">
                <div className="mr-card-head">
                  <div>
                    <h3>สัดส่วนรายได้แยกตามช่องทาง</h3>
                    <p className="mr-card-sub">
                      {activeChannels.length > 0
                        ? `รวม ${totalChannelNights.toLocaleString('th-TH')} ห้อง-คืน ในเดือน${selectedMonthLabel}`
                        : `เดือน${selectedMonthLabel}`}
                    </p>
                  </div>
                </div>

                {activeChannels.length === 0 ? (
                  <p className="empty-state">ยังไม่มีรายการค่าห้องที่คิดเงินในเดือนนี้</p>
                ) : (
                  <div className="mr-donut-wrap">
                    <svg className="mr-donut-svg" viewBox="0 0 140 140" aria-label="กราฟวงกลมสัดส่วนช่องทาง">
                      <circle cx="70" cy="70" r={radius} fill="none" stroke="var(--surface-muted)" strokeWidth="18" />
                      {activeChannels.map((ch, idx) => {
                        const pct = ch.revenueShare / 100;
                        const dash = pct * circumference;
                        const offset = -cumulativeShare * circumference;
                        cumulativeShare += pct;
                        return (
                          <circle
                            key={ch.channel}
                            cx="70"
                            cy="70"
                            r={radius}
                            fill="none"
                            stroke={CHANNEL_COLORS[idx % CHANNEL_COLORS.length]}
                            strokeWidth="18"
                            strokeDasharray={`${dash} ${circumference}`}
                            strokeDashoffset={offset}
                            transform="rotate(-90 70 70)"
                          />
                        );
                      })}
                      <text x="70" y="67" textAnchor="middle" className="mr-donut-total">
                        {totalChannelNights}
                      </text>
                      <text x="70" y="84" textAnchor="middle" className="mr-donut-label">
                        ห้อง-คืน
                      </text>
                    </svg>

                    <ul className="mr-channel-list">
                      {activeChannels.map((ch, idx) => (
                        <li key={ch.channel} className="mr-channel-item">
                          <span className="mr-channel-name">
                            <span
                              className="mr-dot"
                              style={{ background: CHANNEL_COLORS[idx % CHANNEL_COLORS.length] }}
                            />
                            {ch.channel}
                          </span>
                          <span className="mr-channel-val">
                            <strong>{numberText(ch.revenueShare)}%</strong> ({numberText(ch.revenue)} บ.)
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </article>
            </section>
          )}

          {/* Revenue Trend SVG Line Chart */}
          {series && (
            <article className="card mr-chart-card">
              <div className="mr-card-head">
                <div>
                  <h3>แนวโน้มรายได้รวม 6 เดือนย้อนหลัง</h3>
                  <p className="mr-card-sub">เปรียบเทียบรายได้ค่าห้องรายเดือน (บาท)</p>
                </div>
                {revenueDeltaPct !== null && (
                  <span className="free-badge">
                    {revenueDeltaPct >= 0 ? `+${revenueDeltaPct.toFixed(1)}%` : `${revenueDeltaPct.toFixed(1)}%`} จากเดือนก่อน
                  </span>
                )}
              </div>

              <div className="mr-line-wrap">
                <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} className="mr-line-svg" role="img" aria-label="กราฟเส้นแนวโน้มรายได้ 6 เดือน">
                  <defs>
                    <linearGradient id="mrRevGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.25" />
                      <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  {areaPath && <path d={areaPath} fill="url(#mrRevGrad)" />}
                  {linePath && <path d={linePath} fill="none" stroke="var(--primary)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />}
                  {linePoints.map(({ x, y, item }) => (
                    <g key={item.month}>
                      <circle cx={x} cy={y} r={item.month === month ? 6 : 4.5} fill="#fff" stroke="var(--primary)" strokeWidth="2.5" />
                      <text x={x} y={y - 10} textAnchor="middle" className="mr-line-val">
                        {item.revenue.toLocaleString('th-TH')}
                      </text>
                    </g>
                  ))}
                </svg>
                <div className="mr-line-labels">
                  {series.map((item) => (
                    <span key={item.month} className={item.month === month ? 'is-selected-text' : ''}>
                      {THAI_MONTH.format(new Date(item.month + '-01T00:00:00Z'))}
                    </span>
                  ))}
                </div>
              </div>
            </article>
          )}

          {/* Monthly Table + Reservation Pickup */}
          <section className="mr-tables-row">
            {series && (
              <div className="card report-details">
                <table>
                  <caption>รายละเอียดรายเดือนย้อนหลัง 6 เดือน</caption>
                  <thead>
                    <tr>
                      <th scope="col">เดือน</th>
                      <th scope="col">ห้อง-คืน</th>
                      <th scope="col">อัตราเข้าพัก</th>
                      <th scope="col">รายได้ค่าห้อง (บาท)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {series.map((item) => (
                      <tr key={item.month} className={item.month === month ? 'mr-row-selected' : ''}>
                        <th scope="row">{THAI_MONTH.format(new Date(item.month + '-01T00:00:00Z'))}</th>
                        <td>{item.occupied.toLocaleString('th-TH')} / {item.capacity.toLocaleString('th-TH')}</td>
                        <td>{item.occupancy.toFixed(1)}%</td>
                        <td>{item.revenue.toLocaleString('th-TH')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {analytics && (
              <div className="card report-details">
                <table>
                  <caption>Reservation Pickup ({dayText(analytics.from)} – ก่อน {dayText(analytics.until)})</caption>
                  <thead>
                    <tr>
                      <th scope="col">ตัวชี้วัด</th>
                      <th scope="col">เดือนที่เลือก</th>
                      <th scope="col">เดือนก่อนหน้า</th>
                      <th scope="col">ผลต่าง</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pickupMetrics.map(({ key, label }) => (
                      <tr key={key}>
                        <th scope="row">{label}</th>
                        <td>{numberText(analytics.pickup[key])}</td>
                        <td>{numberText(analytics.previous[key])}</td>
                        <td>{numberText(analytics.pickup[key] - analytics.previous[key])}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mr-card-sub mr-note">
                  รายการที่ไม่ทราบวันสร้าง {analytics.unknownCreatedAt} รายการ
                </p>
              </div>
            )}
          </section>

          {/* Bottom Insights Strip */}
          {analytics && (
            <section className="mr-insights-grid">
              <div className="mr-insight-pill">
                <span className="mr-insight-icon" aria-hidden="true">💬</span>
                <div>
                  <span>ช่องทางทำรายได้สูงสุด</span>
                  <strong>
                    {topChannel ? `${topChannel.channel} (${numberText(topChannel.revenueShare)}%)` : 'ยังไม่มีข้อมูล'}
                  </strong>
                </div>
              </div>
              <div className="mr-insight-pill">
                <span className="mr-insight-icon" aria-hidden="true">📅</span>
                <div>
                  <span>การยกเลิกในเดือนนี้</span>
                  <strong>{analytics.pickup.cancelled} รายการ</strong>
                </div>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

const numberText = (value:number) => value.toLocaleString('th-TH',{maximumFractionDigits:2});
const dayText = (value:string) => new Intl.DateTimeFormat('th-TH-u-ca-gregory',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(value));
const housekeepingLabels:Record<string,string> = {clean:'พร้อมเข้าพัก',dirty:'รอทำความสะอาด',legacy:'สถานะเดิมที่ยังไม่รองรับ'};

const bangkokClock = () =>
  new Intl.DateTimeFormat('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: 'Asia/Bangkok',
  }).format(new Date());

export function Dashboard({ bookings, onSelectBooking }: {
  bookings: Booking[];
  onSelectBooking: (booking: Booking) => void;
}) {
  const [data,setData]=useState<DashboardReport|null>(null);
  const [error,setError]=useState('');
  const [clock,setClock]=useState(bangkokClock);
  useEffect(()=>{
    const tick=setInterval(()=>setClock(bangkokClock()),1000);
    return ()=>clearInterval(tick);
  },[]);
  useEffect(()=>{
    let active=true;
    async function refresh() {
      try {const result=await api<DashboardReport>('dashboard');if(active){setData(result);setError('');}}
      catch {if(active)setError('โหลดภาพรวมไม่สำเร็จ ระบบจะลองใหม่ใน 30 วินาที');}
    }
    void refresh();
    const timer=setInterval(refresh,30000);
    return ()=>{active=false;clearInterval(timer);};
  },[]);
  return <div className="report-page staff-dashboard">
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p role="status">กำลังโหลดภาพรวม...</p>}
    {data && <>
      <p className="dashboard-date">วันที่ {dayText(data.today)} · เวลาไทย {clock} น. (อัปเดตข้อมูลทุก 30 วินาที)</p>
      <section className="kpi-grid dashboard-kpis">
        {[
          ['ห้องพร้อมขายทันที',data.ready+' ห้อง','พร้อมเข้าพักและไม่มีการจองคืนนี้'],
          ['Expected Arrival',data.arrivals+' ห้อง','เช็คอินแล้ว '+data.arrived+' ห้อง'],
          ['Expected Departure',data.departures+' ห้อง','เช็คเอาท์แล้ว '+data.departed+' ห้อง'],
          ['Walk-in วันนี้',data.walkIn+' ห้อง','เช็คอินจริงวันนี้'],
          ['In-House คืนนี้',data.inHouse+' ห้อง','เช็คอินแล้วและพักคืนนี้'],
          ['อัตราเข้าพักคืนนี้',numberText(data.occupancy)+'%',data.occupied+' / 30 ห้อง'],
          ['ADR วันนี้',numberText(data.financial.adr)+' บาท','ต่อห้อง-คืนที่คิดเงิน'],
          ['RevPAR วันนี้',numberText(data.financial.revpar)+' บาท','ต่อห้องทั้งหมด 30 ห้อง']
        ].map(([label,value,detail])=><article className="card kpi-card" key={label}><span className="kpi-label">{label}</span><strong className="kpi-value">{value}</strong><span className="kpi-sub">{detail}</span></article>)}
      </section>
      <div className="dashboard-panels">
      <div className="card report-details housekeeping-summary"><table><caption>สถานะห้องและแม่บ้าน ณ ตอนนี้</caption><thead><tr><th scope="col">สถานะ</th><th scope="col">Vacant · ว่าง</th><th scope="col">Occupied · มีแขก</th></tr></thead>
        <tbody>{data.summary.filter(row => Object.hasOwn(housekeepingLabels, row.status)).map(row=><tr key={row.status}><th scope="row">{housekeepingLabels[row.status]}</th><td>{row.vacant}</td><td>{row.occupied}</td></tr>)}</tbody></table></div>
      <section className="card dashboard-bookings" aria-labelledby="recent-bookings-title">
        <h2 id="recent-bookings-title">รายการจองล่าสุด</h2>
        {bookings.length === 0 ? <p className="empty-state">ยังไม่มีรายการจอง</p> : (
          <ul>
            {bookings.slice(0, 5).map((booking) => (
              <li key={booking.id}>
                <button type="button" className="room-booking-item" onClick={() => onSelectBooking(booking)}>
                  <div>
                    <strong>{booking.guest_name} · ห้อง {booking.room_number}</strong>
                    <span>{dayText(booking.reserved_from)} – {dayText(booking.reserved_until)}</span>
                  </div>
                  <span className={`room-booking-status status-${booking.status}`}>{STATUS_LABELS[booking.status]}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      </div>
      <div className="card report-details forecast-scroll" tabIndex={0} role="region" aria-label="ตารางพยากรณ์เลื่อนแนวนอนได้"><table><caption>7-Days Forecast · รวมการจองยืนยันและเช็คอินแล้ว</caption><thead><tr><th scope="col">กิจกรรม</th>{data.forecast.map(row=><th scope="col" key={row.day}>{dayText(row.day)}</th>)}</tr></thead>
        <tbody>{(['arrival','departure','inHouse','occupancy'] as const).map((key,index)=><tr key={key}><th scope="row">{['Arrival','Departure','In-House','OCC%'][index]}</th>{data.forecast.map(row=><td key={row.day}>{numberText(row[key])}{key==='occupancy'?'%':''}</td>)}</tr>)}</tbody></table></div>
    </>}
  </div>;
}
