"use client";
import {useState,useEffect,useRef,FormEvent} from "react";
import "./stock.css";


const sizes=["S","M","L","XL","XXL","XXXL","4XL","5XL"];
const types=["T-Shirt","Hoodie","Crewneck","Long Sleeve"];
const ops=["Restock","Pesan / tahan","Lepas pesanan","Jual dari pesanan","Jual langsung","Koreksi keluar"];
type Item={idr?:number|null,usd?:number|null,code:string,name:string,color:string,kind:string,qty:number[],held:number[]};
type Stock={items:Item[],log:string[]};
function prices(r:Item){
 const old=[17,30,25,20][types.indexOf(r.kind)];
 return {idr:r.idr===undefined?(old?old*10000:null):r.idr,usd:r.usd===undefined?(old??null):r.usd};
}
function display(r:Item){
 const {idr,usd}=prices(r);
 return [idr!=null?"Rp"+idr.toLocaleString("id-ID"):"",usd!=null?"$"+usd.toFixed(2):""].filter(Boolean).join(" / ")||"Harga belum diisi";
}
const sum=(a:number[])=>a.reduce((x,y)=>x+y,0);
const free=(r:Item)=>r.qty.map((n,i)=>n-r.held[i]);
function seed():Stock{
 const item=(code:string,name:string,color:string,k:number,qty:number[])=>({code,name,color,kind:types[k],qty,held:qty.map(()=>0)});
 const items=[
 item("076","Drug Free","Misty",1,[0,2,5,4,1,0,0,0]),
 item("075","Coldworld","Washed Black",0,[1,4,8,6,2,1,0,0]),
 item("074","Free Spirit","Bone",2,[0,1,0,1,0,0,0,0]),
 item("073","Static Bloom","Navy",3,[0,0,0,0,0,0,0,0]),
 item("072","Coldworld","White",0,[0,2,4,2,0,0,0,0])];
 items[0].held[3]=1;
 return {items,log:[]};
}
export function ReadyStock({demo=false,create,openCreate,closeCreate}:{demo?:boolean,create:boolean,openCreate:()=>void,closeCreate:()=>void}){
 const key=demo?"bqqt:demo:ready-stock:v1":"bqqt:browser:ready-stock:v1";
 const [db,setDb]=useState<Stock>(()=>demo?seed():{items:[],log:[]});
 const raw=useRef<string|null>(null);
 const [problem,setProblem]=useState("");
 const [error,setError]=useState("");
 const [query,search]=useState("");
 const [status,filter]=useState(0);
 const [size,fit]=useState(-1);
 const [sku,select]=useState("");
 const [slot,pick]=useState(-1);
 const [history,showLog]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null);
 const current=db.items.find(r=>r.code===sku);
 const [editing,edit]=useState(false);
 const open=create||history||!!current;
 useEffect(()=>{
  try{
   raw.current=window.localStorage.getItem(key);
   if(raw.current!==null){
    const saved:Stock=JSON.parse(raw.current);
    if(!Array.isArray(saved.log)||!saved.log.every(v=>typeof v==="string")||!saved.items.every(r=>[r.code,r.name,r.color,r.kind].every(v=>typeof v==="string")&&[r.qty,r.held].every(a=>a.length===8&&a.every(n=>Number.isSafeInteger(n)&&n>=0))&&free(r).every(n=>n>=0)))throw Error();
    setDb(saved);
   }
  }catch{setProblem("Stok lokal tidak bisa dibaca. Penyimpanan diblokir agar data lama tetap aman.")}
 },[]);
 useEffect(()=>{if(open)dialog.current?.showModal();else dialog.current?.close()},[open]);
 function close(){edit(false);select("");pick(-1);showLog(false);closeCreate();setError("")}
 function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  const fields=new FormData(e.currentTarget);
  const field=(k:string)=>String(fields.get(k)??"").trim();
  const items=structuredClone(db.items);
  let entry="";
  if(create||editing){
   const code=field("code").toUpperCase(),name=field("name"),color=field("color"),kind=field("kind");
   if(!code||!name||!color||!kind)return setError("Lengkapi data produk.");
   if(items.some(r=>r.code===code&&(!editing||r.code!==sku)))return setError("SKU sudah ada.");
   const idr=field("idr")?Number(field("idr")):null;
   const usd=field("usd")?Number(field("usd")):null;
   if((idr!==null&&(!Number.isSafeInteger(idr)||idr<0))||(usd!==null&&(!Number.isSafeInteger(Math.round(usd*100))||usd<0||Number(usd.toFixed(2))!==usd)))return setError("Cek harga IDR dan USD.");
   const details={code,name,color,kind,idr,usd};
   if(editing&&current){
    const updated={...current,...details};
    items[items.findIndex(r=>r.code===sku)]=updated;
    const describe=(r:Item)=>[r.code,r.name,r.color,r.kind,display(r)].join(" / ");
    entry="Edit produk · "+describe(current)+" → "+describe(updated);
   }else{
   const qty=sizes.map(s=>Number(field(s)));
   if(qty.some(n=>!Number.isInteger(n)||n<0||n>9999))return setError("Cek jumlah stok.");
   items.unshift({...details,qty,held:qty.map(()=>0)});
   entry=[code,name,"Stok awal",sum(qty)+" pcs",qty.map((n,i)=>n?sizes[i]+" × "+n:"").filter(Boolean).join(", ")].join(" · ");
   }
  }else{
   const r=items.find(v=>v.code===sku);
   if(!r||slot<0)return;
   const k=Number(field("op")),n=Number(field("count")),a=free(r)[slot],h=r.held[slot];
   if(!Number.isInteger(n)||n<1||n>[9999,a,h,h,a,a][k])return setError("Jumlah melebihi stok yang bisa dipakai.");
   r.qty[slot]+=[1,0,0,-1,-1,-1][k]*n;
   r.held[slot]+=[0,1,-1,-1,0,0][k]*n;
   entry=[sku,r.name,sizes[slot],ops[k],n+" pcs"].join(" · ");
  }
  const next={items,log:[new Date().toLocaleString("id-ID")+" · "+entry,...db.log]};
  try{
   if(window.localStorage.getItem(key)!==raw.current)return setError("Stok berubah di tab lain. Buka ulang menu Ready Stock.");
   const value=JSON.stringify(next);
   window.localStorage.setItem(key,value);
   raw.current=value;
  }catch{return setError("Gagal menyimpan di browser. Stok belum berubah.")}
  setDb(next);setError("");pick(-1);
  if(create||editing){search("");filter(0);fit(-1);close()}
 }
 if(problem)return <p role="alert">{problem}</p>;
 const rows=db.items.filter(r=>{
  const amount=(a:number[])=>size<0?sum(a):a[size];
  const n=amount(free(r));
  return [size<0||n>0,n>0&&n<=2,n===0,amount(r.held)>0][status]&&[r.code,r.name,r.color,r.kind].join(" ").toLowerCase().includes(query.trim().toLowerCase());
 });
 const physical=sum(db.items.map(r=>sum(r.qty))),held=sum(db.items.map(r=>sum(r.held)));
 const value=current?prices(current):null;
 return <section className="rs">
  <header><h1>Ready Stock</h1><button onClick={()=>showLog(true)}>Riwayat</button><button className="rs-save" onClick={openCreate}>+ Produk</button></header>
  <small>{demo?"Demo lokal":"Stok lokal"} · Hanya di browser ini · Tidak tersinkron ke Google Sheets</small>
  <div className="rs-stats">{["Tersedia","Dipesan","Stok fisik"].map((label,i)=><div key={label}><small>{label}</small><strong>{[physical-held,held,physical][i]}</strong> pcs</div>)}</div>
  <div className="rs-tools">{["Semua","Menipis","Habis","Dipesan"].map((s,i)=><button key={s} aria-pressed={status===i} onClick={()=>filter(i)}>{s}</button>)}
   <select aria-label="Filter ukuran" value={size} onChange={e=>fit(+e.target.value)}><option value="-1">Semua size</option>{sizes.map((s,i)=><option key={s} value={i}>{s}</option>)}</select>
   <input type="search" aria-label="Cari produk" placeholder="Cari SKU, artikel, warna…" value={query} onChange={e=>search(e.target.value)}/>
  </div>
  <div className="rs-row rs-head"><span>Artikel</span>{sizes.map(s=><span key={s}>{s}</span>)}<span>Total</span></div>
  {rows.map(r=><button className="rs-row" key={r.code} onClick={()=>{select(r.code);pick(size)}}>
   <span><b>{r.name}</b><small>{r.code} / {r.kind} / {r.color}</small><small>{display(r)}</small></span>
   {free(r).map((n,i)=><span key={i} className={i===size?"rs-selected":""}><small>{sizes[i]}</small><b className={!n?"rs-zero":n<=2?"rs-low":""}>{n||"–"}</b></span>)}
   <strong>{sum(free(r))} ›</strong>
  </button>)}
  {!rows.length&&<p>{db.items.length?"Tidak ada hasil.":"Belum ada stok. Klik + Produk untuk mulai."}</p>}
  <p>Stok tersedia per ukuran · Menipis 1–2 pcs · Penjualan hanya mengurangi stok, tanpa membuat order atau transaksi.</p>
  <dialog ref={dialog} onCancel={close} aria-label="Ready Stock">
   <header><h2>{create?"Tambah produk":editing?"Edit produk":history?"Riwayat stok":current?.name+" · "+current?.color}</h2><button onClick={close} aria-label="Tutup">×</button></header>
   {history&&(!db.log.length?<p>Belum ada perubahan.</p>:db.log.map((s,i)=><p key={i}>{s}</p>))}
   {(create||editing)&&<form onSubmit={save}>
    <label>Kode / SKU<input name="code" defaultValue={current?.code} required maxLength={24}/></label><label>Nama artikel<input name="name" defaultValue={current?.name} required maxLength={45}/></label>
    <label>Warna<input name="color" defaultValue={current?.color} required maxLength={32}/></label><label>Jenis<input name="kind" required maxLength={48} list="stock-kinds" defaultValue={current?.kind??"T-Shirt"} placeholder="Pilih atau ketik jenis baru"/><datalist id="stock-kinds">{Array.from(new Set([...types,...db.items.map(r=>r.kind)])).map(t=><option key={t} value={t}/>)}</datalist></label>
    <small>Pilih atau ketik jenis baru. Harga per pcs opsional.</small>
    <div className="rs-prices">
     <label>Harga IDR<input type="number" min="0" step="1" name="idr" defaultValue={value?.idr??""} placeholder="170000"/></label>
     <label>Harga USD<input type="number" min="0" step="0.01" name="usd" defaultValue={value?.usd??""} placeholder="17.00"/></label>
    </div>
    {create&&<div className="rs-grid">{sizes.map(s=><label key={s}>{s}<input type="number" min="0" max="9999" name={s} placeholder="0"/></label>)}</div>}
    <button className="rs-save">{editing?"Simpan produk":"Tambah produk"}</button></form>}
   {current&&!editing&&<>
    <p>{sku} / {current.kind} · {display(current)}</p>
    <button type="button" onClick={()=>{edit(true);setError("")}}>Edit produk</button>
    <div className="rs-grid">{free(current).map((n,i)=><button key={i} aria-pressed={slot===i} onClick={()=>{pick(i);setError("")}}>{sizes[i]}<small>{n} pcs</small></button>)}</div>
    {slot<0?<p>Pilih ukuran untuk kelola stok.</p>:<form key={slot} onSubmit={save}>
     <p>{sizes[slot]} · {free(current)[slot]} tersedia · {current.held[slot]} dipesan</p>
     <label>Aksi<select name="op">{ops.map((o,i)=><option key={o} value={i}>{o}</option>)}</select></label>
     <label>Jumlah<input type="number" required min="1" max="9999" name="count" defaultValue={1}/></label>
     <button className="rs-save">Simpan perubahan</button>
    </form>}
   </>}
   {error&&<p role="alert">{error}</p>}
  </dialog>
 </section>
}
