import React, { useRef, useState } from 'react';

const locale = 'th-TH-u-ca-gregory';
const dateLabel = new Intl.DateTimeFormat(locale, {weekday:'short', day:'numeric', month:'short', year:'numeric', timeZone:'UTC'});
const monthLabel = new Intl.DateTimeFormat(locale, {month:'long', year:'numeric', timeZone:'UTC'});
const iso = (date:Date) => date.toISOString().slice(0,10);
function monthDate(month:string, offset:number, day=1) {
  const date = new Date(month+'-01T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth()+offset, day);
  return date;
}

type Props = {from:string; until:string; extendAfter?:string; onChange:(from:string,until:string)=>void};

export function StayDates({from,until,extendAfter,onChange}:Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [start,setStart] = useState('');
  const [end,setEnd] = useState('');
  const [choosingEnd,setChoosingEnd] = useState(false);
  const [month,setMonth] = useState('');
  function open(forEnd:boolean) {
    const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok'}).format(new Date());
    setStart(from); setEnd(until); setChoosingEnd(Boolean(from && forEnd));
    setMonth(((forEnd && until) || from || today).slice(0,7));
    dialog.current?.showModal();
  }
  function select(day:string) {
    if (choosingEnd) setEnd(day);
    else {setStart(day);setEnd('');setChoosingEnd(true);}
  }
  return <div className="stay-dates">
    <button type="button" disabled={!!extendAfter} onClick={()=>open(false)}>วันเช็คอิน<strong>{from?dateLabel.format(new Date(from)):'เลือกวันเข้า'}</strong></button>
    <button type="button" onClick={()=>open(true)}>วันเช็คเอาท์<strong>{until?dateLabel.format(new Date(until)):'เลือกวันออก'}</strong></button>
    <dialog ref={dialog} className="calendar" aria-label="เลือกช่วงเข้าพัก">
      {!extendAfter && <div className="date-choice"><button type="button" aria-pressed={!choosingEnd} onClick={()=>setChoosingEnd(false)}>วันเช็คอิน</button><button type="button" aria-pressed={choosingEnd} onClick={()=>setChoosingEnd(true)}>วันเช็คเอาท์</button></div>}
      <h2 aria-live="polite">{choosingEnd?'เลือกวันเช็คเอาท์':'เลือกวันเช็คอิน'}</h2>
      <div className="month-nav"><button onClick={()=>setMonth(iso(monthDate(month,-1)).slice(0,7))}>เดือนก่อน</button>
        <button onClick={()=>setMonth(iso(monthDate(month,1)).slice(0,7))}>เดือนถัดไป</button></div>
      <div className="month-pair">{month && [0,1].map(offset=>{
        const first = monthDate(month,offset);
        const days = monthDate(month,offset+1,0).getUTCDate();
        return <div key={offset}><h3>{monthLabel.format(first)}</h3><div className="days">
          {['จ','อ','พ','พฤ','ศ','ส','อา'].map(d=><small key={d}>{d}</small>)}
          {Array.from({length:days},(_,i)=>{
            const date=monthDate(month,offset,i+1);
            const day=iso(date);
            return <button key={day} aria-label={dateLabel.format(date)} aria-pressed={day===start || day===end}
              className={day>start && day<end?'in-range':''}
              style={i===0?{gridColumnStart:(first.getUTCDay()+6)%7+1}:undefined}
              disabled={choosingEnd && day<=(extendAfter || start)} onClick={()=>select(day)}>{i+1}</button>;
          })}</div></div>;
      })}</div>
      <footer><span aria-live="polite">{start && end && (Date.parse(end)-Date.parse(start))/86400000+' คืน'}</span>
        <button onClick={()=>dialog.current?.close()}>ยกเลิก</button>
        <button disabled={!start || end<=start || (!!extendAfter && end<=extendAfter)} onClick={()=>{onChange(start,end);dialog.current?.close();}}>ยืนยันวันที่</button></footer>
    </dialog></div>;
}
