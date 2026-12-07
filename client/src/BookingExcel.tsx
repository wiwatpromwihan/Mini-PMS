import React, { useEffect, useRef, useState } from 'react';
import { api, todayBangkok } from './api.ts';
import type { ImportRow, SheetRow } from './bookingWorkbook.ts';
import type { Booking } from './types.ts';

type Result = { saved: true } | { saved: false; error: string };
type ReviewRow = SheetRow & { error: string };

const labels: Record<keyof ImportRow, string> = {
  guest_name: 'ชื่อแขก',
  room_number: 'เลขห้อง',
  reserved_from: 'วันเช็คอิน',
  reserved_until: 'วันเช็คเอาท์',
  guest_count: 'จำนวนผู้เข้าพัก',
};

function saveRows(rows: SheetRow[]) {
  return api<Result[]>('bookings/import', 'POST', {
    rows: rows.map(({ values }) => ({ ...values, guest_count: Number(values.guest_count) })),
  });
}

export function BookingExcel({ active, onUpdated }: { active: boolean; onUpdated: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [review, setReview] = useState<ReviewRow[]>([]);
  const [saved, setSaved] = useState(0);
  const picker = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const hasReview = review.length > 0;

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (hasReview && !element.open) element.showModal();
    if (!hasReview && element.open) element.close();
  }, [hasReview]);

  async function refresh() {
    try {
      await onUpdated();
    } catch {
      setError('บันทึกแล้ว แต่โหลดไทม์ไลน์ใหม่ไม่สำเร็จ กรุณารีเฟรชหน้า');
    }
  }

  async function importFile(file: File) {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      if (!/\.xlsx$/i.test(file.name) || file.size > 5 * 1024 * 1024) {
        throw new Error('กรุณาเลือกไฟล์ .xlsx ขนาดไม่เกิน 5 MB');
      }
      const { readBookings } = await import('./bookingWorkbook.ts');
      const rows = await readBookings(await file.arrayBuffer());
      const results = await saveRows(rows);
      const pending = rows.flatMap((row, index) => {
        const result = results[index];
        return result.saved ? [] : [{ ...row, error: result.error }];
      });
      const count = rows.length - pending.length;
      setSaved(count);
      setReview(pending);
      setMessage(`นำเข้าแล้ว ${count} รายการ`);
      if (count) await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'นำเข้า Excel ไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  }

  async function retry(row: ReviewRow, index: number) {
    setBusy(true);
    setError('');
    try {
      const [result] = await saveRows([row]);
      if (!result.saved) {
        setReview(current => current.map((item, i) => i === index ? { ...item, error: result.error } : item));
        return;
      }
      setReview(current => current.filter((_, i) => i !== index));
      setSaved(saved + 1);
      setMessage(`นำเข้าแล้ว ${saved + 1} รายการ`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกรายการไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  }

  async function exportFile() {
    setBusy(true);
    setError('');
    try {
      const { writeBookings } = await import('./bookingWorkbook.ts');
      const bookings = await api<Booking[]>('bookings');
      const buffer = await writeBookings(bookings);
      const url = URL.createObjectURL(new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `mini-pms-bookings-${todayBangkok()}.xlsx`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError('ส่งออก Excel ไม่สำเร็จ กรุณาลองใหม่');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="booking-excel-tools" hidden={!active} aria-label="จัดการไฟล์การจอง">
        <input ref={picker} type="file" accept=".xlsx" hidden onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void importFile(file);
        }} />
        <button type="button" className="btn-secondary" disabled={busy || hasReview} onClick={() => picker.current?.click()}>
          นำเข้าการจอง Excel
        </button>
        <button type="button" className="btn-secondary" disabled={busy} onClick={exportFile}>
          ส่งออกการจอง Excel
        </button>
        {hasReview && <button type="button" className="btn-secondary" onClick={() => {
          if (!dialog.current?.open) dialog.current?.showModal();
        }}>ตรวจแถวที่ค้าง ({review.length})</button>}
        {busy && <span role="status">กำลังประมวลผล…</span>}
        {message && <span role="status">{message}</span>}
        {error && <p className="drawer-error" role="alert">{error}</p>}
      </section>

      <dialog ref={dialog} className="modal-backdrop" aria-labelledby="excel-review-title"
        onCancel={event => { if (busy) event.preventDefault(); }}>
        <div className="modal-panel">
          <header className="modal-header">
            <h2 id="excel-review-title">ตรวจรายการนำเข้า Excel</h2>
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => dialog.current?.close()}>ปิด</button>
          </header>
          <div className="excel-review-body">
            <p>บันทึกแล้ว {saved} รายการ · รอตรวจ {review.length} แถว</p>
            {error && <p className="drawer-error" role="alert">{error}</p>}
            {review.map((row, index) => (
              <details className="card" key={`${row.sheet}:${row.line}`}>
                <summary>
                  <strong>{row.sheet} · แถว {row.line} · {row.values.guest_name || 'ไม่มีชื่อแขก'}</strong>
                  <span>{row.error}</span>
                </summary>
                <form onSubmit={event => { event.preventDefault(); void retry(row, index); }}>
                  <fieldset disabled={busy} className="excel-review-fields">
                    {Object.entries(labels).map(([field, label]) => {
                      const key = field as keyof ImportRow;
                      return <label className="field" key={key}>
                        {label}
                        <input required value={row.values[key]} onChange={event => {
                          const value = event.target.value;
                          setReview(current => current.map((item, i) => i === index
                            ? { ...item, values: { ...item.values, [key]: value } }
                            : item));
                        }} />
                      </label>;
                    })}
                    <button className="btn-primary" type="submit">ยืนยันแถวนี้</button>
                    <button className="btn-secondary" type="button" onClick={() => {
                      setReview(current => current.filter((_, i) => i !== index));
                    }}>ข้ามแถวนี้</button>
                  </fieldset>
                </form>
              </details>
            ))}
          </div>
        </div>
      </dialog>
    </>
  );
}
