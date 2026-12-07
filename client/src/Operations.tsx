import React, { useEffect, useState } from 'react';

type Report = {month:string; occupied:number; capacity:number; occupancy:number; revenue:number};
type Task = {id:number; number:string};

async function request<T>(path:string, method='GET'):Promise<T> {
  const response = await fetch('/api/'+path,{method});
  if (!response.ok) throw new Error('โหลดหรือบันทึกข้อมูลไม่สำเร็จ กรุณาลองอีกครั้ง');
  return response.json();
}

export function Housekeeping() {
  const [tasks,setTasks] = useState<Task[]|null>(null);
  const [message,setMessage] = useState('');
  useEffect(()=>{
    let active=true;
    async function refresh() {
      try {
        const rows = await request<Task[]>('housekeeping');
        if (active) { setTasks(rows); setMessage(''); }
      } catch { if (active) setMessage('โหลดคิวไม่สำเร็จ ระบบจะลองใหม่'); }
    }
    void refresh();
    const timer=setInterval(refresh,5000);
    return ()=>{active=false;clearInterval(timer);};
  },[]);
  async function ready(id:number) {
    try {
      await request('housekeeping/'+id+'/ready','POST');
      setTasks(rows=>rows?.filter(row=>row.id!==id) ?? null);
      setMessage('บันทึกห้องพร้อมแล้ว');
    } catch {setMessage('บันทึกไม่ได้ กรุณาตรวจคิวอีกครั้ง');}
  }
  return <><p role="status">{message}</p>{tasks===null ? 'กำลังโหลดคิว' : tasks.length===0 ? 'ไม่มีห้องรอทำความสะอาด' :
    tasks.map(room=><article key={room.id}><h2>ห้อง {room.number}</h2><p>◷ รอทำความสะอาด</p>
      <button onClick={()=>ready(room.id)}>✓ พร้อมเข้าพัก</button></article>)}</>;
}

export function MonthlyReport() {
  const [month,setMonth] = useState(new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok'}).format(new Date()).slice(0,7));
  const [report,setReport] = useState<Report|null>(null);
  const [error,setError] = useState('');
  useEffect(()=>{
    let active=true;
    setReport(null);setError('');
    if (month) request<Report>('reports/monthly?month='+month)
      .then(data=>{if(active)setReport(data);}).catch(()=>{if(active)setError('โหลดรายงานไม่สำเร็จ');});
    return ()=>{active=false;};
  },[month]);
  return <><label>เดือนที่รายงาน<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label>
    <p role="status">{error}</p>{report && <section><article><h2>อัตราการเข้าพัก {report.occupancy.toFixed(2)}%</h2>
    <p>{report.occupied} จาก {report.capacity} ห้อง-คืน</p></article>
    <article><h2>รายได้ค่าห้อง {report.revenue.toLocaleString()} บาท</h2><p>ยอดค่าห้องที่เรียกเก็บตามคืน</p></article></section>}</>;
}
