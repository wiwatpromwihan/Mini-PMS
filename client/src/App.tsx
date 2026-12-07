import { RoomGallery } from './RoomGallery.tsx';
import { Housekeeping, MonthlyReport } from './Operations.tsx';
import React, { useEffect, useState } from 'react';
import './style.css';

type Room = { id:number; number:string; room_type:string; nightly_rate:number; needs_cleaning:number };
const labels = {confirmed:'ยืนยันแล้ว', checked_in:'เช็คอินแล้ว', checked_out:'เช็คเอาท์แล้ว', cancelled:'ยกเลิกแล้ว'};
type Booking = { id:number; guest_name:string; contact:string|null; notes:string|null; guest_count:number;
  room_id:number; room_number:string; reserved_from:string; reserved_until:string; status:keyof typeof labels; total:number };

async function api<T>(path:string, method='GET', body?:unknown):Promise<T> {
  const response = await fetch('/api/'+path, {method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)});
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw new Error(detail.error || 'ติดต่อระบบไม่สำเร็จ กรุณาลองอีกครั้ง');
  }
  return response.json();
}

export function App() {
  const [rooms,setRooms] = useState<Room[]>([]);
  const [bookings,setBookings] = useState<Booking[]>([]);
  const [page,setPage] = useState('ค้นหาและจอง');
  const [from,setFrom] = useState('');
  const [until,setUntil] = useState('');
  const [free,setFree] = useState<Room[]|null>(null);
  const [edit,setEdit] = useState<Booking|null>(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  async function refresh() {
    const [r,b] = await Promise.all([api<Room[]>('rooms'),api<Booking[]>('bookings')]);
    setRooms(r); setBookings(b);
  }
  async function run(work:()=>Promise<void>) {
    setBusy(true); setMessage('');
    try { await work(); } catch (error) { setMessage(error instanceof Error ? error.message : 'เกิดข้อผิดพลาด'); }
    finally { setBusy(false); }
  }
  useEffect(() => { void run(refresh); }, []);
  function navigate(next:string) {
    setPage(next); setEdit(null); setFree(null); setMessage('');
  }
  function datesValid() {
    if (!from || !until || until <= from) throw new Error('วันเช็คเอาท์ต้องหลังวันเช็คอิน');
  }
  async function save(form:HTMLFormElement) {
    datesValid();
    const data = new FormData(form);
    let body;
    if (edit?.status === 'checked_in') {
      if (until <= edit.reserved_until) throw new Error('กรุณาเลือกวันออกหลังวันออกเดิม');
      body = {reserved_until:until};
    } else {
      const guest = String(data.get('guest_name') ?? '').trim();
      const count = Number(data.get('guest_count'));
      const room = Number(data.get('room_id'));
      if (!guest || !Number.isSafeInteger(count) || count < 1 || !rooms.some(r=>r.id===room))
        throw new Error('กรุณาตรวจชื่อแขก จำนวนคน และห้องที่เลือก');
      body = {guest_name:guest, guest_count:count, room_id:room, contact:data.get('contact'),
        notes:data.get('notes'), reserved_from:from, reserved_until:until};
    }
    const saved = await api<Booking>(edit ? 'bookings/'+edit.id : 'bookings', edit ? 'PATCH':'POST',body);
    navigate('รายการจอง'); await refresh(); setMessage('บันทึกการจองห้อง '+saved.room_number+' แล้ว');
  }
  async function status(b:Booking, next:keyof typeof labels) {
    if (next==='cancelled' && !window.confirm('ยกเลิกการจองของ '+b.guest_name+' หรือไม่?')) return;
    await api('bookings/'+b.id+'/status','PATCH',{status:next});
    await refresh(); setMessage('ห้อง '+b.room_number+' · '+labels[next]);
  }
  const roomSelect = React.useRef<HTMLSelectElement>(null);
  function chooseRoom(id:number) {
    if (roomSelect.current) {
      roomSelect.current.value = String(id);
      roomSelect.current.focus();
    }
  }
  const showForm = edit || (free && free.length > 0);
  return <main><header><strong>Mini PMS</strong><span>ระบบจัดการห้องพัก</span></header>
    <nav>{['ค้นหาและจอง','รายการจอง','ห้องพัก','คิวแม่บ้าน','รายงานรายเดือน'].map(p=><button key={p} disabled={busy} aria-pressed={page===p} onClick={()=>navigate(p)}>{p}</button>)}</nav>
    <p role="status">{message}</p><fieldset disabled={busy}><h1>{edit?'แก้ไขการจอง':page}</h1>
    {page==='ค้นหาและจอง' && <>
      <section><label>วันเช็คอิน<input type="date" value={from} disabled={edit?.status==='checked_in'} onChange={e=>{setFrom(e.target.value);setFree(null);}}/></label>
      <label>วันเช็คเอาท์<input type="date" value={until} onChange={e=>{setUntil(e.target.value);setFree(null);}}/></label>
      {!edit && <button onClick={()=>run(async()=>{datesValid();setFree(await api<Room[]>('bookings/availability?from='+from+'&until='+until));})}>ค้นหาห้องว่าง</button>}</section>
      {free && <p>พบห้องว่าง {free.length} ห้อง</p>}
      {!edit && <RoomGallery rooms={free ?? rooms} onChoose={free ? chooseRoom : undefined}/>}
      {showForm ? <form key={edit?.id ?? 'new'} onSubmit={e=>{e.preventDefault();const form=e.currentTarget;void run(()=>save(form));}}>
        {edit?.status==='checked_in' ? <p>ขอพักต่อสำหรับ {edit.guest_name} ห้อง {edit.room_number}</p> : <>
        <label>ห้องพัก<select ref={roomSelect} required name="room_id" defaultValue={edit?.room_id}>{(edit?rooms:free ?? []).map(r=><option key={r.id} value={r.id}>{r.number} · {r.room_type} · {r.nightly_rate} บาท/คืน</option>)}</select></label>
        <label>ชื่อแขก<input name="guest_name" required defaultValue={edit?.guest_name}/></label>
        <label>จำนวนผู้เข้าพัก<input name="guest_count" type="number" min="1" required defaultValue={edit?.guest_count ?? 1}/></label>
        <label>เบอร์โทรหรืออีเมล<input name="contact" defaultValue={edit?.contact ?? ''}/></label>
        <label>หมายเหตุ<input name="notes" defaultValue={edit?.notes ?? ''}/></label></>}
        <button>บันทึกการจอง</button></form> : null}</>}
    {page==='รายการจอง' && <>{!bookings.length && <p>ยังไม่มีรายการจอง</p>}{bookings.map(b=><article key={b.id}>
      <h2>ห้อง {b.room_number} · {b.guest_name}</h2><p>{b.reserved_from} ถึง {b.reserved_until} · {labels[b.status]} · {b.total.toLocaleString()} บาท</p>
      {['confirmed','checked_in'].includes(b.status) && <button onClick={()=>{setEdit(b);setFrom(b.reserved_from);setUntil(b.reserved_until);setPage('ค้นหาและจอง');setMessage('');}}>{b.status==='confirmed'?'แก้ไข':'ขอพักต่อ'}</button>}
      {b.status==='confirmed' && <><button onClick={()=>run(()=>status(b,'checked_in'))}>เช็คอิน</button><button onClick={()=>run(()=>status(b,'cancelled'))}>ยกเลิกการจอง</button></>}
      {b.status==='checked_in' && <button onClick={()=>run(()=>status(b,'checked_out'))}>เช็คเอาท์</button>}</article>)}</>}
    {page==='ห้องพัก' && <RoomGallery rooms={rooms}/>}
    {page==='ห้องพัก' && rooms.map(r=><details key={r.id}><summary><strong>{r.number}</strong> · {r.room_type} · {r.nightly_rate} บาท/คืน · {r.needs_cleaning?'◷ รอทำความสะอาด':bookings.some(b=>b.room_id===r.id && b.status==='checked_in')?'● มีแขกเข้าพัก':'✓ พร้อมเข้าพัก'}</summary>
      <form onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);void run(async()=>{
        await api('rooms/'+r.id,'PATCH',{number:data.get('number'),room_type:data.get('type')});await refresh();setMessage('บันทึกห้องแล้ว');
      });}}><label>เลขห้อง<input name="number" required pattern=".*\S.*" defaultValue={r.number}/></label>
      <label>ประเภท<select name="type" defaultValue={r.room_type}>{['Standard','Deluxe','Suite'].map(t=><option key={t}>{t}</option>)}</select></label><button>บันทึกห้อง</button></form></details>)}
    {page==='คิวแม่บ้าน' && <Housekeeping/>}
    {page==='รายงานรายเดือน' && <MonthlyReport/>}
    </fieldset></main>;
}
