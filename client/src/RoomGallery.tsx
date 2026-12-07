import React from 'react';

const categories = [
  {name:'Suite', description:'ห้องสวีทพร้อมชุดโซฟาปลายเตียง'},
  {name:'Deluxe', description:'ห้องดีลักซ์ที่มีผนังหัวเตียงสีเขียว'},
  {name:'Standard', description:'ห้องมาตรฐานพร้อมหัวเตียงไม้และโต๊ะริมหน้าต่าง'},
];

type GalleryRoom = { id:number; number:string; room_type:string; nightly_rate:number };

export function RoomGallery({rooms, onChoose}: {
  rooms:GalleryRoom[];
  onChoose?:(id:number)=>void;
}) {
  return <div className="room-gallery">{categories.map(category=>{
    const group = rooms.filter(room=>room.room_type===category.name);
    if (!group.length) return null;
    const rates = [...new Set(group.map(room=>room.nightly_rate))].sort((a,b)=>a-b);
    return <article className="room-category" key={category.name}>
      <img src={'/rooms/'+category.name+'.webp'} alt={category.description} width="1000" height="562"/>
      <div className="room-caption"><h2 lang="en">{category.name}</h2>
        <span>{rates.map(rate=>rate.toLocaleString('th-TH')).join(' / ')} บาท/คืน</span></div>
      {onChoose && <div className="room-choices">{group.map(room=>
        <button type="button" key={room.id} onClick={()=>onChoose(room.id)} aria-label={'เลือกห้อง '+room.number}>{room.number}</button>
      )}</div>}
    </article>;
  })}</div>;
}
