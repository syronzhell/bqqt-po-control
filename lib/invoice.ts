import type { FinanceTransaction, Order } from "./types";

export const prices = {"T-Shirt":17, Hoodie:30, Crewneck:25, "Long Sleeve":20};
export type Kind = keyof typeof prices;
export function detect(article:string): Kind | "" {
  const patterns = [/\b(t[\s-]*shirts?|tees?|kaos)\b/i, /\bhoodies?\b/i,
    /\bcr(?:e)?w[\s-]*necks?\b/i, /\blong[\s-]*sleeves?\b/i];
  const matches = (Object.keys(prices) as Kind[]).filter((_,i)=>patterns[i].test(article));
  return matches.length===1 ? matches[0] : "";
}
export function eligible(t:FinanceTransaction){
  return /^pendapatan( kaos)?$/i.test(t.type.trim()) && !t.usdOut && !t.idrOut &&
    (t.currency==="USD" ? t.usdGross>0 : t.currency==="IDR" && t.idrIn>0);
}
export function matchesBatch(t:FinanceTransaction,o:Order){
  return Number(t.batch)===0 ? o.batch>=1 && o.batch<=3 : Number(t.batch)===Number(o.batch);
}
export type Input = {t:FinanceTransaction,o:Order,kinds:string[],sizes:string[],email:string};
export function money(n:number,usd:boolean){
  return usd ? "$"+(n/100).toFixed(2) : "Rp"+n.toLocaleString("en-US");
}
export function calculate({t,o,kinds,sizes,email}:Input){
  if(!eligible(t)||!matchesBatch(t,o)||!t.id||!o.id||!o.name.trim()||!o.items.length)
    throw Error("Periksa transaksi dan order yang dipilih.");
  const usd=t.currency==="USD";
  const raw=usd?t.usdGross*100:t.idrIn, paid=Math.round(raw);
  if(!Number.isSafeInteger(paid)||Math.abs(raw-paid)>0.00001) throw Error("Periksa nominal pembayaran.");
  const rows=o.items.map(({article,qty},i)=>{
    const kind=kinds[i] as Kind;
    if(!Object.hasOwn(prices,kind)) throw Error("Pilih jenis untuk semua artikel.");
    const size=sizes[i].trim().toUpperCase().replace(/\s/g,"");
    if(!/^(X*S|M|X*L|[1-9]\d?XL)$/.test(size)) throw Error("Cek ukuran artikel "+(i+1)+".");
    if(!Number.isSafeInteger(qty)||qty<1||!article.trim()) throw Error("Periksa artikel dan qty.");
    const extra=/^X{3,}L$/.test(size)||parseInt(size)>=3;
    const unit=(prices[kind]+Number(extra))*(usd?100:10000);
    return {article,kind,size,qty,unit,total:unit*qty};
  });
  const subtotal=rows.reduce((n,r)=>n+r.total,0);
  const rawFee=usd && t.paymentMethod?.trim().toLowerCase()==="paypal" ? Number(t.fee??0)*100 : 0;
  const fee=Math.round(rawFee);
  if(!Number.isSafeInteger(fee)||rawFee<0||Math.abs(rawFee-fee)>0.00001) throw Error("Periksa nominal fee PayPal.");
  if(!Number.isSafeInteger(subtotal)||subtotal+fee>paid) throw Error("Pembayaran kurang dari produk dan biaya "+money(subtotal+fee,usd)+". Periksa order sebelum kirim.");
  return {rows,usd,subtotal,paid,fee,shipping:paid-subtotal-fee,email:email.trim(),name:o.name,date:t.date,
    method:t.paymentMethod==="Tunai"?"Cash":t.paymentMethod||"Manual",batch:o.batch,
    subject:"BQQT | Payment confirmed - Batch "+o.batch,
    text:"Hi "+o.name+",\n\nWe've received your payment of "+money(paid,usd)+" for Batch "+o.batch+". Your order is confirmed.\n\nYour paid invoice is attached. Please keep it for your records.\n\nThank you for supporting BQQT!"};
}
export type Bill=ReturnType<typeof calculate>;
