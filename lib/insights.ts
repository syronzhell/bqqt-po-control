import type {FinanceTransaction,Order} from "./types";
import atlas from "./atlas.json";

const key=(s:string)=>s.trim().toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f.]/g,"").replace(/\s+/g," ");
const locations=new Map<string,typeof atlas.locations[number]>();
for(const c of atlas.locations) for(const s of [c.name,...c.aliases]) locations.set(key(s),c);
export function destination(country:string){
  const raw=(country||"").trim();
  const aliases:Record<string,string>={uk:"GB",amerika:"US",korea:"KR",indo:"ID",england:"GB",scotland:"GB"};
  const code=key(raw);
  const c=locations.get(Object.hasOwn(aliases,code)?key(aliases[code]):code);
  return c||{name:raw||"Tanpa negara",lat:null,lon:null};
}
export function breakdown(orders:Order[],country:string){
  const selected=orders.filter(o=>!country||destination(o.country).name===country);
  const rows=selected.flatMap(o=>(o.items?.length?o.items:[o]).map(i=>({
    id:o.id,buyer:o.name,article:i.article?.trim()||"Tanpa artikel",
    size:(i.size||"").trim().toUpperCase().replace(/^X{3,}L$/,s=>(s.length-1)+"XL")||"Lainnya",
    qty:Number.isSafeInteger(Number(i.qty))&&Number(i.qty)>0?Number(i.qty):0
  })));
  function tally(field:"size"|"article"){
    const counts=new Map<string,number>();
    rows.forEach(r=>counts.set(r[field],(counts.get(r[field])||0)+r.qty));
    return [...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
  }
  return {selected,rows,articles:tally("article"),sizes:tally("size"),total:rows.reduce((n,r)=>n+r.qty,0)};
}

// End each window on the last recorded date. Carry earlier movements forward.
export function daily(tx:FinanceTransaction[],days:number,usd:boolean){
  const movements=new Map<number,number>();
  let invalid=0,last=-Infinity;
  for(const t of tx){
    const s=String(t.date).trim().slice(0,10),d=Date.parse(s+"T00:00:00Z");
    if(!Number.isFinite(d)||new Date(d).toISOString().slice(0,10)!==s){invalid++;continue}
    const change=usd?(Number(t.usdGross||0)-Number(t.fee||0)-Number(t.usdOut||0))*100:Number(t.idrIn||0)-Number(t.idrOut||0);
    if(!Number.isFinite(change)){invalid++;continue}
    last=Math.max(last,d);
    movements.set(d,(movements.get(d)||0)+Math.round(change));
  }
  const points:{date:number,value:number}[]=[];
  if(!movements.size)return {points,invalid};
  const start=last-(days-1)*86400000;
  let balance=0;
  for(const [d,v] of movements)if(d<start)balance+=v;
  for(let d=start;d<=last;d+=86400000){
    balance+=movements.get(d)||0;
    points.push({date:d,value:balance/(usd?100:1)});
  }
  return {points,invalid};
}
