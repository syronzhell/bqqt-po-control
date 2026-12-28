"use client";
import {useState,useEffect} from "react";
import {calculate,detect,prices,matchesBatch,money,type Bill} from "@/lib/invoice";
import type {Order,FinanceTransaction} from "@/lib/types";
import "./invoice.css";

export function Invoice({t,orders,close}:{t:FinanceTransaction,orders:Order[],close:()=>void}){
  const list=orders.filter(o=>matchesBatch(t,o));
  const [id,select]=useState(t.orderId||"");
  const o=list.find(o=>o.id===id);
  const [busy,setBusy]=useState(false);
  return <div className="modal-backdrop"><section className="inv" role="dialog" aria-modal="true" aria-label="Paid invoice">
    <header><strong>PAID INVOICE · {t.label}</strong><button disabled={busy} onClick={close}>Tutup</button></header>
    <p>Batch {t.batch} · {t.date} · {t.currency==="USD"?money(Math.round(t.usdGross*100),true):money(t.idrIn,false)} · {t.paymentMethod}</p>
    <label>Order terkait<select disabled={busy} value={o?.id||""} onChange={e=>select(e.target.value)}><option value="">Pilih order buyer</option>
    {list.map(a=><option key={a.id} value={a.id}>{a.name} · {a.id} · {a.email}</option>)}</select></label>
    {!list.length && <p>Order batch ini belum dimuat. Buka arsip Orders dahulu.</p>}
    {o&&<Builder key={o.id} {...{t,o,busy,setBusy}}/>}
  </section></div>
}
function Builder({t,o,busy,setBusy}:{t:FinanceTransaction,o:Order,busy:boolean,setBusy:(v:boolean)=>void}){
  const [email,setEmail]=useState(o.email||"");
  const [kinds,setKinds]=useState<string[]>(o.items.map(r=>detect(r.article)));
  const [sizes,setSizes]=useState(o.items.map(r=>r.size||""));
  const [verified,verify]=useState(false),[live,mode]=useState<boolean|null>(null);
  const [notice,show]=useState(""),[sent,setSent]=useState(false);
  const key="invoice-sent:"+JSON.stringify([t.id,o.id]);
  useEffect(()=>{fetch("/api/invoice").then(r=>r.json()).then(d=>mode(d.live)).catch(()=>show("Mode email tidak tersedia."));setSent(localStorage.getItem(key)==="1")},[key]);
  const input={t,o,kinds,sizes,email};
  let bill:Bill|undefined,warning="";
  try{bill=calculate(input)}catch(e){warning=(e as Error).message}
  const fmt=(n:number)=>money(n,t.currency==="USD");
  const ready=verified&&bill&&/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email.trim())&&live!==null&&!busy;
  async function deliver(action:string){
    if(!ready)return;
    if(action==="smtp"&&!confirm((sent?"Kirim ulang":"Kirim")+" invoice ke "+email+"?"))return;
    setBusy(true);show("");
    try{
      const res=await fetch("/api/invoice",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({input,action,verified})});
      if(!res.ok)throw Error((await res.json()).message||"Periksa sesi login.");
      if(action==="smtp"){setSent(true);show("Email diterima server SMTP.");localStorage.setItem(key,"1");return}
      const a=document.createElement("a");
      a.href=URL.createObjectURL(await res.blob());
      a.download=res.headers.get("content-disposition")?.split('"')[1]||"invoice";
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
      show(action==="test"?"File email .eml diunduh beserta PDF. Tidak ada email terkirim.":"PDF diunduh.");
    }catch(e){show((e as Error).message)}finally{setBusy(false)}
  }
  return <fieldset disabled={busy} onChangeCapture={e=>{if((e.target as Element).getAttribute("type")!=="checkbox"){verify(false);show("")}}}>
    <label>Email buyer<input type="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
    {o.items.map((r,i)=><div className="invrow" key={i}><b>{r.qty} × {r.article}</b>
      <select aria-label={"Jenis "+(i+1)} value={kinds[i]} onChange={e=>setKinds(kinds.map((v,j)=>i===j?e.target.value:v))}><option value="">Pilih jenis</option>{Object.keys(prices).map(k=><option key={k}>{k}</option>)}</select>
      <input aria-label={"Size "+(i+1)} value={sizes[i]} onChange={e=>setSizes(sizes.map((v,j)=>i===j?e.target.value:v))}/>
    </div>)}
    <small>3XL+ termasuk tambahan $1 / Rp10.000 per pcs. Perubahan di sini hanya untuk invoice.</small>
    {warning&&<p role="alert">{warning}</p>}
    {bill&&<><div className="receipt"><header><b>INVOICE</b><mark>PAID IN FULL</mark></header>
    <p>{o.name} · {email}<br/>Batch {o.batch} · {t.date} · {bill.method}</p>
    {bill.rows.map((r,i)=><div key={i}><span>{r.article} · {r.size}<br/>{r.qty} × {fmt(r.unit)}</span><b>{fmt(r.total)}</b></div>)}
    <div>Subtotal<b>{fmt(bill.subtotal)}</b></div><div>Shipping<b>{fmt(bill.shipping)}</b></div>
    {bill.fee>0 && <div>PayPal Processing Fee<b>{fmt(bill.fee)}</b></div>}
    <div className="total">AMOUNT PAID<b>{fmt(bill.paid)}</b></div><div>Balance due<b>{fmt(0)}</b></div></div>
    <details><summary>Preview email</summary><p>{bill.subject}</p><p style={{whiteSpace:"pre-line"}}>{bill.text}</p></details>
    <label><input type="checkbox" checked={verified} onChange={e=>verify(e.target.checked)}/> Saya sudah memverifikasi pembayaran. Buyer, email, dan ongkir sudah benar.</label>
    {live===false&&<p>Mode lokal · Email hanya diunduh sebagai file .eml dengan lampiran PDF.</p>}
    <footer><button disabled={!ready} onClick={()=>deliver("pdf")}>Download PDF</button>
    <button disabled={!ready} onClick={()=>deliver(live?"smtp":"test")}>{busy?"Memproses…":live?sent?"Resend Invoice":"Send Invoice":"Download test email"}</button></footer></>}
    <p role="status">{notice}</p>
  </fieldset>
}

