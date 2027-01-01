"use client";
import {useMemo,useState} from "react";
import type {Snapshot} from "@/lib/types";
import atlas from "@/lib/atlas.json";
import {breakdown,daily,destination} from "@/lib/insights";
import "./insights.css";

const day=new Intl.DateTimeFormat("id-ID",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
type Filter={field:"article"|"size",name:string};
export function Insights({data}:{data:Snapshot}){
  const [region,setRegion]=useState("");
  const [filter,setFilter]=useState<Filter|null>(null);
  const [show,setShow]=useState(false);
  const countries=useMemo(()=>{
    const counts=new Map<string,ReturnType<typeof destination>&{count:number}>();
    for(const o of data.orders){
      const c=destination(o.country);
      counts.set(c.name,{...c,count:1+(counts.get(c.name)?.count||0)});
    }
    return [...counts.values()].sort((a,b)=>b.count-a.count);
  },[data.orders]);
  const country=countries.some(c=>c.name===region)?region:"";
  const batchOrders=Number(data.batches?.find(b=>Number(b.number)===data.activeBatch)?.orders);
  const {rows,articles,sizes,selected,total}=useMemo(()=>breakdown(data.orders,country),[data.orders,country]);
  function choose(name:string){setRegion(country===name?"":name);setFilter(null);setShow(false)}
  function ranking(field:Filter["field"],values:[string,number][]){
    return <section><h2>{field==="article"?"Artikel":"Ukuran"} <small>PCS</small></h2>
      <div className="bi-ranks">{values.map(([name,n])=><button key={name} aria-pressed={filter?.field===field&&filter.name===name}
        onClick={()=>{setFilter({field,name});setShow(true)}}>
        <span>{name}</span><i><b style={{width:(100*n/Math.max(1,values[0][1]))+"%"}}/></i><strong>{n}</strong></button>)}</div>
    </section>
  }
  return <div className="bi">
    <div className="bi-heading"><h1>Destinasi</h1><span>{data.orders.length} order tercatat · {countries.filter(c=>c.lat!==null).length} negara di peta</span></div>
    {batchOrders>data.orders.length && <p>Rincian tersedia untuk {data.orders.length} dari {batchOrders} order. Peta dan statistik produk memakai rincian ini.</p>}
    <div className="bi-map">
      <div className="bi-land">
        <svg viewBox="0 0 360 146" aria-hidden="true"><path d={atlas.land} stroke="currentColor" strokeLinecap="round" strokeWidth="1.14" fill="none"/></svg>
        {countries.map(c=>c.lat!==null&&c.lon!==null&&<button key={c.name} title={c.name+" · "+c.count+" order"} aria-label={"Peta "+c.name}
          aria-pressed={country===c.name} onClick={()=>choose(c.name)}
          style={{left:(c.lon+180)/3.6+"%",top:(84-c.lat)/1.46+"%",opacity:country&&country!==c.name ? .45 : 1}}/>)}
      </div>
      <div className="bi-places">{countries.map(c=><button key={c.name} aria-pressed={country===c.name} onClick={()=>choose(c.name)}>
        <span>{c.name}{c.lat===null&&<small> · tanpa pin</small>}</span><b>{c.count}</b></button>)}
        {!countries.length&&<p>Belum ada order di batch ini.</p>}</div>
    </div>
    <div className="bi-summary"><button onClick={()=>{setFilter(null);setShow(!show||!!filter)}}>{country||"Semua destinasi"} · {selected.length} order ↗</button>
      {country&&<button onClick={()=>choose("")}>Reset ×</button>}<strong>{total} pcs</strong></div>
    {rows.length>0&&<div className="bi-split">{ranking("article",articles)}{ranking("size",sizes)}</div>}
    {show&&<section className="bi-detail"><div className="bi-heading"><h2>{filter?.name||"Rincian order"}</h2><button onClick={()=>{setShow(false);setFilter(null)}}>Tutup</button></div>
      {rows.filter(r=>!filter||r[filter.field]===filter.name).map((r,i)=><div key={i}><span>{r.buyer}<small>{r.id}</small></span><span>{r.article}</span><b>{r.size} × {r.qty}</b></div>)}
    </section>}
    <small>Termasuk PO dan Ready Stock, tanpa filter pembayaran. {rows.some(r=>!r.qty)?"Qty tidak valid tidak dihitung.":""}</small>
    <Balance data={data}/>
    <small>Peta Natural Earth · Koordinat dari mledoze/countries, ODbL 1.0</small>
  </div>
}

function Balance({data}:{data:Snapshot}){
  const [usd,setUsd]=useState(false),[days,setDays]=useState(30),[cursor,setCursor]=useState(-1);
  const {points,invalid}=useMemo(()=>daily(data.finance.transactions,days,usd),[data.finance.transactions,days,usd]);
  const format=new Intl.NumberFormat(usd?"en-US":"id-ID",{currency:usd?"USD":"IDR",style:"currency",maximumFractionDigits:usd?2:0});
  const values=points.map(p=>p.value),low=Math.min(0,...values),high=Math.max(0,...values);
  const y=(n:number)=>Math.round(18*(high-n)/(high-low||1));
  const zero=y(0),idx=cursor<0||cursor>=points.length?points.length-1:cursor;
  return <section className="bi-balance">
    <div className="bi-heading"><h2>Saldo batch {data.activeBatch}</h2><div>{[7,30,90].map(n=><button key={n} aria-pressed={days===n} onClick={()=>{setDays(n);setCursor(-1)}}>{n}D</button>)}</div></div>
    <div className="bi-heading"><button onClick={()=>setUsd(!usd)}>{usd?"USD total":"Kas IDR"} ⇄</button><small>Semua destinasi</small></div>
    {points.length?<><strong>{format.format(points[idx].value)}</strong><small>{day.format(points[idx].date)}</small>
      <div className="bi-plot" style={{gridTemplateColumns:"repeat("+days+",1fr)"}} onPointerLeave={()=>setCursor(-1)}>
        {points.map(({date,value},i)=><button key={date} aria-label={day.format(date)+" "+format.format(value)} onPointerEnter={()=>setCursor(i)} onFocus={()=>setCursor(i)} onClick={()=>setCursor(i)} onBlur={()=>setCursor(-1)}
          style={{color:i===idx?"var(--ink)":value<0?"#ec8459":"var(--bi-highlight)"}}>
          <i style={{bottom:(18-Math.max(zero,y(value)))/18*100+"%",height:(value===0?0:Math.max(1,Math.abs(zero-y(value))))/18*100+"%"}}/>
        </button>)}
      </div>
      <div className="bi-heading"><small>{day.format(points[0].date)}</small><small>{day.format(points[points.length-1].date)}</small></div></>:<p>Belum ada transaksi bertanggal valid.</p>}
    <small>Akumulasi sampai transaksi terakhir. {usd?"USD setelah fee, termasuk dana ditahan.":""} {invalid>0&&invalid+" transaksi tidak valid dilewati."}</small>
  </section>
}

