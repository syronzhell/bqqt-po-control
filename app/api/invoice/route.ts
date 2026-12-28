import {isAuthenticated} from "@/lib/auth";
import {calculate,type Input} from "@/lib/invoice";
import {renderInvoice} from "@/lib/invoice-pdf";
import {createHash} from "node:crypto";
import nodemailer from "nodemailer";

function live(){
  return process.env.NODE_ENV==="production" && process.env.INVOICE_DELIVERY==="smtp"
    && !!process.env.APPS_SCRIPT_URL && !!process.env.APPS_SCRIPT_SECRET;
}
export async function GET(){
  if(!await isAuthenticated())return new Response(null,{status:401});
  return Response.json({live:live()},{headers:{"Cache-Control":"no-store"}});
}
export async function POST(req:Request){
  if(!await isAuthenticated())return new Response(null,{status:401});
  const fail=(message:string)=>Response.json({message},{status:400});
  if(!req.headers.get("content-type")?.startsWith("application/json")||Number(req.headers.get("content-length"))>256000)return fail("Input tidak valid.");
  try{
    const {input,action,verified}=await req.json() as {input:Input,action:string,verified:boolean};
    const bill=calculate(input);
    if(!verified||!/^\S+@[^\s@]+\.[^\s@]+$/.test(bill.email)||/[<>,;\r\n]/.test(bill.email)||bill.email.split("@").length!==2)return fail("Cek email dan verifikasi pembayaran.");
    const id="BQQT-"+bill.batch+"-"+createHash("sha256").update(JSON.stringify([input.t.id,input.o.id])).digest("hex").slice(0,12).toUpperCase();
    const enabled=live();
    const pdf=await renderInvoice(bill,id,!enabled);
    const file=(bytes:Buffer,ext:string,mime:string)=>new Response(new Uint8Array(bytes),{headers:{"Content-Type":mime,"Content-Disposition":'attachment; filename="'+id+'.'+ext+'"',"Cache-Control":"no-store"}});
    if(action==="pdf")return file(pdf,"pdf","application/pdf");
    const message={to:{name:"",address:bill.email},subject:bill.subject,text:bill.text,attachments:[{filename:id+".pdf",content:pdf}]};
    if(action==="test"&&!enabled){
      const transport=nodemailer.createTransport({streamTransport:true,buffer:true,newline:"windows"});
      const draft=await transport.sendMail({...message,from:"BQQT <demo@example.invalid>"});
      if(!Buffer.isBuffer(draft.message))return fail("Email tidak tersedia."); return file(draft.message,"eml","message/rfc822");
    }
    if(action!=="smtp"||!enabled)return fail("Mode pengiriman berubah. Buka ulang invoice.");
    const {SMTP_HOST,SMTP_USER,SMTP_PASSWORD,SMTP_FROM}=process.env;
    if(!SMTP_HOST||!SMTP_USER||!SMTP_PASSWORD||!SMTP_FROM)return fail("SMTP belum dikonfigurasi.");
    const smtp=nodemailer.createTransport({host:SMTP_HOST,port:465,secure:true,auth:{user:SMTP_USER,pass:SMTP_PASSWORD}});
    await smtp.sendMail({...message,from:SMTP_FROM});
    return Response.json({id});
  }catch{
    return fail("Invoice gagal diproses. Cek data, karakter teks PDF, dan konfigurasi email sebelum mencoba lagi.");
  }
}

