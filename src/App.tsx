import React, { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import type { Session } from "@supabase/supabase-js";
import { Activity, AlertTriangle, Camera, CheckCircle2, ClipboardCheck, Cloud, LayoutDashboard, Plus, RefreshCw, ShieldCheck, Smartphone, Wifi, WifiOff, FolderTree, Trash2, Eraser, Printer, Clock3, UserRound, CalendarDays, XCircle } from "lucide-react";
import { getInspectionsLocal, saveInspectionLocal } from "./db";
import { SEED_ITEMS, type CheckStatus, type Inspection, type InspectionItem } from "./types";
import { supabase } from "./supabase";

const ROLE_LABELS: Record<string,string> = { admin:"Yönetici", inspector:"İSG Uzmanı", site_chief:"Şantiye Şefi", viewer:"Görüntüleyici" };
const canPerformInspection = (role:string) => role === "admin" || role === "inspector" || role === "site_chief";

type FindingCategory = { id: string; name: string; children: { id: string; name: string }[] };
const CATEGORY_KEY = "emi-isg-finding-categories-v1";
const DEFAULT_CATEGORIES: FindingCategory[] = [
 {id:"kkd",name:"Kişisel Koruyucu Donanımlar (KKD)",children:[{id:"kkd-baret",name:"Baret eksikliği"},{id:"kkd-cene",name:"Çene bağı kullanılmaması"},{id:"kkd-eldiven",name:"İzole eldiven eksikliği"},{id:"kkd-ayakkabi",name:"İş ayakkabısı uygunsuzluğu"}]},
 {id:"elektrik",name:"Elektriksel Güvenlik",children:[{id:"elektrik-dedektor",name:"AG/OG dedektör eksikliği"},{id:"elektrik-toprak",name:"Topraklama ekipmanı uygunsuzluğu"},{id:"elektrik-kilitleme",name:"Enerji kesme ve kilitleme eksikliği"},{id:"elektrik-mesafe",name:"Yaklaşma mesafesi ihlali"}]},
 {id:"arac",name:"Araç ve İş Makinesi Güvenliği",children:[{id:"arac-gunluk",name:"Günlük araç kontrol formu eksikliği"},{id:"arac-sepet",name:"Sepetli araç kontrol uygunsuzluğu"},{id:"arac-vinc",name:"Mobil vinç güvenlik uygunsuzluğu"}]}
];
const blankItems = (): InspectionItem[] => SEED_ITEMS.map(x => ({ ...x, status: "pending", note: "" }));
const newId = () => `ISG-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
const htmlEscape = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]!));

// Compress only newly selected photos; existing saved images remain untouched.
async function compressNewPhoto(file: File): Promise<string> {
 if (!file.type.startsWith("image/") || file.type === "image/svg+xml" || file.size <= 500 * 1024) {
  return await new Promise((resolve, reject) => {
   const reader = new FileReader();
   reader.onload = () => resolve(String(reader.result));
   reader.onerror = () => reject(new Error("Fotoğraf okunamadı."));
   reader.readAsDataURL(file);
  });
 }
 let bitmap: ImageBitmap | null = null;
 try {
  bitmap = await createImageBitmap(file);
  const maxEdge = 1600;
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Fotoğraf işlenemedi.");
  // White background avoids black/transparent areas when converting PNG photos to JPEG.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((resolve, reject) => {
   canvas.toBlob(value => value ? resolve(value) : reject(new Error("Fotoğraf sıkıştırılamadı.")), "image/jpeg", 0.78);
  });
  return await new Promise((resolve, reject) => {
   const reader = new FileReader();
   reader.onload = () => resolve(String(reader.result));
   reader.onerror = () => reject(new Error("Sıkıştırılmış fotoğraf okunamadı."));
   reader.readAsDataURL(blob);
  });
 } catch {
  // If the browser cannot decode/encode a particular image, keep the original usable.
  return await new Promise((resolve, reject) => {
   const reader = new FileReader();
   reader.onload = () => resolve(String(reader.result));
   reader.onerror = () => reject(new Error("Fotoğraf okunamadı."));
   reader.readAsDataURL(file);
  });
 } finally {
  bitmap?.close();
 }
}
function printInspection(record: Inspection) {
 const statusLabel = (s: CheckStatus) => s === "compliant" ? "Uygun" : s === "non_compliant" ? "Uygun Değil" : s === "not_applicable" ? "Kapsam Dışı" : "—";
 const mark = (s: CheckStatus, expected: CheckStatus, color: string) => `<span class="mark-box ${s === expected ? "selected" : ""}" style="--mark-color:${color}">${s === expected ? "✓" : ""}</span>`;
 const groups = Array.from(new Set(record.items.map(i => i.category)));
 const rows = groups.map(group => {
   const groupItems = record.items.filter(i => i.category === group);
   return `<tr class="group-row"><th colspan="5">${htmlEscape(group)}</th></tr>${groupItems.map(i => {
     const action = [i.findingMain ? `Uygunsuzluk: ${i.findingMain}${i.findingSub ? " → "+i.findingSub : ""}` : "", i.note ? `Açıklama / Aksiyon: ${i.note}` : "", ].filter(Boolean).join("<br>");
     return `<tr class="item-row"><td class="question">• ${htmlEscape(i.text)}</td><td class="check good">${mark(i.status,"compliant","#08752c")}</td><td class="check bad">${mark(i.status,"non_compliant","#d00000")}</td><td class="check na">${mark(i.status,"not_applicable","#1769c2")}</td><td class="action">${action || (i.status === "pending" ? "Değerlendirilmedi" : "")}</td></tr>`;
   }).join("")}`;
 }).join("");
 const photoItems = record.items.filter(i => !!i.photoDataUrl);
 const photoPages = Array.from({length: Math.ceil(photoItems.length / 4)}, (_, pageIndex) => {
   const pageItems = photoItems.slice(pageIndex * 4, pageIndex * 4 + 4);
   return `<section class="photo-page"><div class="photo-page-title">DENETİM FOTOĞRAFLARI <span>Sayfa ${pageIndex + 2}</span></div><div class="photo-grid">${pageItems.map(item => `<figure class="photo-card"><img src="${item.photoDataUrl}" alt="Denetim fotoğrafı"><figcaption><b>${htmlEscape(item.text)}</b><span>${item.status === "non_compliant" ? "Uygun Değil" : item.status === "compliant" ? "Uygun" : item.status === "not_applicable" ? "Kapsam Dışı" : "Değerlendirilmedi"}</span>${item.note ? `<p>${htmlEscape(item.note)}</p>` : ""}${item.findingMain ? `<p>Uygunsuzluk: ${htmlEscape(item.findingMain)}${item.findingSub ? " → "+htmlEscape(item.findingSub) : ""}</p>` : ""}</figcaption></figure>`).join("")}</div><div class="photo-page-footer">DI-F-774.05 · EMİ İSG DENETİM <span>Denetim No: ${htmlEscape(record.id)}</span></div></section>`;
 }).join("");
 const signature = (title:string,name:string,data?:string) => `<div class="signature"><b>${title}</b><div class="sign-name">${htmlEscape(name||"Belirtilmedi")}</div>${data?`<img src="${data}" alt="${title}">`:`<div class="empty-sign"></div>`}</div>`;
 const time = record.createdAt ? new Date(record.createdAt).toLocaleTimeString("tr-TR",{hour:"2-digit",minute:"2-digit"}) : "—";
 const doc = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${htmlEscape(record.id)} - Denetim Formu</title><style>
 @page{size:A4 portrait;margin:4mm}
 *{box-sizing:border-box}
 html,body{margin:0;padding:0}
 body{font:8.2px Arial,sans-serif;line-height:1.16;color:#111;min-height:287mm;height:auto;display:flex;flex-direction:column;overflow:visible}
 header{border:1px solid #111;background:#9db9d8;text-align:center;padding:4px 6px;margin-bottom:2px;flex:0 0 auto}
 header .brand{font-size:10px;font-weight:bold}
 header h1{font-size:9px;margin:3px 0 0;font-weight:bold}
  .meta{width:100%;border-collapse:collapse;margin-bottom:3px;table-layout:fixed;flex:0 0 auto}
   .meta td{border:1px solid #222;padding:2px 4px;min-height:16px;line-height:1.12;overflow-wrap:anywhere}
 .meta .label{background:#c4d8ed;font-weight:bold;width:18%}
 .meta .value{width:32%}
  .signatures{display:grid;grid-template-columns:1fr 1fr 1fr;gap:5px;margin:2px 0;flex:0 0 auto}
   .signature{border:1px solid #333;height:43px;padding:3px 6px;overflow:hidden;display:grid;grid-template-rows:10px 10px 1fr;align-items:center}
 .signature b{display:block;font-size:8.8px;line-height:10px;align-self:start}
 .sign-name{font-weight:bold;margin:0;font-size:8px;line-height:10px;align-self:start}
  .signature img{display:block;width:88%;height:21px;object-fit:contain;object-position:center center;justify-self:center;align-self:center;margin:0}
 .empty-sign{height:18px;width:88%;justify-self:center;align-self:center;border-bottom:1px solid #888}
  .status-legend{font-size:8px;margin:2px 0 3px;flex:0 0 auto}
 .status-legend span{margin-right:7px}
  .check-table{border-collapse:collapse;width:100%;table-layout:fixed;flex:1 1 auto;min-height:0}
   .check-table th,.check-table td{border:1px solid #222;padding:1.25px 3px;vertical-align:middle;line-height:1.14}
   .check-table thead th{background:#f4f4f4;font-weight:bold;text-align:center;padding:2.5px 2px;line-height:1.14}
  .check-table .question{width:43%;font-size:8.2px;overflow-wrap:break-word;word-break:normal}
 .check-table .check{width:6.5%;text-align:center;font-size:14px;font-weight:bold;white-space:nowrap}
  .check-table .action{width:37.5%;font-size:7.4px;white-space:normal;overflow-wrap:break-word;word-break:normal}
 .check-table .check{font-family:Arial,sans-serif}.check-table .scope-heading{font-size:11px;white-space:normal;overflow-wrap:normal;word-break:keep-all;padding-left:1px;padding-right:1px}.mark-box{display:inline-flex;width:9px;height:9px;border:1px solid #555;border-radius:1px;align-items:center;justify-content:center;font-size:9px;line-height:8px;font-weight:bold;color:var(--mark-color);vertical-align:middle}.mark-box.selected{border-color:var(--mark-color);}
   .group-row th{text-align:left;background:#e7edf3;font-size:8.2px;padding:1.8px 4px}
  .item-row{break-inside:avoid;page-break-inside:avoid}
   .footer{display:flex;justify-content:space-between;margin-top:4px;font-size:7px;flex:0 0 auto}
 .photo-page{break-before:page;page-break-before:always;min-height:287mm;display:flex;flex-direction:column;box-sizing:border-box;padding:2mm 0}
 .photo-page-title{font-size:13px;font-weight:bold;text-align:center;border:1px solid #222;background:#9db9d8;padding:9px;margin-bottom:8mm}
 .photo-page-title span{float:right;font-size:9px;font-weight:normal}
 .photo-grid{display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:7mm;flex:1;min-height:0}
 .photo-card{border:1px solid #555;margin:0;padding:4mm;display:flex;flex-direction:column;min-height:0;break-inside:avoid;page-break-inside:avoid}
 .photo-card img{width:100%;height:88mm;object-fit:contain;display:block}
 .photo-card figcaption{font-size:9px;line-height:1.3;margin-top:3mm;overflow-wrap:anywhere}
 .photo-card figcaption b{display:block;font-size:10px;margin-bottom:2mm}
 .photo-card figcaption span{display:inline-block;font-weight:bold;color:#333}
 .photo-card figcaption p{margin:2mm 0 0}
 .photo-page-footer{font-size:8px;border-top:1px solid #777;padding-top:2mm;margin-top:5mm;display:flex;justify-content:space-between}
 @media print{button{display:none}body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
 @media print{.meta,.signatures,.footer{break-inside:avoid;page-break-inside:avoid}.check-table{break-inside:auto;page-break-inside:auto}html,body{height:auto;min-height:287mm;max-height:none;overflow:visible}body{zoom:1}.item-row,.group-row{break-inside:avoid;page-break-inside:avoid}}
 </style></head><body>
 <header><div class="brand">EMİ GRUP BİLGİ TEKNOLOJİLERİ A.Ş.</div><h1>YÜKLENİCİ İŞ SAĞLIĞI GÜVENLİĞİ VE ÇEVRE DENETLEME FORMU</h1></header>
 <table class="meta"><tr><td class="label">Denetleyen Adı Soyadı:</td><td class="value">${htmlEscape(record.inspector||"")}${record.inspectionType === "joint" && record.coInspector ? " / " + htmlEscape(record.coInspector) : ""}</td><td class="label">Denetlenen Ad Soyad:</td><td class="value">${htmlEscape(record.auditeeName||"")}</td></tr><tr><td class="label">Denetlenen Yüklenici:</td><td>${htmlEscape(record.contractor)}</td><td class="label">Bağlı İş Birimi:</td><td>${htmlEscape(record.responsible||record.crew||"")}</td></tr><tr><td class="label">Sözleşme/PYP/Grup No:</td><td colspan="3">${htmlEscape(record.projectCode)}</td></tr><tr><td class="label">Denetleme Yapılan Lokasyon:</td><td>${htmlEscape(record.region)}</td><td class="label">Tarih / Saat:</td><td>${htmlEscape(record.inspectionDate)} / ${htmlEscape(time)}</td></tr></table>
 <div class="signatures">${record.sitePersonnel?.length?`<div style="border:1px solid #333;padding:3px;margin:2px 0"><b>Sahada Bulunan Personel:</b> ${record.sitePersonnel.map(p=>htmlEscape(p.full_name)+(p.job_title?" ("+htmlEscape(p.job_title)+")":"")).join(", ")}</div>`:""}${signature(`${record.inspectorRole||"1. Denetçi"} İmzası`,record.inspector,record.inspectorSignature)}${record.inspectionType === "joint" ? signature(`${record.coInspectorRole||"2. Denetçi"} İmzası`,record.coInspector||"",record.coInspectorSignature) : ""}${signature("Denetlenen Kişi İmzası",record.auditeeName||"",record.auditeeSignature)}</div>
 <div class="status-legend"><span style="color:#08752c">✓ Uygun</span><span style="color:#d00000">✓ Uygun Değil</span><span style="color:#1769c2">✓ Kapsam Dışı</span></div>
 <table class="check-table"><colgroup><col style="width:38%"><col style="width:8%"><col style="width:8%"><col style="width:12%"><col style="width:34%"></colgroup><thead><tr><th class="question">Konu Başlıkları</th><th class="check">Uygun</th><th class="check">Uygun<br>Değil</th><th class="check scope-heading">Kapsam<br>Dışı</th><th class="action">Acil Alınması İstenen Aksiyonlar / Geliştirilmesi Teklif Edilen Aksiyonlar / Olumlu ve Örnek Uygulamalar</th></tr></thead><tbody>${rows}</tbody></table>
 <div class="footer"><span>DI-F-774.05 · EMİ İSG DENETİM</span><span>Hizmete Özel</span><span>Denetim No: ${htmlEscape(record.id)}</span></div>
 ${photoPages}
 <script>window.onload=()=>setTimeout(()=>window.print(),500)</script></body></html>`;
 const w=window.open("","_blank"); if(!w){alert("PDF raporu için açılır pencereye izin verin.");return;} w.document.open();w.document.write(doc);w.document.close();
}
function SignaturePad({title,onChange}:{title:string;onChange:(value:string)=>void}) {
 const canvasRef=useRef<HTMLCanvasElement>(null); const drawing=useRef(false); const [hasInk,setHasInk]=useState(false);
 const point=(e:React.PointerEvent<HTMLCanvasElement>)=>{const c=canvasRef.current!;const r=c.getBoundingClientRect();return {x:(e.clientX-r.left)*c.width/r.width,y:(e.clientY-r.top)*c.height/r.height};};
 const start=(e:React.PointerEvent<HTMLCanvasElement>)=>{const c=canvasRef.current!;c.setPointerCapture(e.pointerId);const p=point(e);const ctx=c.getContext("2d")!;ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineWidth=3;ctx.lineCap="round";ctx.lineJoin="round";drawing.current=true;};
 const move=(e:React.PointerEvent<HTMLCanvasElement>)=>{if(!drawing.current)return;const p=point(e);const ctx=canvasRef.current!.getContext("2d")!;ctx.lineTo(p.x,p.y);ctx.stroke();setHasInk(true);};
 const end=()=>{if(!drawing.current)return;drawing.current=false;const c=canvasRef.current!;onChange(c.toDataURL("image/png"));};
 const clear=()=>{const c=canvasRef.current!;c.getContext("2d")!.clearRect(0,0,c.width,c.height);setHasInk(false);onChange("");};
 return <div className="signature-box"><div className="signature-head"><strong>{title}</strong><button type="button" className="secondary" onClick={clear}><Eraser size={14}/> Temizle</button></div><canvas ref={canvasRef} width={720} height={190} onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} aria-label={`${title} imza alanı`}/><small>{hasInk?"İmza alındı":"Parmağınızla veya fareyle imzalayın"}</small></div>;
}
export default function App() {
 const [tab,setTab]=useState<"dashboard"|"new"|"followup"|"categories"|"detail"|"users"|"personnel">("dashboard");
 const [selectedRecord,setSelectedRecord]=useState<Inspection|null>(null);
 const [online,setOnline]=useState(navigator.onLine); const [syncBusy,setSyncBusy]=useState(false); const [records,setRecords]=useState<Inspection[]>([]);
 const [localRecordsReady,setLocalRecordsReady]=useState(false);
 const autoSyncUserRef=useRef<string|null>(null);
 const [projectCode,setProjectCode]=useState("26.0178.TES.19"); const [region,setRegion]=useState("Kozan"); const [contractor,setContractor]=useState("Soner Grup Enerji"); const [inspector,setInspector]=useState(""); const [inspectorId,setInspectorId]=useState(""); const [inspectionType,setInspectionType]=useState<"individual"|"joint">("individual"); const [coInspectorId,setCoInspectorId]=useState(""); const [coInspector,setCoInspector]=useState(""); const [sitePersonnel,setSitePersonnel]=useState<{id?:string;full_name:string;job_title?:string}[]>([]); const [personnelRows,setPersonnelRows]=useState<{id:string;contractor_name:string;full_name:string;job_title:string;active:boolean}[]>(()=>{try{return JSON.parse(localStorage.getItem("emi-isg-personnel-v1")||"[]")}catch{return []}}); const [personnelName,setPersonnelName]=useState(""); const [personnelTitle,setPersonnelTitle]=useState(""); const [personnelBusy,setPersonnelBusy]=useState(false); const [eligibleUsers,setEligibleUsers]=useState<{id:string;full_name:string;role:string;active:boolean}[]>(()=>{try{return JSON.parse(localStorage.getItem("emi-isg-eligible-users-v1")||"[]")}catch{return []}}); const [crew,setCrew]=useState(""); const [inspectionDate,setInspectionDate]=useState(new Date().toISOString().slice(0,10));
 const [items,setItems]=useState<InspectionItem[]>(blankItems()); const [responsible,setResponsible]=useState(""); const [dueDate,setDueDate]=useState(""); const [findingDescription,setFindingDescription]=useState(""); const [message,setMessage]=useState("");
const [inspectorSignature,setInspectorSignature]=useState(""); const [coInspectorSignature,setCoInspectorSignature]=useState(""); const [auditeeSignature,setAuditeeSignature]=useState(""); const [auditeeName,setAuditeeName]=useState("");
 const [categories,setCategories]=useState<FindingCategory[]>(()=>{try{return JSON.parse(localStorage.getItem(CATEGORY_KEY)||"null")||DEFAULT_CATEGORIES}catch{return DEFAULT_CATEGORIES}});
 const [mainDraft,setMainDraft]=useState(""); const [subDrafts,setSubDrafts]=useState<Record<string,string>>({});
 const [followSearch,setFollowSearch]=useState(""); const [followStatus,setFollowStatus]=useState("all"); const [followDistrict,setFollowDistrict]=useState("all");
 const [session,setSession]=useState<Session|null>(null);
 const [authLoading,setAuthLoading]=useState(true);
 const [authEmail,setAuthEmail]=useState("");
 const [authPassword,setAuthPassword]=useState("");
 const [authBusy,setAuthBusy]=useState(false);
 const [authError,setAuthError]=useState("");
 const [profile,setProfile]=useState<{full_name:string;role:string;active:boolean}|null>(null);
 const [profileLoading,setProfileLoading]=useState(false);
 const profileRequestRef=useRef<{userId:string;promise:Promise<void>}|null>(null);
 const profileLoadedAtRef=useRef<Record<string,number>>({});
 const refreshSessionInFlightRef=useRef<Promise<void>|null>(null);
 const [userRows,setUserRows]=useState<{id:string;full_name:string;role:string;active:boolean;email?:string}[]>([]);
 const [userName,setUserName]=useState(""); const [userEmail,setUserEmail]=useState(""); const [userRole,setUserRole]=useState("inspector"); const [userBusy,setUserBusy]=useState(false);
 const [authNotice,setAuthNotice]=useState("");
 const [offlineCredential,setOfflineCredential]=useState<any>(()=>{try{return JSON.parse(localStorage.getItem("emi-isg-offline-access-v1")||"null")}catch{return null}});
 const [offlineUnlocked,setOfflineUnlocked]=useState(false);
 const [offlinePin,setOfflinePin]=useState("");
 const [offlinePinSetup,setOfflinePinSetup]=useState("");
 const [offlinePinConfirm,setOfflinePinConfirm]=useState("");
 const [showOfflineSetup,setShowOfflineSetup]=useState(false);
 const [passwordRecovery,setPasswordRecovery]=useState(false);
 const [newPassword,setNewPassword]=useState("");
 const [confirmNewPassword,setConfirmNewPassword]=useState("");
 const PROFILE_CACHE_PREFIX = "emi-isg-profile-cache-v1:";
 const PROFILE_CACHE_MAX_AGE = 12 * 60 * 60 * 1000;
 const PROFILE_RECHECK_MS = 5 * 60 * 1000;

 async function loadProfile(userId:string,force=false){
   if(!supabase)return;
   const cachedRaw=localStorage.getItem(PROFILE_CACHE_PREFIX+userId);
   let cached:{profile:{full_name:string;role:string;active:boolean};savedAt:number}|null=null;
   try { cached=cachedRaw?JSON.parse(cachedRaw):null; } catch { cached=null; }
   const cacheIsValid=!!cached && cached.profile?.active===true &&
     typeof cached.savedAt==="number" && Date.now()-cached.savedAt<=PROFILE_CACHE_MAX_AGE;
   // Restore cached profile immediately on tab return, before any network work.
   if(cacheIsValid && cached){
     setProfile(cached.profile);
     setAuthError("");
     if(!navigator.onLine)setMessage("Çevrimdışı mod: Son doğrulanan hesap bilgileri kullanılıyor. Sunucu gerektiren işlemler bağlantı gelene kadar kullanılamaz.");
     if(!force && Date.now()-cached.savedAt<PROFILE_RECHECK_MS){setProfileLoading(false);return;}
   }
   if(!navigator.onLine){setProfileLoading(false);return;}
   const inFlight=profileRequestRef.current;
   if(inFlight?.userId===userId){await inFlight.promise;return;}
   const lastAttempt=profileLoadedAtRef.current[userId]||0;
   if(!force && Date.now()-lastAttempt<PROFILE_RECHECK_MS){setProfileLoading(false);return;}
   // Throttle failed attempts too, preventing repeated requests after offline resumes.
   profileLoadedAtRef.current[userId]=Date.now();
   setProfileLoading(false);
   const request=(async()=>{
    try {
     const {data,error}=await supabase.from("profiles").select("full_name,role,active").eq("id",userId).maybeSingle();
     if(error)throw error;
     profileLoadedAtRef.current[userId]=Date.now();
     if(!data){setAuthError("Kullanıcı profili bulunamadı. Supabase profiles tablosunu kontrol edin.");setProfile(null);}
     else if(!data.active){localStorage.removeItem(PROFILE_CACHE_PREFIX+userId);setAuthError("Hesabınız pasif durumda. Sistem yöneticinizle görüşün.");setProfile(data);}
     else {setProfile(data);setAuthError("");setAuthNotice("");localStorage.setItem(PROFILE_CACHE_PREFIX+userId,JSON.stringify({profile:data,savedAt:Date.now()}));}
    } catch(error){
     if(cacheIsValid && cached){setProfile(cached.profile);setAuthError("");setMessage("Çevrimdışı mod: Son doğrulanan hesap bilgileri kullanılıyor. Sunucu gerektiren işlemler bağlantı gelene kadar kullanılamaz.");}
     else {setAuthError("Kullanıcı profili doğrulanamadı: "+(error instanceof Error?error.message:"Bağlantı hatası")+(cachedRaw?" Çevrimdışı profil kaydının süresi dolmuş. İnternet bağlantısı kurup yeniden deneyin.":""));}
    }
   })();
   profileRequestRef.current={userId,promise:request};
   try{await request;}finally{if(profileRequestRef.current?.promise===request)profileRequestRef.current=null;}
 }

 useEffect(()=>{
   if(!supabase){setAuthLoading(false);return;}
   const {data:{subscription}}=supabase.auth.onAuthStateChange((event,nextSession)=>{
     if(event === "PASSWORD_RECOVERY"){setPasswordRecovery(true);setAuthError("");setAuthNotice("");}
     setSession(nextSession);
     if(!nextSession){setProfile(null);setProfileLoading(false);setAuthLoading(false);profileRequestRef.current=null;return;}
     // TOKEN_REFRESHED is frequent during tab visibility changes and does not require a profile lookup.
     if(event==="INITIAL_SESSION"||event==="SIGNED_IN"||event==="USER_UPDATED"){
       window.setTimeout(()=>{void loadProfile(nextSession.user.id,event==="USER_UPDATED");},0);
     }
     setAuthLoading(false);
   });
   return()=>subscription.unsubscribe();
 },[]);
 useEffect(()=>{
   const check=()=>{if(navigator.onLine && document.visibilityState!=="hidden")void refreshSessionIfNeeded();};
   window.addEventListener("online",check);
   document.addEventListener("visibilitychange",check);
   const timer=window.setInterval(check,60000);
   return()=>{window.removeEventListener("online",check);document.removeEventListener("visibilitychange",check);window.clearInterval(timer);};
 },[]);
 async function deriveOfflinePinHash(pin:string,salt:string){
   const material=await crypto.subtle.importKey("raw",new TextEncoder().encode(pin),"PBKDF2",false,["deriveBits"]);
   const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:Uint8Array.from(atob(salt),c=>c.charCodeAt(0)),iterations:210000,hash:"SHA-256"},material,256);
   return btoa(String.fromCharCode(...new Uint8Array(bits)));
 }
 function encodeSalt(bytes:Uint8Array){return btoa(String.fromCharCode(...bytes));}
 async function saveOfflinePin(){
   if(!session||!profile?.active||!navigator.onLine){setAuthError("Çevrimdışı erişim PIN'i yalnızca internet bağlantısı varken aktif hesapla oluşturulabilir.");return;}
   if(!/^\d{6}$/.test(offlinePinSetup)){setAuthError("PIN 6 rakamdan oluşmalıdır.");return;}
   if(offlinePinSetup!==offlinePinConfirm){setAuthError("PIN ve tekrarı eşleşmiyor.");return;}
   const salt=encodeSalt(crypto.getRandomValues(new Uint8Array(16)));
   const hash=await deriveOfflinePinHash(offlinePinSetup,salt);
   const entry={version:1,email:(session.user.email||authEmail).toLowerCase(),userId:session.user.id,profile,salt,hash,savedAt:Date.now(),failedAttempts:0,lockedUntil:0};
   localStorage.setItem("emi-isg-offline-access-v1",JSON.stringify(entry));setOfflineCredential(entry);setOfflinePinSetup("");setOfflinePinConfirm("");setShowOfflineSetup(false);setAuthNotice("Bu cihaz için çevrimdışı PIN tanımlandı. PIN yalnızca bu cihazda geçerlidir.");
 }
 async function unlockOffline(event:React.FormEvent){
   event.preventDefault();setAuthError("");
   const entry=offlineCredential;
   if(!entry||entry.version!==1){setAuthError("Bu cihazda çevrimdışı erişim tanımlı değil. Önce internet varken hesabınızla giriş yapıp PIN oluşturun.");return;}
   if(Date.now()<(entry.lockedUntil||0)){setAuthError("Çok fazla hatalı deneme yapıldı. Bir süre sonra tekrar deneyin.");return;}
   if(authEmail.trim().toLowerCase()!==entry.email){setAuthError("E-posta adresi bu cihazdaki çevrimdışı hesapla eşleşmiyor.");return;}
   if(!/^\d{6}$/.test(offlinePin)){setAuthError("6 haneli PIN girin.");return;}
   const hash=await deriveOfflinePinHash(offlinePin,entry.salt);
   if(hash!==entry.hash){const attempts=(entry.failedAttempts||0)+1;const next={...entry,failedAttempts:attempts,lockedUntil:attempts>=5?Date.now()+5*60*1000:0};localStorage.setItem("emi-isg-offline-access-v1",JSON.stringify(next));setOfflineCredential(next);setOfflinePin("");setAuthError(attempts>=5?"5 hatalı deneme. Çevrimdışı giriş 5 dakika kilitlendi.":`PIN hatalı. Kalan deneme: ${5-attempts}`);return;}
   const next={...entry,failedAttempts:0,lockedUntil:0};localStorage.setItem("emi-isg-offline-access-v1",JSON.stringify(next));setOfflineCredential(next);setProfile(entry.profile);setSession(null);setOfflineUnlocked(true);setOfflinePin("");setAuthError("");setMessage("Çevrimdışı erişim: Yalnızca bu cihazdaki yerel kayıtlar kullanılabilir. Sunucu işlemleri ve yönetim işlemleri bağlantı gelene kadar kapalıdır.");
 }
 async function signIn(event:React.FormEvent){
   event.preventDefault();if(!supabase)return;
   if(!navigator.onLine){setAuthError("İnternet bağlantısı yok. Daha önce giriş yaptıysanız uygulamaya çıkış yapmadan devam edebilirsiniz. Yeni giriş için internet bağlantısı gereklidir.");return;}
   setAuthBusy(true);setAuthError("");setAuthNotice("");
   try {
     const {error}=await supabase.auth.signInWithPassword({email:authEmail.trim(),password:authPassword});
     if(error)setAuthError(error.message);
   } catch {
     setAuthError("Sunucuya bağlanılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.");
   } finally { setAuthBusy(false); }
 }
 async function requestPasswordReset(){
   if(!supabase||!authEmail.trim()){setAuthError("Parola sıfırlama bağlantısı için e-posta adresinizi yazın.");return;}
   setAuthBusy(true);setAuthError("");setAuthNotice("");
   const redirectTo=window.location.origin;
   const {error}=await supabase.auth.resetPasswordForEmail(authEmail.trim(),{redirectTo});
   if(error)setAuthError(error.message);
   else setAuthNotice("Parola sıfırlama bağlantısı e-posta adresinize gönderildi. Gelen kutunuzu ve spam klasörünü kontrol edin.");
   setAuthBusy(false);
 }
 async function updateRecoveredPassword(event:React.FormEvent){
   event.preventDefault();
   if(!supabase)return;
   setAuthError("");setAuthNotice("");
   if(newPassword.length<8){setAuthError("Yeni parola en az 8 karakter olmalıdır.");return;}
   if(newPassword!==confirmNewPassword){setAuthError("Yeni parolalar birbiriyle eşleşmiyor.");return;}
   setAuthBusy(true);
   const {error}=await supabase.auth.updateUser({password:newPassword});
   if(error){setAuthError("Parola güncellenemedi: "+error.message);setAuthBusy(false);return;}
   setPasswordRecovery(false);setNewPassword("");setConfirmNewPassword("");setAuthPassword("");
   await supabase.auth.signOut();
   setSession(null);setProfile(null);
   setAuthNotice("Parolanız başarıyla güncellendi. Yeni parolanızla giriş yapabilirsiniz.");
   setAuthBusy(false);
 }
 async function refreshSessionIfNeeded(){
   if(!supabase || !navigator.onLine || document.visibilityState === "hidden")return;
   if(refreshSessionInFlightRef.current){await refreshSessionInFlightRef.current;return;}
   const task=(async()=>{
     try{
       const {data:{session:current}}=await supabase.auth.getSession();
       if(!current)return;
       const expiresAt=(current.expires_at||0)*1000;
       if(expiresAt>Date.now()+120000)return;
       const {error}=await supabase.auth.refreshSession();
       if(error)console.warn("Oturum yenileme ertelendi:",error.message);
     }catch(error){console.warn("Oturum yenileme sırasında bağlantı hatası.",error);}
   })();
   refreshSessionInFlightRef.current=task;
   try{await task;}finally{if(refreshSessionInFlightRef.current===task)refreshSessionInFlightRef.current=null;}
 }

 async function loadManagedUsers(){
   if(!supabase||profile?.role!=="admin")return;
   setUserBusy(true);setMessage("");
   const {data,error}=await supabase.functions.invoke("admin-users",{body:{action:"list"}});
   if(error){setMessage("Kullanıcı listesi alınamadı: "+error.message);}
   else if(data?.error){setMessage(data.error);}
   else setUserRows(data.users||[]);
   setUserBusy(false);
 }
 async function createManagedUser(event:React.FormEvent){
   event.preventDefault();if(!supabase||profile?.role!=="admin")return;
   if(!userName.trim()||!userEmail.trim()){setMessage("Ad soyad ve e-posta zorunludur.");return;}
   setUserBusy(true);setMessage("");
   const {data,error}=await supabase.functions.invoke("admin-users",{body:{action:"invite",full_name:userName.trim(),email:userEmail.trim(),role:userRole,redirect_to:window.location.origin}});
   if(error)setMessage("Kullanıcı daveti gönderilemedi: "+error.message);
   else if(data?.error)setMessage(data.error);
   else {setMessage("Kullanıcı oluşturuldu. Parola belirleme daveti e-posta adresine gönderildi.");setUserName("");setUserEmail("");setUserRole("inspector");await loadManagedUsers();}
   setUserBusy(false);
 }
 async function changeManagedUser(id:string,patch:{role?:string;active?:boolean}){
   if(!supabase||profile?.role!=="admin")return;
   setUserBusy(true);
   const {data,error}=await supabase.functions.invoke("admin-users",{body:{action:"update",user_id:id,...patch}});
   if(error)setMessage("Kullanıcı güncellenemedi: "+error.message);else if(data?.error)setMessage(data.error);else {setMessage("Kullanıcı bilgileri güncellendi.");await loadManagedUsers();}
   setUserBusy(false);
 }
 async function loadPersonnel(){
   if(!supabase||!profile?.active)return;
   const {data,error}=await supabase.from("contractor_personnel").select("id,contractor_name,full_name,job_title,active").order("contractor_name").order("full_name");
   if(error){setMessage("Personel listesi alınamadı. Supabase personel migration dosyasını uyguladığınızdan emin olun: "+error.message);return;}
   const rows=data||[];setPersonnelRows(rows);localStorage.setItem("emi-isg-personnel-v1",JSON.stringify(rows));
 }
 async function savePersonnel(event:React.FormEvent){
   event.preventDefault();if(!supabase||!(profile?.role==="admin"||profile?.role==="inspector"))return;
   if(!contractor.trim()||!personnelName.trim()){setMessage("Firma adı ve personel adı zorunludur.");return;}
   setPersonnelBusy(true);const {error}=await supabase.from("contractor_personnel").insert({contractor_name:contractor.trim(),full_name:personnelName.trim(),job_title:personnelTitle.trim(),created_by:session?.user.id});
   if(error)setMessage("Personel kaydedilemedi: "+error.message);else{setMessage("Personel kaydedildi.");setPersonnelName("");setPersonnelTitle("");await loadPersonnel();}
   setPersonnelBusy(false);
 }
 async function editPersonnel(row:{id:string;full_name:string;job_title:string}){
   if(!supabase||!(profile?.role==="admin"||profile?.role==="inspector"))return;
   const full_name=prompt("Personel adı soyadı:",row.full_name);if(full_name===null)return;
   const job_title=prompt("Görevi / unvanı:",row.job_title||"");if(job_title===null)return;
   if(!full_name.trim()){setMessage("Personel adı boş bırakılamaz.");return;}
   const {error}=await supabase.from("contractor_personnel").update({full_name:full_name.trim(),job_title:job_title.trim(),updated_at:new Date().toISOString()}).eq("id",row.id);
   if(error)setMessage("Personel düzenlenemedi: "+error.message);else{setMessage("Personel bilgileri güncellendi.");await loadPersonnel();}
 }
 async function togglePersonnel(row:{id:string;active:boolean}){
   if(!supabase||!(profile?.role==="admin"||profile?.role==="inspector"))return;
   const {error}=await supabase.from("contractor_personnel").update({active:!row.active,updated_at:new Date().toISOString()}).eq("id",row.id);
   if(error)setMessage("Personel durumu güncellenemedi: "+error.message);else await loadPersonnel();
 }
 async function signOut(){
   if(offlineUnlocked){setOfflineUnlocked(false);setProfile(null);setTab("dashboard");return;}
   if(!supabase)return;
   if(!navigator.onLine){
     setMessage("Çevrimdışıyken oturum kapatılamaz. Denetimlerinize devam edebilmeniz için internet bağlantısı gelene kadar oturumunuz açık tutuldu.");
     return;
   }
   const userId=session?.user.id;
   try {
     const {error}=await supabase.auth.signOut({scope:"local"});
     if(error){setMessage("Oturum kapatılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.");return;}
     if(userId)localStorage.removeItem(PROFILE_CACHE_PREFIX+userId);
     setSession(null);setProfile(null);setAuthNotice("");setTab("dashboard");
   } catch {
     setMessage("Sunucu bağlantısı kurulamadı. Oturumunuz açık tutuldu; internet bağlantısı geldiğinde tekrar deneyebilirsiniz.");
   }
 }

 useEffect(()=>{if(!supabase||!profile?.active||!session||!navigator.onLine)return;let alive=true;supabase.from("profiles").select("id,full_name,role,active").eq("active",true).in("role",["admin","inspector","site_chief"]).order("full_name").then(({data,error})=>{if(!alive)return;if(error)setMessage("Denetçi listesi alınamadı: "+error.message);else {setEligibleUsers(data||[]);localStorage.setItem("emi-isg-eligible-users-v1",JSON.stringify(data||[]))}});return()=>{alive=false}},[profile?.active,session?.user.id]);
 useEffect(()=>{if(online&&session?.user.id)void loadProfile(session.user.id)},[online,session?.user.id]);
 useEffect(()=>{if(profile?.active&&session&&online)void loadPersonnel()},[profile?.active,session?.user.id,online]);
 useEffect(()=>{let alive=true;getInspectionsLocal().then(data=>{if(alive){setRecords(data);setLocalRecordsReady(true)}});const on=()=>setOnline(true),off=()=>setOnline(false);window.addEventListener("online",on);window.addEventListener("offline",off);return()=>{alive=false;window.removeEventListener("online",on);window.removeEventListener("offline",off)}},[]);
 useEffect(()=>{localStorage.setItem(CATEGORY_KEY,JSON.stringify(categories))},[categories]);
 const findings=useMemo(()=>items.filter(x=>x.status==="non_compliant").length,[items]);
 const setItem=(id:string,patch:Partial<InspectionItem>)=>setItems(old=>old.map(x=>x.id===id?{...x,...patch}:x));
 async function addPhoto(id:string,file?:File){if(!file)return;try{const photoDataUrl=await compressNewPhoto(file);setItem(id,{photoName:file.name,photoDataUrl});setMessage(file.size>500*1024?"Fotoğraf otomatik sıkıştırılarak eklendi.":"Fotoğraf eklendi.")}catch{setMessage("Fotoğraf eklenemedi. Lütfen farklı bir fotoğraf deneyin.")}}
 async function save(){if(!projectCode.trim()||!inspectorId){setMessage("Proje/sözleşme ve kayıtlı İSG Uzmanı seçimi zorunludur.");return}if(inspectionType==="joint"&&(!coInspectorId||coInspectorId===inspectorId)){setMessage("Ortak denetimde iki farklı denetçi seçin.");return}if(!inspectorSignature||!auditeeSignature||(inspectionType==="joint"&&!coInspectorSignature)){setMessage("Denetçi imzaları ve denetlenen kişi imzası zorunludur.");return}if(items.some(x=>x.status==="non_compliant"&&!x.note.trim()&&!findingDescription.trim())){setMessage("Uygunsuz olarak işaretlenen maddeler için açıklama girin.");return}
 const recordId=newId();const preparedItems=items.map(item=>item.status==="non_compliant"?{...item,followupId:`${recordId}-${item.id}`,followupStatus:"open" as const,followupResponsible:responsible,followupDueDate:dueDate,correctiveAction:""}:{...item});const record:Inspection={id:recordId,createdAt:new Date().toISOString(),projectCode,region,contractor,inspector,inspectorId,inspectionType,coInspector:inspectionType==="joint"?coInspector:"",coInspectorId:inspectionType==="joint"?coInspectorId:"",inspectorRole:eligibleUsers.find(u=>u.id===inspectorId)?.role?ROLE_LABELS[eligibleUsers.find(u=>u.id===inspectorId)!.role]:"",coInspectorRole:inspectionType==="joint"?(ROLE_LABELS[eligibleUsers.find(u=>u.id===coInspectorId)?.role||""]||"Denetçi"):"",sitePersonnel:sitePersonnel.map(x=>({...x})),crew,inspectionDate,items:preparedItems,responsible,dueDate,findingDescription,inspectorSignature,coInspectorSignature:inspectionType==="joint"?coInspectorSignature:"",auditeeSignature,auditeeName,syncStatus:"local"};await saveInspectionLocal(record);setRecords(await getInspectionsLocal());setMessage(`Denetim cihazınıza kaydedildi: ${record.id}`);setTab("dashboard");setItems(blankItems());setInspectorSignature("");setCoInspectorSignature("");setAuditeeSignature("");setInspectionType("individual");setCoInspectorId("");setSitePersonnel([]);}

 async function importFollowups(file?:File){
   if(!file)return;
   try{
     const buffer=await file.arrayBuffer();
     const book=XLSX.read(buffer,{type:"array",cellDates:true});
     const sheet=book.Sheets["Uygunsuzluk Takip"]||book.Sheets[book.SheetNames[0]];
     if(!sheet){setMessage("Excel dosyasında okunabilir sayfa bulunamadı.");return}
     const rows=XLSX.utils.sheet_to_json<Record<string,unknown>>(sheet,{defval:""});
     if(!rows.length){setMessage("Excel dosyasında aktarılacak kayıt bulunamadı.");return}
     const str=(v:unknown)=>v instanceof Date?v.toISOString().slice(0,10):String(v??"").trim();
     const date=(v:unknown)=>{
       if(v instanceof Date)return v.toISOString().slice(0,10);
       const raw=str(v);if(!raw)return "";
       if(/^\d{4}-\d{2}-\d{2}/.test(raw))return raw.slice(0,10);
       const m=raw.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
       return m?`${m[3]}-${m[2].padStart(2,"0")}-${m[1].padStart(2,"0")}`:raw;
     };
     const time=(v:unknown)=>{
       if(v instanceof Date)return `${String(v.getHours()).padStart(2,"0")}:${String(v.getMinutes()).padStart(2,"0")}`;
       const raw=str(v);return raw;
     };
     const hash=(value:string)=>{let h=2166136261;for(let n=0;n<value.length;n++){h^=value.charCodeAt(n);h=Math.imul(h,16777619)}return (h>>>0).toString(36).toUpperCase()};
     const existing=await getInspectionsLocal();
     const seen=new Set(existing.map(r=>r.id));
     const imported:Inspection[]=[];
     rows.forEach((row,index)=>{
       const get=(key:string)=>str(row[key]);
       const inspectionDate=date(row["DENETİM TARİHİ"])||new Date().toISOString().slice(0,10);
       const inspectionTime=time(row["DENETİM SAATİ"]);
       const fingerprint=JSON.stringify([index,...Object.keys(row).sort().map(k=>[k,str(row[k])])]);
       const recordId=`XLS-${hash(fingerprint)}`;
       if(seen.has(recordId))return;
       const result=get("SONUÇ").toLocaleLowerCase("tr");
       const isClosed=!!get("KAPANIŞ TARİHİ")&&(result.includes("tamam")||result.includes("kapat"));
       const dueDate=date(row["TERMİN TARİHİ"]);
       const closedDate=date(row["KAPANIŞ TARİHİ"]);
       const item:InspectionItem={
         id:`excel-${index+1}`,category:get("ANA UYGUNSUZLUK")||"Excel'den aktarılan uygunsuzluk",
         text:get("ALT UYGUNSUZLUK")||get("AÇIKLAMA")||"Excel'den aktarılan uygunsuzluk",
         status:"non_compliant",note:get("AÇIKLAMA"),
         findingMain:get("ANA UYGUNSUZLUK"),findingSub:get("ALT UYGUNSUZLUK"),
         followupId:`${recordId}-excel-${index+1}`,
         followupStatus:isClosed?"completed":result.includes("devam")?"in_progress":result.includes("tamam")?"completed":"open",
         followupResponsible:get("SORUMLUNUN ADI SOYADI"),followupDueDate:dueDate,
         correctiveAction:get("ALINAN AKSİYON"),enerjisaActionNo:get("ENERJİSA AKSİYON NO"),
         penaltyAmount:get("CEZA TUTARI"),siteChief:get("Sorumlu Şantiye Şefi"),
         criticality:get("Kritiklik Durumu"),isClosed,
         closedAt:closedDate?`${closedDate}T12:00:00`:undefined
       };
       const record:Inspection={
         id:recordId,createdAt:`${inspectionDate}T${inspectionTime||"12:00"}:00`,
         projectCode:get("PYPNO"),region:get("İLÇE"),contractor:get("FİRMA"),
         inspector:get("DENETLEYEN"),inspectorRole:get("DENETLEYENİN GÖREVİ"),
         crew:get("EKİP/TAŞERON"),inspectionDate,items:[item],
         responsible:get("SORUMLUNUN ADI SOYADI"),dueDate,
         findingDescription:get("AÇIKLAMA"),syncStatus:"local"
       };
       imported.push(record);seen.add(recordId);
     });
     for(const record of imported)await saveInspectionLocal(record);
     setRecords(await getInspectionsLocal());
     setMessage(imported.length?`${imported.length} Excel kaydı uygulamaya aktarıldı.`:"Bu Excel dosyasındaki kayıtlar daha önce aktarılmış; yeni kayıt eklenmedi.");
     setTab("followup");
   }catch(error){console.error(error);setMessage("Excel aktarımı yapılamadı. Dosyanın .xlsx veya .xls biçiminde olduğunu kontrol edin.")}
 }
 async function syncPending(){
   if(!online){setMessage("Senkronizasyon için internet bağlantısı gerekiyor.");return}
   if(!supabase||!session){setMessage("Supabase oturumu bulunamadı. Yeniden giriş yapın.");return}
   setSyncBusy(true);setMessage("Denetimler buluta aktarılıyor...");
   try{
     const pending=records.filter(r=>r.syncStatus!=="synced");
     let uploaded=0;
     for(const record of pending){
       const {error}=await supabase.from("inspection_records").upsert({
         id:record.id,
         created_by:session.user.id,
         inspection_data:record,
         updated_at:new Date().toISOString()
       },{onConflict:"id"});
       if(error)throw new Error(`${record.id}: ${error.message}`);
       const synced={...record,syncStatus:"synced" as const};
       await saveInspectionLocal(synced);
       uploaded++;
     }
     const {data:cloudRows,error:fetchError}=await supabase
       .from("inspection_records")
       .select("id,created_by,inspection_data,created_at,updated_at")
       .order("updated_at",{ascending:false});
     if(fetchError)throw fetchError;
     const localNow=await getInspectionsLocal();
     const localMap=new Map(localNow.map(r=>[r.id,r]));
     let downloaded=0;
     for(const row of cloudRows||[]){
       const cloudRecord=row.inspection_data as Inspection;
       if(!cloudRecord||!Array.isArray(cloudRecord.items))continue;
       const local=localMap.get(row.id);
       if(!local||local.syncStatus==="synced"){
         const normalized={...cloudRecord,id:row.id,syncStatus:"synced" as const};
         await saveInspectionLocal(normalized);
         if(!local)downloaded++;
       }
     }
     setRecords(await getInspectionsLocal());
     setMessage(`Senkronizasyon tamamlandı. ${uploaded} kayıt buluta aktarıldı, ${downloaded} yeni kayıt buluttan indirildi.`);
   }catch(error){
     console.error(error);
     const detail=error instanceof Error?error.message:"Bilinmeyen hata";
     setMessage(`Senkronizasyon tamamlanamadı: ${detail}. Yerel kayıtlarınız korunuyor.`);
   }finally{setSyncBusy(false);}
 }
 useEffect(()=>{
   if(!session){autoSyncUserRef.current=null;return;}
   if(!localRecordsReady||!profile||!profile.active||profileLoading||!online||syncBusy)return;
   const userId=session.user.id;
   if(autoSyncUserRef.current===userId)return;
   autoSyncUserRef.current=userId;
   void syncPending();
 },[session,profile,profileLoading,localRecordsReady,online,syncBusy,records]);
 async function updateFollowup(recordId:string,itemId:string,patch:Partial<InspectionItem>){
   const current=records.find(r=>r.id===recordId);if(!current)return;
   const updated={...current,items:current.items.map(item=>item.id===itemId?{...item,...patch}:item)};
   await saveInspectionLocal(updated);
   setRecords(await getInspectionsLocal());
   if(selectedRecord?.id===recordId)setSelectedRecord(updated);
 }
 async function addClosurePhoto(recordId:string,itemId:string,file?:File){
   if(!file)return;
   try{const closurePhotoDataUrl=await compressNewPhoto(file);await updateFollowup(recordId,itemId,{closurePhotoName:file.name,closurePhotoDataUrl});setMessage(file.size>500*1024?"Kapanış fotoğrafı otomatik sıkıştırılarak eklendi.":"Kapanış fotoğrafı eklendi.")}catch{setMessage("Kapanış fotoğrafı eklenemedi. Lütfen farklı bir fotoğraf deneyin.")}
 }
 const allFollowups=records.flatMap(r=>r.items.filter(i=>i.status==="non_compliant").map(i=>({r,i})));
 const followDistricts=Array.from(new Set(allFollowups.map(x=>x.r.region).filter(Boolean))).sort((a,b)=>a.localeCompare(b,"tr"));
 const followState=(i:InspectionItem)=>i.isClosed?"closed":(i.followupStatus||"open");
 const normalizeUserName=(value:string)=>value.trim().toLocaleLowerCase("tr-TR").replace(/\\s+/g," ");
 const getInspectorRole=(record:Inspection)=>{const user=eligibleUsers.find(u=>!!record.inspectorId&&u.id===record.inspectorId)||eligibleUsers.find(u=>normalizeUserName(u.full_name)===normalizeUserName(record.inspector||""));return user?(user.role==="admin"?"Admin":(ROLE_LABELS[user.role]||user.role)):(record.inspectorRole||"—")};
 const followVisible=allFollowups.filter(({r,i})=>{const st=followState(i);const late=!!i.followupDueDate&&!i.isClosed&&i.followupDueDate<new Date().toISOString().slice(0,10);const statusOk=followStatus==="all"||(followStatus==="late"?late:followStatus===st);const districtOk=followDistrict==="all"||r.region===followDistrict;const q=followSearch.trim().toLocaleLowerCase("tr");const hay=[r.inspector,r.inspectorRole,r.contractor,i.followupResponsible,r.crew,r.region,r.projectCode,i.findingMain,i.findingSub,i.note,i.correctiveAction,i.enerjisaActionNo,i.siteChief].join(" ").toLocaleLowerCase("tr");return statusOk&&districtOk&&(!q||hay.includes(q))});
 const exportFollowups=()=>{const headers=["DENETLEYEN","DENETLEYENİN GÖREVİ","FİRMA","DENETİM TARİHİ","DENETİM SAATİ","EKİP/TAŞERON","İLÇE","PYPNO","ANA UYGUNSUZLUK","ALT UYGUNSUZLUK","AÇIKLAMA","TERMİN TARİHİ","KAPANIŞ TARİHİ","SONUÇ","ALINAN AKSİYON","ENERJİSA AKSİYON NO","CEZA TUTARI","Sorumlu Şantiye Şefi","Kritiklik Durumu"];const rows=followVisible.map(({r,i})=>{const st=followState(i);const late=!!i.followupDueDate&&!i.isClosed&&i.followupDueDate<new Date().toISOString().slice(0,10);return [r.inspector,getInspectorRole(r),r.contractor,r.inspectionDate,r.createdAt?new Date(r.createdAt).toLocaleTimeString("tr-TR",{hour:"2-digit",minute:"2-digit"}):"",r.crew,r.region,r.projectCode,i.findingMain,i.findingSub,i.note,i.followupDueDate||r.dueDate,i.closedAt?new Date(i.closedAt).toLocaleDateString("tr-TR"):"",i.isClosed?"Tamamlandı":late?"Gecikti":st==="completed"?"Tamamlandı – İSG kontrolü bekliyor":st==="in_progress"?"Devam ediyor":"Açık",(i.correctiveAction===i.note?"":(i.correctiveAction||"")),i.enerjisaActionNo||"",i.penaltyAmount||"",i.siteChief||"",i.criticality||""]});const ws=XLSX.utils.aoa_to_sheet([headers,...rows]);ws['!cols']=headers.map(h=>({wch:({"DENETLEYEN":18,"DENETLEYENİN GÖREVİ":20,"FİRMA":24,"DENETİM TARİHİ":14,"DENETİM SAATİ":12,"EKİP/TAŞERON":20,"İLÇE":14,"PYPNO":18,"ANA UYGUNSUZLUK":26,"ALT UYGUNSUZLUK":26,"AÇIKLAMA":32,"TERMİN TARİHİ":14,"KAPANIŞ TARİHİ":14,"SONUÇ":25,"ALINAN AKSİYON":32,"ENERJİSA AKSİYON NO":20,"CEZA TUTARI":15,"Sorumlu Şantiye Şefi":22,"Kritiklik Durumu":18} as Record<string,number>)[h]||18}));const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,"Uygunsuzluk Takip");XLSX.writeFile(wb,"EMI_Uygunsuzluk_Takip.xlsx")};
 const totalFindings=records.reduce((n,r)=>n+r.items.filter(i=>i.status==="non_compliant").length,0);
 const addMain=()=>{if(!mainDraft.trim())return;setCategories(v=>[...v,{id:crypto.randomUUID(),name:mainDraft.trim(),children:[]}]);setMainDraft("")};
 const addSub=(id:string)=>{const name=(subDrafts[id]||"").trim();if(!name)return;setCategories(v=>v.map(c=>c.id===id?{...c,children:[...c.children,{id:crypto.randomUUID(),name}]}:c));setSubDrafts(v=>({...v,[id]:""}))};
 const removeMain=(id:string)=>{if(confirm("Ana başlık ve alt başlıkları silinsin mi? Eski denetim kayıtları etkilenmez."))setCategories(v=>v.filter(c=>c.id!==id))};
 const saveCategories=()=>{localStorage.setItem(CATEGORY_KEY,JSON.stringify(categories));setMessage("Uygunsuzluk başlıkları bu cihaza kaydedildi. Yeni denetimde bir maddeyi Uygunsuz seçtiğinizde ana ve alt başlık listelerinde görünecek.")};

 if(authLoading||profileLoading)return <div className="auth-screen"><div className="auth-card"><div className="brand-mark"><ShieldCheck size={26}/></div><h1>EMİ İSG DENETİM</h1><p>Güvenli oturum kontrol ediliyor...</p></div></div>;
 if(!supabase)return <div className="auth-screen"><div className="auth-card"><div className="brand-mark"><ShieldCheck size={26}/></div><h1>EMİ İSG DENETİM</h1><p>Supabase bağlantı ayarları bulunamadı.</p><small>.env dosyasındaki VITE_SUPABASE_URL ve VITE_SUPABASE_PUBLISHABLE_KEY bilgilerini kontrol edin.</small></div></div>;
 if(passwordRecovery && session)return <div className="auth-screen"><form className="auth-card" onSubmit={updateRecoveredPassword}><div className="brand-mark"><ShieldCheck size={26}/></div><span className="eyebrow">EMİ GRUP · HESAP GÜVENLİĞİ</span><h1>Yeni parola belirle</h1><p>Hesabınız için yeni bir parola oluşturun.</p><label>Yeni parola<input type="password" autoComplete="new-password" minLength={8} required value={newPassword} onChange={e=>setNewPassword(e.target.value)} placeholder="En az 8 karakter"/></label><label>Yeni parola tekrar<input type="password" autoComplete="new-password" minLength={8} required value={confirmNewPassword} onChange={e=>setConfirmNewPassword(e.target.value)} placeholder="Yeni parolanızı tekrar yazın"/></label>{authError&&<div className="auth-error">{authError}</div>}<button className="primary auth-submit" type="submit" disabled={authBusy}>{authBusy?"Kaydediliyor...":"Parolayı kaydet"}</button><small>Parolanız kaydedildikten sonra yeniden giriş yapmanız istenecektir.</small></form></div>;
 if(!session&&!offlineUnlocked)return <div className="auth-screen"><form className="auth-card" onSubmit={navigator.onLine?signIn:unlockOffline}><div className="brand-mark"><ShieldCheck size={26}/></div><span className="eyebrow">EMİ GRUP · DİJİTAL SAHA YÖNETİMİ</span><h1>EMİ İSG DENETİM</h1><p>{navigator.onLine?"Devam etmek için hesabınızla giriş yapın.":"Çevrimdışı erişim için bu cihazda tanımladığınız PIN'i girin."}</p><label>E-posta adresi<input type="email" autoComplete="username" required value={authEmail} onChange={e=>setAuthEmail(e.target.value)} placeholder="ornek@firma.com"/></label>{navigator.onLine?<label>Parola<input type="password" autoComplete="current-password" required value={authPassword} onChange={e=>setAuthPassword(e.target.value)} placeholder="Parolanız"/></label>:<label>6 haneli çevrimdışı PIN<input type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="off" required value={offlinePin} onChange={e=>setOfflinePin(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="••••••"/></label>}{authError&&<div className="auth-error">{authError}</div>}{authNotice&&<div className="auth-success">{authNotice}</div>}<button className="primary auth-submit" type="submit" disabled={authBusy}>{authBusy?"Kontrol ediliyor...":navigator.onLine?"Giriş yap":"Çevrimdışı giriş"}</button>{navigator.onLine&&<button className="auth-link" type="button" onClick={requestPasswordReset} disabled={authBusy}>Parolamı unuttum</button>}<small>{navigator.onLine?"Çevrimdışı PIN'i uygulama içinden, giriş yaptıktan sonra tanımlayabilirsiniz.":"Yalnızca daha önce bu cihazda PIN tanımlamış hesaplar erişebilir."}</small></form></div>;
 if(!profile||!profile.active)return <div className="auth-screen"><div className="auth-card"><div className="brand-mark"><ShieldCheck size={26}/></div><h1>Hesap yetkisi bulunamadı</h1><p>{authError||"Bu kullanıcı için aktif profil tanımlanmamış."}</p><button className="primary auth-submit" onClick={signOut}>Çıkış yap</button></div></div>;
 return <div className="app-shell"><aside className="sidebar"><div className="brand"><div className="brand-mark"><ShieldCheck size={23}/></div><div><strong>EMİ İSG DENETİM</strong><small>Dijital saha yönetimi</small></div></div><nav>
 <button className={tab==="dashboard"?"active":""} onClick={()=>setTab("dashboard")}><LayoutDashboard size={18}/> Genel panel</button><button className={tab==="new"?"active":""} onClick={()=>setTab("new")}><Plus size={18}/> Yeni denetim</button><button className={tab==="followup"?"active":""} onClick={()=>setTab("followup")}><Activity size={18}/> Uygunsuzluk takibi</button>{!offlineUnlocked&&(profile.role==="admin"||profile.role==="inspector")&&<button className={tab==="categories"?"active":""} onClick={()=>setTab("categories")}><FolderTree size={18}/> Başlık yönetimi</button>}{!offlineUnlocked&&(profile.role==="admin"||profile.role==="inspector")&&<button className={tab==="personnel"?"active":""} onClick={()=>{setTab("personnel");void loadPersonnel()}}><UserRound size={18}/> Personel yönetimi</button>}{!offlineUnlocked&&profile.role==="admin"&&<button className={tab==="users"?"active":""} onClick={()=>{setTab("users");void loadManagedUsers()}}><UserRound size={18}/> Kullanıcı yönetimi</button>}
 </nav><div className="sidebar-bottom"><span className={`status-dot ${online?"green":"amber"}`}></span>{online?"Çevrimiçi":"Çevrimdışı"}<small>Prototip v0.2 · Yerel kayıt açık</small></div></aside>
 <main className="main"><header className="topbar"><div><span className="eyebrow">ENERJİ DAĞITIM SEKTÖRÜ</span><h1>{tab==="new"?"Yeni saha denetimi":tab==="followup"?"Uygunsuzluk takibi":tab==="categories"?"Uygunsuzluk başlıkları":tab==="detail"?"Denetim kaydı":tab==="users"?"Kullanıcı yönetimi":tab==="personnel"?"Personel yönetimi":"Genel görünüm"}</h1></div><div className="top-actions"><span className={`connection ${online?"online":"offline"}`}>{online?<Wifi size={15}/>:<WifiOff size={15}/>} {online?"Bağlantı var":"Çevrimdışı"}</span><span className="user-chip">{profile.full_name||session?.user.email||offlineCredential?.email||authEmail} · {ROLE_LABELS[profile.role]||profile.role}</span>{!offlineUnlocked&&online&&<button className="logout-button" onClick={()=>{setShowOfflineSetup(v=>!v);setAuthError("");}}>Çevrimdışı PIN</button>}<button className="logout-button" onClick={signOut}>{offlineUnlocked?"Kilitle":"Çıkış"}</button><div className="avatar">İSG</div></div></header>
 {showOfflineSetup&&<section className="panel" style={{margin:"16px 24px",padding:18}}><h3>Bu cihaz için çevrimdışı PIN</h3><p>6 haneli PIN, yalnızca bu cihazda yerel denetim kayıtlarına erişim sağlar. Sunucu ve yönetim işlemleri çevrimdışı modda kullanılamaz.</p><label>Yeni PIN<input type="password" inputMode="numeric" maxLength={6} value={offlinePinSetup} onChange={e=>setOfflinePinSetup(e.target.value.replace(/\D/g,"").slice(0,6))}/></label><label>PIN tekrar<input type="password" inputMode="numeric" maxLength={6} value={offlinePinConfirm} onChange={e=>setOfflinePinConfirm(e.target.value.replace(/\D/g,"").slice(0,6))}/></label><button className="primary" onClick={()=>void saveOfflinePin()}>PIN'i kaydet</button><button className="secondary" onClick={()=>setShowOfflineSetup(false)}>Vazgeç</button></section>}
 {message&&<div className="notice" role="status">{message}<button onClick={()=>setMessage("")}>Kapat</button></div>}
 {tab==="dashboard"&&<><section className="welcome"><div><span className="eyebrow light">EMİ GRUP · İSG YÖNETİM</span><h2>Saha güvenliğini<br/>tek merkezden yönetin.</h2><p>Denetimleri dijitalleştirin, uygunsuzlukları izleyin ve raporlamayı standartlaştırın.</p><button className="primary light-button" onClick={()=>setTab("new")}><Plus size={17}/> Denetim başlat</button></div><div className="welcome-icon"><ShieldCheck size={94}/></div></section><section className="stats"><div className="stat-card"><div className="stat-icon blue"><ClipboardCheck/></div><strong>{records.length}</strong><span>Kaydedilen denetim</span></div><div className="stat-card"><div className="stat-icon red"><AlertTriangle/></div><strong>{totalFindings}</strong><span>Uygunsuzluk tespiti</span></div><div className="stat-card"><div className="stat-icon green"><Cloud/></div><strong>{records.filter(r=>r.syncStatus==="synced").length}</strong><span>Senkronize denetim</span></div></section><section className="panel"><div className="panel-heading"><div><h3>Son denetimler</h3><p>Bu cihazda kayıtlı denetimler</p></div><div className="panel-actions"><button className="secondary" onClick={syncPending} disabled={syncBusy||offlineUnlocked}><RefreshCw size={16}/> {syncBusy?"Senkronize ediliyor...":"Bulutla senkronize et"}</button><button className="secondary" onClick={()=>setTab("new")}><Plus size={16}/> Yeni kayıt</button></div></div>{records.length===0?<div className="empty"><ClipboardCheck size={34}/><strong>Henüz denetim kaydı yok</strong><span>İlk saha denetiminizi oluşturarak başlayın.</span></div>:<div className="table-wrap"><table><thead><tr><th>Denetim no</th><th>Proje</th><th>Bölge</th><th>Firma</th><th>Denetleyen(ler)</th><th>Uygunsuzluk</th><th>Durum</th></tr></thead><tbody>{records.map(r=><tr key={r.id} className="record-row" onClick={()=>{setSelectedRecord(r);setTab("detail")}} tabIndex={0} role="button" onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){setSelectedRecord(r);setTab("detail")}}}><td><strong>{r.id}</strong></td><td>{r.projectCode}</td><td>{r.region}</td><td>{r.contractor}</td><td>{r.inspectionType==="joint"?"Ortak · "+r.inspector+" + "+(r.coInspector||"Şantiye Şefi"):r.inspector}</td><td>{r.items.filter(i=>i.status==="non_compliant").length}</td><td><span className="pill local">Cihazda kayıtlı</span></td></tr>)}</tbody></table></div>}</section></>}
 {tab==="personnel"&&(profile.role==="admin"||profile.role==="inspector")&&<section className="panel"><div className="panel-heading"><div><h3>Alt yüklenici personel yönetimi</h3><p>Personeller firma adına göre saklanır. Pasif personeller yeni denetimlerde seçilemez.</p></div><button className="secondary" onClick={()=>void loadPersonnel()} disabled={personnelBusy}><RefreshCw size={16}/> Listeyi yenile</button></div><form className="add-main" onSubmit={savePersonnel}><input value={contractor} onChange={e=>setContractor(e.target.value)} placeholder="Alt yüklenici firma adı" required/><input value={personnelName} onChange={e=>setPersonnelName(e.target.value)} placeholder="Personel adı soyadı" required/><input value={personnelTitle} onChange={e=>setPersonnelTitle(e.target.value)} placeholder="Görevi / unvanı"/><button className="primary" type="submit" disabled={personnelBusy}><Plus size={16}/> Personel ekle</button></form><div className="table-wrap"><table><thead><tr><th>Firma</th><th>Ad Soyad</th><th>Görev / Unvan</th><th>Durum</th><th>İşlem</th></tr></thead><tbody>{personnelRows.map(p=><tr key={p.id}><td>{p.contractor_name}</td><td>{p.full_name}</td><td>{p.job_title||"—"}</td><td>{p.active?"Aktif":"Pasif"}</td><td><div className="row-actions"><button className="secondary" onClick={()=>void editPersonnel(p)}>Düzenle</button><button className="secondary" onClick={()=>void togglePersonnel(p)}>{p.active?"Pasif yap":"Aktif yap"}</button></div></td></tr>)}</tbody></table></div>{personnelRows.length===0&&<div className="empty"><UserRound size={30}/><strong>Henüz personel kaydı yok</strong><span>Yukarıdaki formdan personel ekleyebilirsiniz.</span></div>}</section>}
 {tab==="users"&&profile.role==="admin"&&<section className="panel form-panel"><div className="panel-heading"><div><h3>Yeni kullanıcı davet et</h3><p>Kullanıcıya parola belirleme bağlantısı e-posta ile gönderilir.</p></div><button className="secondary" onClick={()=>void loadManagedUsers()} disabled={userBusy}><RefreshCw size={15}/> Listeyi yenile</button></div><form className="form-grid" onSubmit={createManagedUser}><label>Ad Soyad<input required value={userName} onChange={e=>setUserName(e.target.value)} placeholder="Personelin ad soyadı"/></label><label>E-posta adresi<input required type="email" value={userEmail} onChange={e=>setUserEmail(e.target.value)} placeholder="personel@emigrup.com.tr"/></label><label>Görev / Rol<select value={userRole} onChange={e=>setUserRole(e.target.value)}><option value="inspector">İSG Uzmanı</option><option value="site_chief">Şantiye Şefi</option><option value="viewer">İzleyici</option><option value="admin">Admin</option></select></label><div className="save-row"><span>İlk şifreyi kullanıcı kendisi belirler.</span><button className="primary" type="submit" disabled={userBusy}><Plus size={16}/> Davet gönder</button></div></form><div className="section-title"><div><h3>Kayıtlı kullanıcılar</h3><p>Rol ve hesap durumunu yalnızca Admin değiştirebilir.</p></div></div>{userRows.length===0?<div className="empty"><UserRound size={30}/><strong>{userBusy?"Yükleniyor...":"Kullanıcı listesi boş"}</strong><span>Listeyi yenile butonunu kullanın.</span></div>:<div className="table-wrap"><table><thead><tr><th>Ad Soyad</th><th>E-posta</th><th>Rol</th><th>Durum</th><th>İşlem</th></tr></thead><tbody>{userRows.map(u=><tr key={u.id}><td>{u.full_name}</td><td>{u.email||"—"}</td><td><select value={u.role} disabled={userBusy||u.id===session?.user.id} onChange={e=>void changeManagedUser(u.id,{role:e.target.value})}><option value="admin">Admin</option><option value="inspector">İSG Uzmanı</option><option value="site_chief">Şantiye Şefi</option><option value="viewer">İzleyici</option></select></td><td>{u.active?"Aktif":"Pasif"}</td><td><button className="secondary" disabled={userBusy||u.id===session?.user.id} onClick={()=>void changeManagedUser(u.id,{active:!u.active})}>{u.active?"Pasif yap":"Aktif yap"}</button></td></tr>)}</tbody></table></div>}</section>}
 {tab==="detail"&&selectedRecord&&<section className="panel form-panel"><div className="panel-heading"><div><h3>{selectedRecord.id}</h3><p>{selectedRecord.inspectionDate} · {selectedRecord.region} · {selectedRecord.contractor}</p></div><div className="row-actions"><button className="primary" onClick={()=>printInspection(selectedRecord)}><Printer size={16}/> PDF oluştur / yazdır</button><button className="secondary" onClick={()=>{setSelectedRecord(null);setTab("dashboard")}}>← Son denetimlere dön</button></div></div><div className="form-grid"><label>Proje / Sözleşme<strong>{selectedRecord.projectCode}</strong></label><label>Denetim türü<strong>{selectedRecord.inspectionType==="joint"?"Ortak Denetim":"Bireysel Denetim"}</strong></label><label>{selectedRecord.inspectorRole||"1. Denetçi"}<strong>{selectedRecord.inspector}</strong></label>{selectedRecord.inspectionType==="joint"&&<label>{selectedRecord.coInspectorRole||"2. Denetçi"}<strong>{selectedRecord.coInspector}</strong></label>}<label>Denetlenen ekip<strong>{selectedRecord.crew||"—"}</strong></label><label>Denetlenen kişi<strong>{selectedRecord.auditeeName||"—"}</strong></label></div>{selectedRecord.sitePersonnel&&selectedRecord.sitePersonnel.length>0&&<div className="section-title"><div><h3>Sahada bulunan personel</h3><p>{selectedRecord.sitePersonnel.map(p=>p.full_name+(p.job_title?" · "+p.job_title:"")).join(", ")}</p></div></div>}<div className="section-title"><div><h3>Kontrol sonuçları</h3><p>Kaydedilen tüm cevaplar</p></div></div><div className="check-list">{selectedRecord.items.map((it,i)=><article className="check-item" key={it.id}><div className="check-top"><span className="number">{String(i+1).padStart(2,"0")}</span><div><small>{it.category}</small><strong>{it.text}</strong><p>{it.status==="compliant"?"Uygun":it.status==="non_compliant"?"Uygunsuz":it.status==="not_applicable"?"Kapsam dışı":"Değerlendirilmedi"}</p>{it.findingMain&&<p>Uygunsuzluk: {it.findingMain}{it.findingSub?" → "+it.findingSub:""}</p>}{it.note&&<p>Açıklama: {it.note}</p>}{it.photoDataUrl&&<img src={it.photoDataUrl} alt="Uygunsuzluk fotoğrafı" style={{maxWidth:240,maxHeight:180,objectFit:"contain"}}/>}</div></div></article>)}</div><div className="section-title"><div><h3>Denetim imzaları</h3><p>Kaydedilen imzalar</p></div></div><div className="signature-grid"><div className="signature-box"><strong>{selectedRecord.inspectorRole||"1. Denetçi"}: {selectedRecord.inspector}</strong>{selectedRecord.inspectorSignature?<img src={selectedRecord.inspectorSignature} alt="Denetleyen imzası" style={{width:"100%",maxHeight:130,objectFit:"contain"}}/>:<small>İmza kaydı bulunmuyor.</small>}</div>{selectedRecord.inspectionType==="joint"&&<div className="signature-box"><strong>{selectedRecord.coInspectorRole||"2. Denetçi"}: {selectedRecord.coInspector}</strong>{selectedRecord.coInspectorSignature?<img src={selectedRecord.coInspectorSignature} alt="Şantiye Şefi imzası" style={{width:"100%",maxHeight:130,objectFit:"contain"}}/>:<small>İmza kaydı bulunmuyor.</small>}</div>}<div className="signature-box"><strong>Denetlenen: {selectedRecord.auditeeName||"Belirtilmedi"}</strong>{selectedRecord.auditeeSignature?<img src={selectedRecord.auditeeSignature} alt="Denetlenen imzası" style={{width:"100%",maxHeight:130,objectFit:"contain"}}/>:<small>İmza kaydı bulunmuyor.</small>}</div></div><div className="section-title"><div><h3>Genel açıklama</h3><p>{selectedRecord.findingDescription||"Açıklama girilmemiş."}</p></div></div></section>}
 {tab==="categories"&&(profile.role==="admin"||profile.role==="inspector")&&<section className="panel"><div className="panel-heading"><div><h3>Ana ve alt uygunsuzluk başlıkları</h3><p>Başlıklar bu cihazda saklanır; istediğiniz kadar ekleyebilirsiniz.</p></div><span className="pill blue-pill">{categories.length} ana başlık</span></div><div className="add-main"><input value={mainDraft} onChange={e=>setMainDraft(e.target.value)} placeholder="Yeni ana başlık adı"/><button className="primary" onClick={addMain}><Plus size={16}/> Ana başlık ekle</button></div><div className="category-list">{categories.map(c=><article className="category-card" key={c.id}><div className="category-title"><div><FolderTree size={18}/><strong>{c.name}</strong></div><button className="icon-danger" onClick={()=>removeMain(c.id)} title="Ana başlığı sil"><Trash2 size={16}/></button></div><div className="sub-list">{c.children.length?c.children.map(s=><div className="sub-row" key={s.id}><span>{s.name}</span><button className="icon-danger" onClick={()=>setCategories(v=>v.map(x=>x.id===c.id?{...x,children:x.children.filter(y=>y.id!==s.id)}:x))} title="Alt başlığı sil"><Trash2 size={14}/></button></div>):<small>Henüz alt başlık eklenmedi.</small>}</div><div className="add-sub"><input value={subDrafts[c.id]||""} onChange={e=>setSubDrafts(v=>({...v,[c.id]:e.target.value}))} placeholder="Yeni alt başlık adı"/><button className="secondary" onClick={()=>addSub(c.id)}><Plus size={14}/> Alt başlık ekle</button></div></article>)}</div><div className="save-row category-save-row"><span>Başlıklar bu cihazda saklanır ve internet olmadan da kullanılabilir.</span><button className="primary" onClick={saveCategories}><CheckCircle2 size={17}/> Başlıkları kaydet</button></div></section>}
 {tab==="new"&&<section className="panel form-panel"><div className="panel-heading"><div><h3>Denetim bilgileri</h3><p>Saha ve denetçi bilgilerini girin.</p></div><span className="pill draft">Taslak</span></div><div className="form-grid"><label>Proje / Sözleşme<input value={projectCode} onChange={e=>setProjectCode(e.target.value)}/></label><label>Bölge<select value={region} onChange={e=>setRegion(e.target.value)}>{["Kozan","Sarıçam","Ceyhan","Yumurtalık","İmamoğlu","Feke","Tufanbeyli","Saimbeyli"].map(x=><option key={x}>{x}</option>)}</select></label><label>Alt yüklenici firma<input value={contractor} onChange={e=>setContractor(e.target.value)}/></label><label>Denetim türü<select value={inspectionType} onChange={e=>{setInspectionType(e.target.value as "individual"|"joint");setCoInspectorId("");setCoInspector("");setCoInspectorSignature("")}}><option value="individual">Bireysel Denetim</option><option value="joint">Ortak Denetim</option></select></label><label>1. Denetçi<select required value={inspectorId} onChange={e=>{setInspectorId(e.target.value);setInspector(eligibleUsers.find(u=>u.id===e.target.value)?.full_name||"");if(e.target.value===coInspectorId){setCoInspectorId("");setCoInspector("");setCoInspectorSignature("")}}}><option value="">1. Denetçiyi seçin</option>{eligibleUsers.filter(u=>u.role==="inspector"||u.role==="site_chief").map(u=><option key={u.id} value={u.id}>{u.full_name} · {ROLE_LABELS[u.role]}</option>)}</select></label>{inspectionType==="joint"&&<label>2. Denetçi<select required value={coInspectorId} onChange={e=>{setCoInspectorId(e.target.value);setCoInspector(eligibleUsers.find(u=>u.id===e.target.value)?.full_name||"")}}><option value="">2. Denetçiyi seçin</option>{eligibleUsers.filter(u=>(u.role==="inspector"||u.role==="site_chief")&&u.id!==inspectorId).map(u=><option key={u.id} value={u.id}>{u.full_name} · {ROLE_LABELS[u.role]}</option>)}</select></label>}<label>Denetlenen ekip<input value={crew} onChange={e=>setCrew(e.target.value)} placeholder="Ekip / personel"/></label><label>Denetim tarihi<input type="date" value={inspectionDate} onChange={e=>setInspectionDate(e.target.value)}/></label></div>
 <div className="section-title"><div><h3>Sahada bulunan alt yüklenici personeli</h3><p>{contractor.trim()||"Firma adı girilmedi"} · Birden fazla personel seçebilirsiniz.</p></div></div><div className="personnel-checks">{personnelRows.filter(p=>p.active&&p.contractor_name.trim().toLocaleLowerCase("tr")===contractor.trim().toLocaleLowerCase("tr")).length===0?<small>Bu firmaya kayıtlı aktif personel bulunamadı. Personel Yönetimi bölümünden ekleyebilirsiniz.</small>:personnelRows.filter(p=>p.active&&p.contractor_name.trim().toLocaleLowerCase("tr")===contractor.trim().toLocaleLowerCase("tr")).map(p=><label key={p.id}><input type="checkbox" checked={sitePersonnel.some(x=>x.id===p.id)} onChange={e=>setSitePersonnel(v=>e.target.checked?[...v,{id:p.id,full_name:p.full_name,job_title:p.job_title}]:v.filter(x=>x.id!==p.id))}/>{p.full_name}{p.job_title?` · ${p.job_title}`:""}</label>)}</div>
 <div className="section-title"><div><h3>Kontrol listesi</h3><p>Enerji dağıtım saha kontrol maddeleri</p></div><span className="pill blue-pill">{items.filter(i=>i.status!=="pending").length}/{items.length} değerlendirildi</span></div><div className="check-list">{items.map((item,index)=><article className="check-item" key={item.id}><div className="check-top"><span className="number">{String(index+1).padStart(2,"0")}</span><div><small>{item.category}</small><strong>{item.text}</strong></div></div><div className="status-options">{([{v:"compliant",label:"Uygun"},{v:"non_compliant",label:"Uygunsuz"},{v:"not_applicable",label:"Kapsam dışı"}] as {v:CheckStatus,label:string}[]).map(opt=><button key={opt.v} className={item.status===opt.v?`chosen ${opt.v}`:""} onClick={()=>setItem(item.id,{status:opt.v})}>{opt.label}</button>)}</div>{item.status==="non_compliant"&&<div className="finding-fields"><p className="category-hint">Başlık yönetiminde kaydettiğiniz seçenekler burada listelenir.</p><label>Ana uygunsuzluk başlığı<select value={item.findingMainId||""} onChange={e=>{const c=categories.find(x=>x.id===e.target.value);setItem(item.id,{findingMainId:e.target.value,findingMain:c?.name||"",findingSubId:"",findingSub:""})}}><option value="">Başlık seçin</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Alt uygunsuzluk başlığı<select value={item.findingSubId||""} disabled={!item.findingMainId} onChange={e=>{const c=categories.find(x=>x.id===item.findingMainId);const s=c?.children.find(y=>y.id===e.target.value);setItem(item.id,{findingSubId:e.target.value,findingSub:s?.name||""})}}><option value="">Alt başlık seçin</option>{categories.find(x=>x.id===item.findingMainId)?.children.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><textarea value={item.note} onChange={e=>setItem(item.id,{note:e.target.value})} placeholder="Uygunsuzluk açıklaması ve alınması gereken önlem..."/><label className="upload"><Camera size={17}/> Fotoğraf ekle<input type="file" accept="image/*" capture="environment" onChange={e=>addPhoto(item.id,e.target.files?.[0])}/></label>{item.photoName&&<small>Eklenen fotoğraf: {item.photoName}</small>}</div>}</article>)}</div>
 <div className="form-grid bottom-fields"><label>Sorumlu kişi / birim<input value={responsible} onChange={e=>setResponsible(e.target.value)} placeholder="Saha sorumlusu"/></label><label>Termin tarihi<input type="date" value={dueDate} onChange={e=>setDueDate(e.target.value)}/></label><label>Denetlenen kişi adı soyadı<input value={auditeeName} onChange={e=>setAuditeeName(e.target.value)} placeholder="Firma yetkilisi / saha sorumlusu"/></label><label className="wide">Genel açıklama<textarea value={findingDescription} onChange={e=>setFindingDescription(e.target.value)} placeholder="Denetim notları..."/></label></div>
 <div className="section-title"><div><h3>Denetim imzaları</h3><p>Telefon veya bilgisayarda parmakla, dokunmatik kalemle ya da fareyle imzalayın.</p></div></div><div className="signature-grid"><SignaturePad title={`${ROLE_LABELS[eligibleUsers.find(u=>u.id===inspectorId)?.role||""]||"1. Denetçi"} imzası${inspector?" · "+inspector:""}`} onChange={setInspectorSignature}/>{inspectionType==="joint"&&<SignaturePad title={`${ROLE_LABELS[eligibleUsers.find(u=>u.id===coInspectorId)?.role||""]||"2. Denetçi"} imzası${coInspector?" · "+coInspector:""}`} onChange={setCoInspectorSignature}/>}<SignaturePad title="Denetlenen kişi imzası" onChange={setAuditeeSignature}/></div><div className="save-row"><span><strong>{findings}</strong> uygunsuzluk işaretlendi. {inspectionType==="joint"?"Üç imza da zorunludur; kayıt önce bu cihaza kaydedilir.":"İki imza da zorunludur; kayıt önce bu cihaza kaydedilir."}</span><button className="primary" onClick={save}><CheckCircle2 size={17}/> Denetimi kaydet</button></div></section>}
 {tab==="followup"&&<section className="panel"><div className="panel-heading"><div><h3>Uygunsuzluk takip tablosu</h3><p>Denetimlerde tespit edilen uygunsuzluklar · {followVisible.length} / {allFollowups.length} kayıt gösteriliyor</p></div><div className="row-actions"><button className="secondary" onClick={syncPending}><RefreshCw size={16}/> Senkronizasyonu kontrol et</button><label className="secondary excel-import"><Plus size={16}/> Excel aktar<input type="file" accept=".xlsx,.xls" onChange={e=>{importFollowups(e.target.files?.[0]);e.currentTarget.value=""}}/></label><button className="primary" onClick={exportFollowups}><ClipboardCheck size={16}/> Excel indir</button></div></div>
 <div className="follow-toolbar"><input value={followSearch} onChange={e=>setFollowSearch(e.target.value)} placeholder="Denetleyen, firma, PYP, sorumlu veya uygunsuzluk ara..."/><select value={followDistrict} onChange={e=>setFollowDistrict(e.target.value)}><option value="all">Tüm ilçeler</option>{followDistricts.map(d=><option key={d} value={d}>{d}</option>)}</select><select value={followStatus} onChange={e=>setFollowStatus(e.target.value)}><option value="all">Tüm durumlar</option><option value="open">Açık</option><option value="in_progress">Devam ediyor</option><option value="completed">Tamamlandı / İSG kontrolü</option><option value="closed">Kapatıldı</option><option value="late">Termin geçti</option></select></div>
 {allFollowups.length===0?<div className="empty"><CheckCircle2 size={34}/><strong>Henüz uygunsuzluk kaydı yok</strong><span>Yeni denetimlerde uygunsuzluk işaretlendiğinde burada listelenir.</span></div>:followVisible.length===0?<div className="empty"><AlertTriangle size={34}/><strong>Filtreye uygun kayıt bulunamadı</strong><span>Arama veya filtreleri değiştirerek tekrar deneyin.</span></div>:<div className="table-wrap follow-table-wrap"><table className="follow-table"><thead><tr>{["DENETLEYEN","DENETLEYENİN GÖREVİ","FİRMA","DENETİM TARİHİ","DENETİM SAATİ","EKİP/TAŞERON","İLÇE","PYPNO","ANA UYGUNSUZLUK","ALT UYGUNSUZLUK","AÇIKLAMA","TERMİN TARİHİ","KAPANIŞ TARİHİ","SONUÇ","ALINAN AKSİYON","ENERJİSA AKSİYON NO","CEZA TUTARI","Sorumlu Şantiye Şefi","Kritiklik Durumu"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{followVisible.map(({r,i})=>{const st=followState(i);const late=!!i.followupDueDate&&!i.isClosed&&i.followupDueDate<new Date().toISOString().slice(0,10);return <tr key={`${r.id}-${i.id}`} className={late?"late-row":""}><td>{r.inspector}</td><td>{getInspectorRole(r)}</td><td>{r.contractor}</td><td>{r.inspectionDate}</td><td>{r.createdAt?new Date(r.createdAt).toLocaleTimeString("tr-TR",{hour:"2-digit",minute:"2-digit"}):"—"}</td><td>{r.crew}</td><td>{r.region}</td><td>{r.projectCode}</td><td>{i.findingMain||"—"}</td><td>{i.findingSub||"—"}</td><td title={i.note}>{i.note||"—"}</td><td><input aria-label="Termin tarihi" type="date" value={i.followupDueDate||r.dueDate||""} onChange={e=>updateFollowup(r.id,i.id,{followupDueDate:e.target.value})}/></td><td>{i.closedAt?new Date(i.closedAt).toLocaleDateString("tr-TR"):"—"}</td><td><select aria-label="Sonuç" value={st} disabled={!!i.isClosed} onChange={e=>updateFollowup(r.id,i.id,{followupStatus:e.target.value as "open"|"in_progress"|"completed"})}><option value="open">Açık</option><option value="in_progress">Devam ediyor</option><option value="completed">Tamamlandı – İSG kontrolü</option><option value="closed" disabled>Kapatıldı</option></select>{!i.isClosed&&st==="completed"&&<button className="tiny-action" onClick={()=>{const who=prompt("Kapatmayı onaylayan İSG uzmanının adı:");if(who?.trim())updateFollowup(r.id,i.id,{isClosed:true,closedBy:who.trim(),closedAt:new Date().toISOString()})}}>İSG kapat</button>}</td><td><textarea aria-label="Alınan aksiyon" value={i.correctiveAction===i.note?"":(i.correctiveAction||"")} onChange={e=>updateFollowup(r.id,i.id,{correctiveAction:e.target.value})}/></td><td><input aria-label="Enerjisa aksiyon no" value={i.enerjisaActionNo||""} onChange={e=>updateFollowup(r.id,i.id,{enerjisaActionNo:e.target.value})}/></td><td><input aria-label="Ceza tutarı" value={i.penaltyAmount||""} onChange={e=>updateFollowup(r.id,i.id,{penaltyAmount:e.target.value})}/></td><td><input aria-label="Sorumlu şantiye şefi" value={i.siteChief||""} onChange={e=>updateFollowup(r.id,i.id,{siteChief:e.target.value})}/></td><td><select aria-label="Kritiklik durumu" value={i.criticality||""} onChange={e=>updateFollowup(r.id,i.id,{criticality:e.target.value})}><option value="">Seçiniz</option><option value="Kritik">Kritik</option><option value="Kritik Değil">Kritik Değil</option></select></td></tr>})}</tbody></table></div>}</section>}
 <footer><span>© EMİ İSG DENETİM · MVP v0.6.15</span><span><Smartphone size={14}/> Telefon ve bilgisayar uyumlu</span></footer></main></div>;
}
