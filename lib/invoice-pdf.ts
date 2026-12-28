import {PDFDocument,StandardFonts,rgb} from "pdf-lib";
import {money,type Bill} from "./invoice";

export async function renderInvoice(b:Bill,id:string,test:boolean){
  const doc=await PDFDocument.create(), regular=await doc.embedFont(StandardFonts.Helvetica),
    bold=await doc.embedFont(StandardFonts.HelveticaBold);
  const accent=rgb(.918,1,0), line=rgb(.85,.85,.83);
  let page=doc.addPage([595,842]),y=0;
  function text(value:string|number,x:number,top:number,size=11,strong=false,right=false,width=510){
    const f=strong?bold:regular, s=String(value).replace(/[\r\n\t]/g," ");
    const w=f.widthOfTextAtSize(s,size);
    const scale=Math.min(1,width/(w||1));
    if(scale<.56) throw Error("Teks terlalu panjang untuk PDF.");
    page.drawText(s,{x:right?x-w*scale:x,y:842-top,font:f,size:size*scale});
  }
  function bar(top:number,h=1,x=38,width=519,color=line){
    page.drawRectangle({x,y:842-top-h,width,height:h,color});
  }
  function header(){
    text("BQQT   /   BATCH "+b.batch,38,44,10,true);text(b.date,557,44,10,true,true);bar(58);
    text("INVOICE",36,121,49,true);bar(84,36,415,142,accent);text("PAID IN FULL",444,107,12,true);
    text(id,38,149,13);text("BILLED TO",38,188,9,true);text(b.name,38,211,14,true,false,305);
    text(b.email,38,230,11,false,false,305);text("PAYMENT",376,188,9,true);
    text(b.method,376,211,13,true,false,174);text(b.usd?"USD":"IDR",376,230);
    bar(256,30,38,519,rgb(.95,.95,.93));
    ["ITEM","SIZE","QTY","UNIT PRICE","TOTAL"].forEach((s,i)=>text(s,[46,286,344,444,549][i],275,9,true,i>1));
    text(test?"LOCAL TEST   /   SAMPLE ONLY":"BQQT",38,808,9,true);text(doc.getPageCount(),557,808,9,true,true);
    y=310;
  }
  const fmt=(n:number)=>money(n,b.usd);
  header();
  for(const r of b.rows){
    const lines:string[]=[];
    let current="";
    for(const ch of r.article.replace(/\s+/g," ")){
      if(regular.widthOfTextAtSize(current+ch,10)>226){lines.push(current);current="";}
      current+=ch;
    }
    lines.push(current);
    if(lines.length>28)throw Error("Nama artikel terlalu panjang.");
    if(y+lines.length*13>745){page=doc.addPage([595,842]);header();}
    text(r.kind,46,y,11,true);text(r.size,286,y,10,false,false,35);text(r.qty,344,y,10,false,true,24);
    text(fmt(r.unit),444,y,11,false,true,91);text(fmt(r.total),549,y,11,true,true,99);
    lines.forEach((l,i)=>text(l,46,y+16+i*13,10));y+=lines.length*13+11;bar(y);y+=24;
  }
  if(y>530){page=doc.addPage([595,842]);header();}
  text("Subtotal",305,y);text(fmt(b.subtotal),549,y,11,false,true);
  text("Shipping",305,y+26);text(fmt(b.shipping),549,y+26,11,false,true);
  if(b.fee){y+=26;text("PayPal Processing Fee",305,y+26);text(fmt(b.fee),549,y+26,11,false,true);}
  bar(y+45,55,38,519,accent);text("AMOUNT PAID",50,y+79,11,true);text(fmt(b.paid),545,y+81,25,true,true,330);
  text("Balance due",305,y+126);text(fmt(0),549,y+126,11,true,true);
  bar(y+150);text("Thank you for supporting BQQT.",38,y+180,16,true);
  text("Please keep this invoice for your records.",38,y+201);
  return Buffer.from(await doc.save());
}
