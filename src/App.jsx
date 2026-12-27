import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import { CountUp, Spectrum } from "./Spectrum.jsx";
import {
  Plus, Search, Bell, Download, LayoutGrid, List, CalendarDays, LogIn, LogOut,
  Cloud, CloudOff, Upload, Check, User, ChevronRight, MoreHorizontal, X, RefreshCw, Inbox, CreditCard,
  Gift, PiggyBank, TrendingUp, Target, Sparkles, Users, Archive, Coins, PauseCircle, Clock3, AlertCircle, FlaskConical, Trash2, Repeat, Layers,
  Sun, Moon, MonitorSmartphone
} from "lucide-react";
import { firebaseReady } from "./config.js";
import SubscriptionSheet from "./SubscriptionSheet.jsx";
import {
  nextPaymentDate, daysUntil as daysUntilSub, cycleLabel, isActive, statusOf, inTrial, trialDaysLeft,
  monthlyCost as monthlyCostOf, monthlyCostAfterTrial, chargeTry, chargeOn, parsePrice, priceInput, shareCount, paymentDaysInMonth,
  withPriceHistory, lastPriceChange, savingsOf, isoDate, today, parseDate, readCachedRates, refreshRates
} from "./billing.js";
import { demoSubs } from "./demo.js";
import { Logo, Sheet, Segmented, detectPlatform } from "./ui.jsx";
import { getThemePref, setThemePref, resolveTheme } from "./theme.js";
// Bildirim kodu (firebase/messaging) ayrı parçada; ilk açılışı hızlandırır
const loadNotifications = () => import("./notifications");
const enableNotifications = (...args) => loadNotifications().then(m => m.enableNotifications(...args));
const startForegroundNotifications = () => loadNotifications().then(m => m.startForegroundNotifications());
// Ağır parçalar gerektiğinde yüklenir: takvim, yıllık özet ve Firebase
const Calendar = lazy(() => import("./Calendar.jsx"));
const YearSummary = lazy(() => import("./YearSummary.jsx"));
const cloudPromise = firebaseReady ? import("./cloud.js") : null;
const getCloud = () => cloudPromise || Promise.resolve(null);

const LOCAL_KEY = "abonelik-takip-local";
const BUDGET_KEY = "abonelik-budget";
// Girişli kullanıcının son bulut verisi: Firebase yüklenene kadar ekranı anında doldurur
const CLOUD_CACHE = "abonelik-cloud-cache";
function readCloudCache(){ try { const c = JSON.parse(localStorage.getItem(CLOUD_CACHE) || "null"); return c && c.user?.uid && Array.isArray(c.subs) ? c : null; } catch { return null; } }
const cache0 = firebaseReady ? readCloudCache() : null;
function readLocalSubs(){ try { const arr = JSON.parse(localStorage.getItem(LOCAL_KEY) || "null"); return Array.isArray(arr) ? arr : []; } catch { return []; } }

function money(v){ return v.toLocaleString("tr-TR",{minimumFractionDigits:2,maximumFractionDigits:2})+" ₺"; }
function moneyParts(v){ const [int,dec] = v.toLocaleString("tr-TR",{minimumFractionDigits:2,maximumFractionDigits:2}).split(","); return { int, dec }; }
function priceLabel(s){ return s.currency==="TRY" ? money(Number(s.price)) : `${Number(s.price).toLocaleString("tr-TR",{maximumFractionDigits:2})} ${s.currency==="USD"?"$":"€"}`; }
function shortDate(sub){ const d = nextPaymentDate(sub); return d ? d.toLocaleDateString("tr-TR",{day:"numeric",month:"long"}) : "—"; }
const dueText = (days) => days === 0 ? "bugün ödenecek" : days === 1 ? "yarın ödenecek" : Number.isFinite(days) ? `${days} gün sonra ödenecek` : "ödeme tarihi yok";
const LOGIN_ERRORS = {
  "auth/popup-blocked":"Tarayıcı giriş penceresini engelledi. İzin verip tekrar dene.",
  "auth/network-request-failed":"İnternet bağlantısı yok. Bağlanınca tekrar dene.",
  "auth/unauthorized-domain":"Bu adres giriş için yetkili değil.",
};
// Firestore yazmaları sunucu onayını bekler; çevrimdışıyken bu hiç gelmez.
// Kısa süre bekle, onay gelmezse "queued" dön: kayıt cihazda duruyor, bağlantı gelince gönderilir.
function settleWrite(write, onLateError){
  let late = false;
  write.catch(() => { if(late) onLateError(); });
  return Promise.race([
    write.then(() => "saved"),
    new Promise(resolve => setTimeout(() => { late = true; resolve("queued"); }, navigator.onLine ? 4000 : 300)),
  ]);
}
function dayLabel(days){ return days === 0 ? "Bugün" : days === 1 ? "Yarın" : `${days} gün`; }

const VIEWS = [
  { id:"ozet", label:"Özet", Icon:LayoutGrid },
  { id:"abonelikler", label:"Abonelikler", Icon:List },
  { id:"takvim", label:"Takvim", Icon:CalendarDays },
];
const viewFromHash = () => { const h = location.hash.replace("#",""); return VIEWS.some(v=>v.id===h) ? h : "ozet"; };

function DuePill({ days }){
  const tone = days <= 1 ? "pill pillDanger" : days <= 7 ? "pill pillWarn" : "pill";
  return <span className={tone}>{dayLabel(days)}</span>;
}

export default function App(){
  const [user,setUser]=useState(cache0?.user || null);
  const [subs,setSubs]=useState(() => cache0 ? cache0.subs : readLocalSubs());
  const [fb,setFb]=useState(null);
  const [query,setQuery]=useState("");
  const [categoryFilter,setCategoryFilter]=useState("Tümü");
  const [cardFilter,setCardFilter]=useState("Tümü");
  const [syncState,setSyncState]=useState(cache0 ? "syncing" : "local");
  const [sheet,setSheet]=useState({ open:false, editing:null });
  const [menuOpen,setMenuOpen]=useState(false);
  const [themePref,setThemePrefState]=useState(getThemePref);
  const changeTheme = (v) => { setThemePref(v); setThemePrefState(v); };
  const [,setSysTick]=useState(0);
  useEffect(() => { const m=window.matchMedia?.("(prefers-color-scheme: light)"); if(!m) return; const f=()=>setSysTick(x=>x+1); m.addEventListener("change",f); return ()=>m.removeEventListener("change",f); }, []);
  const [yearOpen,setYearOpen]=useState(false);
  const yearMounted=useRef(false); if(yearOpen) yearMounted.current=true; // ilk açılıştan sonra kapanış animasyonu için takılı kalır
  const [budgetOpen,setBudgetOpen]=useState(false);
  const [view,setViewState]=useState(viewFromHash);
  const [toast,setToast]=useState(null);
  const [pendingImport,setPendingImport]=useState(null);
  const [dayKey,setDayKey]=useState(() => isoDate(today()));
  const [rates,setRates]=useState(readCachedRates);
  const [budget,setBudget]=useState(() => Number(localStorage.getItem(BUDGET_KEY)) || 0);
  const toastTimer=useRef(null);
  const importRef=useRef(null);

  // Kurlar: önbellekteki değerle hemen aç, arka planda güncelle (gün değişince de)
  useEffect(() => { refreshRates().then(setRates); }, [dayKey]);
  // Uygulama açık kalırken gün değişirse "Bugün / Yarın" ve toplamlar yenilensin
  useEffect(() => {
    const check = () => setDayKey(isoDate(today()));
    const timer = setInterval(check, 30000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", check); window.removeEventListener("focus", check); };
  }, []);
  const toTry = useCallback((price,currency) => Number(price || 0) * (rates[currency || "TRY"] || 1), [rates]);

  // Sekmeler adres çubuğuna yazılır; tarayıcının geri tuşu beklendiği gibi çalışır
  useEffect(() => { const on = () => setViewState(viewFromHash()); window.addEventListener("hashchange", on); return () => window.removeEventListener("hashchange", on); }, []);
  function setView(id){ if(id === view) return; history.pushState(null, "", `#${id}`); setViewState(id); window.scrollTo({ top:0 }); }

  // Ana ekran kısayolları: /?action=new veya /?action=year
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const action = params.get("action");
    if(!action) return;
    if(action === "new") setSheet({ open:true, editing:null });
    if(action === "year") setYearOpen(true);
    history.replaceState(null, "", location.pathname + location.hash);
  }, []);

  useEffect(() => { getCloud().then(c => c && setFb(c)).catch(() => setSyncState(s => s === "syncing" ? "error" : s)); }, []);
  useEffect(() => {
    if(!fb) return;
    return fb.onAuthStateChanged(fb.auth, current => {
      if(current){ setUser(current); return; }
      setUser(null);
      if(localStorage.getItem(CLOUD_CACHE)){ localStorage.removeItem(CLOUD_CACHE); setSubs(readLocalSubs()); }
    });
  }, [fb]);
  useEffect(() => { startForegroundNotifications(); }, []);
  useEffect(() => {
    if(!user || !("Notification" in window) || Notification.permission !== "granted") return;
    if(sessionStorage.getItem("notification-token-refreshed") === user.uid) return;
    sessionStorage.setItem("notification-token-refreshed", user.uid);
    enableNotifications(user, { silent:true });
  }, [user]);

  useEffect(() => { if(!user) localStorage.setItem(LOCAL_KEY, JSON.stringify(subs)); }, [subs,user]);
  useEffect(() => {
    if(!user || !fb) return;
    setSyncState("syncing");
    const ref = fb.collection(fb.db, "users", user.uid, "subscriptions");
    const { uid, displayName, email, photoURL } = user;
    return fb.onSnapshot(ref, { includeMetadataChanges:true }, snap => {
      const { fromCache, hasPendingWrites } = snap.metadata;
      setSyncState(!fromCache && !hasPendingWrites ? "cloud" : navigator.onLine ? "syncing" : "offline");
      // Çevrimdışı açılışta boş önbellek, cihazdaki son listeyi silmesin
      if(fromCache && snap.empty && !hasPendingWrites && !navigator.onLine) return;
      const list = snap.docs.map(d => ({ id:d.id, ...d.data() }));
      setSubs(list);
      try { localStorage.setItem(CLOUD_CACHE, JSON.stringify({ user:{ uid, displayName, email, photoURL }, subs:list })); } catch {}
    }, () => setSyncState("error"));
  }, [user?.uid, fb]);
  useEffect(() => { if(!user) setSyncState("local"); }, [user]);
  // Bütçe: girişliyken hesapla birlikte eşitlenir
  useEffect(() => {
    if(!user || !fb) return;
    return fb.onSnapshot(fb.doc(fb.db, "users", user.uid), snap => { const b = Number(snap.data()?.monthlyBudget); if(b >= 0) setBudget(b || 0); }, () => {});
  }, [user?.uid, fb]);

  function showToast(message, isError = false){ clearTimeout(toastTimer.current); setToast({ message, isError }); toastTimer.current=setTimeout(() => setToast(null), isError ? 5000 : 2600); }
  const lateError = () => showToast("Son değişiklik buluta kaydedilemedi. Tekrar dene.", true);
  const savedText = (result, text) => result === "queued" ? `${text}. İnternet gelince eşitlenecek` : text;
  async function googleLogin(){
    const c = fb || await getCloud().catch(() => null); if(!c) return;
    try{ await c.signInWithPopup(c.auth, c.googleProvider); }
    catch(e){
      if(e?.code === "auth/popup-closed-by-user" || e?.code === "auth/cancelled-popup-request") return;
      showToast(LOGIN_ERRORS[e?.code] || "Giriş yapılamadı. Tekrar dene.", true);
    }
  }
  async function logout(){
    setMenuOpen(false);
    const c = fb || await getCloud(); if(!c) return;
    // Bekleyen değişiklikler gönderildiyse cihazdaki Firestore kopyasını sil; gönderilemediyse sonraki girişe kalsın
    const flushed = await Promise.race([c.waitForPendingWrites(c.db).then(() => true, () => false), new Promise(r => setTimeout(() => r(false), 3000))]);
    await c.signOut(c.auth);
    if(!flushed) return;
    try{ await c.terminate(c.db); await c.clearIndexedDbPersistence(c.db); }catch{}
    location.reload();
  }

  async function saveBudget(value){
    const v = Math.max(0, Number(value) || 0);
    setBudget(v);
    localStorage.setItem(BUDGET_KEY, String(v));
    let result = "saved";
    try{ if(user){ const c = await getCloud(); if(c) result = await settleWrite(c.setDoc(c.doc(c.db, "users", user.uid), { monthlyBudget: v }, { merge:true }), lateError); } }
    catch{ setBudgetOpen(false); showToast("Bütçe buluta kaydedilemedi. Tekrar dene.", true); return; }
    setBudgetOpen(false);
    showToast(savedText(result, v ? "Bütçe kaydedildi" : "Bütçe kaldırıldı"));
  }

  async function persistSub(sub){
    if(user){ const c = await getCloud(); return settleWrite(c.setDoc(c.doc(c.db,"users",user.uid,"subscriptions",sub.id), {...sub, updatedAt: c.serverTimestamp()}), lateError); }
    setSubs(current => current.some(item => item.id === sub.id) ? current.map(item => item.id === sub.id ? sub : item) : [...current, sub]);
    return "saved";
  }

  async function saveSub(form){
    const p = detectPlatform(form.name);
    const prev = sheet.editing;
    const todayIso = isoDate(today());
    const status = form.status || "active";
    const prevStatus = prev ? statusOf(prev) : "active";
    const { hasTrial, ...rest } = form;
    const sub = {
      ...rest,
      id: prev?.id || crypto.randomUUID(),
      name: form.name.trim(),
      price: parsePrice(form.price),
      cycle: form.cycle || "monthly",
      paymentDay: form.cycle === "weekly" ? Number(form.paymentDay || 1) : Number(form.paymentDay),
      paymentMonth: Number(form.paymentMonth || new Date().getMonth()+1),
      paymentWeekday: Number(form.paymentWeekday || 1),
      category: form.category.trim() || p?.category || "Dijital",
      card: form.card.trim() || "Belirtilmedi",
      color: form.color || p?.color || "#2563eb",
      iconType: form.iconType || "auto",
      customIcon: (form.customIcon || "").trim(),
      trialEnd: hasTrial ? form.trialEnd : "",
      shares: Math.max(1, Math.round(Number(form.shares) || 1)),
      status,
      startDate: form.startDate || "",
      cancelledAt: status === "cancelled" ? (prevStatus === "cancelled" && prev?.cancelledAt ? prev.cancelledAt : todayIso) : "",
      pausedAt: status === "paused" ? (prevStatus === "paused" && prev?.pausedAt ? prev.pausedAt : todayIso) : "",
    };
    sub.priceHistory = withPriceHistory(sub, prev);
    delete sub.updatedAt;
    const result = await persistSub(sub);
    setSheet({ open:false, editing:null });
    const hike = prev && sub.priceHistory.length > (prev.priceHistory?.length || 1) ? lastPriceChange(sub) : null;
    showToast(savedText(result,
      !prev ? "Abonelik eklendi"
      : status !== prevStatus ? (status === "cancelled" ? `${sub.name} iptal edildi olarak işaretlendi` : status === "paused" ? `${sub.name} duraklatıldı` : `${sub.name} yeniden aktif`)
      : hike ? `Fiyat değişimi kaydedildi (${hike.pct > 0 ? "+" : ""}%${Math.round(hike.pct)})`
      : "Abonelik güncellendi"
    ));
  }
  async function removeSub(sub){
    let result = "saved";
    if(user){ const c = await getCloud(); result = await settleWrite(c.deleteDoc(c.doc(c.db,"users",user.uid,"subscriptions",sub.id)), lateError); } else setSubs(current=>current.filter(s=>s.id!==sub.id));
    setSheet({ open:false, editing:null });
    showToast(savedText(result, `${sub.name} silindi`));
  }
  const openNew = () => setSheet({ open:true, editing:null });
  const openEdit = (sub) => setSheet({ open:true, editing:sub });

  const active=useMemo(()=>subs.filter(isActive),[subs,dayKey]);
  const archived=useMemo(()=>subs.filter(s=>!isActive(s)),[subs,dayKey]);
  const daysMap=useMemo(()=>new Map(active.map(s=>[s.id,daysUntilSub(s)])),[active]);
  const daysOf=s=>daysMap.get(s.id) ?? daysUntilSub(s);
  const monthlyCost=s=>monthlyCostOf(s,toTry);
  // Girişten önce bu cihazda eklenmiş ve bulutta henüz olmayan kayıtlar
  const pendingLocal=useMemo(()=>{
    if(!user || syncState!=="cloud") return [];
    const cloudIds=new Set(subs.map(s=>s.id));
    return readLocalSubs().filter(l=>l && l.id && l.name && !l.demo && !cloudIds.has(l.id));
  },[user,subs,syncState]);
  async function migrateLocal(){
    if(!user || !pendingLocal.length) return;
    const c = await getCloud(); if(!c) return;
    try{
      const result = await settleWrite(Promise.all(pendingLocal.map(sub=>c.setDoc(c.doc(c.db,"users",user.uid,"subscriptions",sub.id), {...sub, updatedAt:c.serverTimestamp()}))), lateError);
      showToast(savedText(result, `${pendingLocal.length} kayıt buluta aktarıldı`));
    }catch{ showToast("Kayıtlar aktarılamadı. Tekrar dene.", true); }
  }
  // Örnek veriler: yalnızca bu cihazda, giriş yapılmamışken
  const demoCount = user ? 0 : subs.filter(s=>s.demo).length;
  function loadDemo(){ setSubs(demoSubs()); showToast("Örnek veriler yüklendi"); }
  function clearDemo(){ setSubs(current=>current.filter(s=>!s.demo)); clearFilters(); showToast("Örnek veriler silindi"); }

  const categories=useMemo(()=>[...new Set(subs.map(s=>s.category).filter(Boolean))],[subs]);
  const cards=useMemo(()=>[...new Set(subs.map(s=>s.card||"Belirtilmedi"))],[subs]);
  const matches=(s)=>{
    const q=query.trim().toLocaleLowerCase("tr");
    const text=`${s.name} ${s.category} ${s.card}`.toLocaleLowerCase("tr");
    return text.includes(q) && (categoryFilter==="Tümü"||s.category===categoryFilter) && (cardFilter==="Tümü"||(s.card||"Belirtilmedi")===cardFilter);
  };
  const filtered=useMemo(()=>active.filter(matches).sort((a,b)=>daysOf(a)-daysOf(b)),[active,daysMap,query,categoryFilter,cardFilter]);
  const filteredArchived=useMemo(()=>archived.filter(matches),[archived,query,categoryFilter,cardFilter]);
  const filtersActive = query || categoryFilter!=="Tümü" || cardFilter!=="Tümü";
  const clearFilters = () => { setQuery(""); setCategoryFilter("Tümü"); setCardFilter("Tümü"); };

  const monthlyTotal=useMemo(()=>active.reduce((sum,s)=>sum+monthlyCost(s),0),[active,toTry]);
  const yearlyTotal=monthlyTotal*12;
  const paidCount=useMemo(()=>active.filter(s=>!inTrial(s)).length,[active]);
  const upcoming=useMemo(()=>[...active].sort((a,b)=>daysOf(a)-daysOf(b)).slice(0,6),[active,daysMap]);
  const categoryTotals=useMemo(()=>{ const map={}; active.forEach(s=>{ const v=monthlyCost(s); if(v) map[s.category]=(map[s.category]||0)+v; }); return Object.entries(map).sort((a,b)=>b[1]-a[1]); },[active,toTry]);
  const maxCat=Math.max(...categoryTotals.map(([,v])=>v),1);
  // Kategorinin rengi: o kategoride en çok tutan aboneliğin rengi
  const catColor=useMemo(()=>{ const best={}; active.forEach(s=>{ const v=monthlyCost(s); if(v && (!best[s.category] || v>best[s.category].v)) best[s.category]={ v, c:s.color||"#64748b" }; }); return Object.fromEntries(Object.entries(best).map(([k,x])=>[k,x.c])); },[active,toTry]);
  // Harcama spektrumu: her abonelik kendi renginde, payı kadar
  const spectrum=useMemo(()=>active.map(s=>({ s, v:monthlyCost(s) })).filter(x=>x.v>0).sort((a,b)=>b.v-a.v),[active,toTry]);
  const glow=spectrum.slice(0,3).map(x=>x.s.color||"#2563eb");
  const dueSoon=useMemo(()=>active.filter(s=>daysOf(s)<=7),[active,daysMap]);
  const dueSoonTotal=dueSoon.reduce((sum,s)=>sum+chargeTry(s,toTry),0);

  // Bu ayın ödeme akışı (tüm periyotlar, deneme ve durum dikkate alınır): ödenen / kalan
  const flow=useMemo(()=>{
    const now=new Date(); const y=now.getFullYear(); const m0=now.getMonth(); const todayNum=now.getDate();
    const dim=new Date(y, m0+1, 0).getDate();
    const items=subs.flatMap(s=>paymentDaysInMonth(s,y,m0).map(day=>({ s, day, amount:chargeOn(s,new Date(y,m0,day),toTry) }))).sort((a,b)=>a.day-b.day);
    const done=items.filter(i=>i.day<todayNum);
    return { items, today:todayNum, dim, monthName:now.toLocaleDateString("tr-TR",{month:"long"}).replace(/^./,c=>c.toLocaleUpperCase("tr")),
      total:items.reduce((t,i)=>t+i.amount,0), doneCount:done.length, paid:done.reduce((t,i)=>t+i.amount,0), left:items.filter(i=>i.day>=todayNum).reduce((t,i)=>t+i.amount,0) };
  },[subs,toTry,dayKey]);
  const thisMonthTotal=flow.total;
  const cardTotals=useMemo(()=>{ const map={}; active.forEach(s=>{ const k=s.card||"Belirtilmedi"; (map[k] ||= { total:0, count:0 }); map[k].total+=monthlyCost(s); map[k].count++; }); return Object.entries(map).sort((a,b)=>b[1].total-a[1].total); },[active,toTry]);
  const filteredMonthly=useMemo(()=>filtered.reduce((t,s)=>t+monthlyCost(s),0),[filtered,toTry]);
  const filteredSpectrum=useMemo(()=>filtered.map(s=>({ s, v:monthlyCost(s) })).filter(x=>x.v>0).sort((a,b)=>b.v-a.v),[filtered,toTry]);

  // İçgörüler
  const trials=useMemo(()=>active.filter(s=>inTrial(s)).sort((a,b)=>trialDaysLeft(a)-trialDaysLeft(b)),[active]);
  const hikes=useMemo(()=>active.map(s=>({ s, ch:lastPriceChange(s) })).filter(x=>x.ch && x.ch.pct>0).sort((a,b)=>b.ch.date-a.ch.date),[active]);
  const savings=useMemo(()=>archived.filter(s=>statusOf(s)==="cancelled").reduce((acc,s)=>{ const v=savingsOf(s,toTry); return { monthly:acc.monthly+v.monthly, total:acc.total+v.total, count:acc.count+1 }; },{ monthly:0, total:0, count:0 }),[archived,toTry]);
  const sharedCount=active.filter(s=>shareCount(s)>1).length;
  const budgetPct=budget ? thisMonthTotal/budget*100 : 0;
  const year=new Date().getFullYear();

  function download(blob,name){ const url=URL.createObjectURL(blob); const a=document.createElement("a"); a.href=url; a.download=name; a.click(); URL.revokeObjectURL(url); }
  function exportCsv(){
    const rows=[["Platform","Tutar","Para Birimi","Periyot","Ödeme Günü","Ödeme Ayı","Haftanın Günü","Kategori","Kart","Durum","Deneme Bitişi","Başlangıç","Kişi Sayısı","Senin Payın (TL)","Aylık Maliyet (TL)","İkon Tipi","İkon"],
      ...subs.map(s=>[s.name,priceInput(s.price),s.currency,s.cycle,s.cycle==="weekly"?"":s.paymentDay,s.paymentMonth||"",s.cycle==="weekly"?s.paymentWeekday:"",s.category,s.card,statusOf(s),s.trialEnd||"",s.startDate||"",shareCount(s),chargeTry(s,toTry).toFixed(2).replace(".",","),monthlyCostAfterTrial(s,toTry).toFixed(2).replace(".",","),s.iconType||"auto",s.customIcon||""])];
    // Türkçe Excel ve Numbers sütun ayracı olarak noktalı virgül, ondalık için virgül bekler
    const csv=rows.map(r=>r.map(c=>`"${String(c).replaceAll('"','""')}"`).join(";")).join("\r\n");
    download(new Blob(["﻿"+csv],{type:"text/csv;charset=utf-8"}),"abonelikler.csv"); showToast("CSV indirildi");
  }
  function exportJson(){ download(new Blob([JSON.stringify(subs,null,2)],{type:"application/json"}),"abonelikler-yedek.json"); showToast("Yedek indirildi"); }
  function importJson(e){
    const input=e.target; const file=input.files?.[0]; if(!file) return;
    const reader=new FileReader();
    reader.onload=async()=>{
      try{
        const parsed=JSON.parse(reader.result);
        if(!Array.isArray(parsed)){ showToast("Yedek okunamadı", true); return; }
        const arr=parsed.filter(s=>s && s.name && Number.isFinite(Number(s.price))).map(({updatedAt,...s})=>({...s, id:String(s.id||crypto.randomUUID()), price:Number(s.price)}));
        if(!arr.length){ showToast("Bu dosyada abonelik bulunamadı", true); return; }
        setMenuOpen(false);
        // Kayıt varken önce sor: hiçbir şey habersiz silinmesin
        if(subs.some(s=>!s.demo)) setPendingImport(arr); else await applyImport(arr, "merge");
      }catch{ showToast("Yedek okunamadı", true); }
      finally{ input.value=""; }
    };
    reader.readAsText(file);
  }

  async function applyImport(arr, mode){
    setPendingImport(null);
    try{
      let result = "saved";
      if(user){
        const c = await getCloud();
        result = await settleWrite(Promise.all(arr.map(s=>c.setDoc(c.doc(c.db,"users",user.uid,"subscriptions",s.id), {...s, updatedAt:c.serverTimestamp()}))), lateError);
      }else if(mode==="replace") setSubs(arr);
      else setSubs(current=>{ const ids=new Set(arr.map(s=>s.id)); return [...current.filter(s=>!s.demo && !ids.has(s.id)), ...arr]; });
      showToast(savedText(result, `${arr.length} kayıt içe aktarıldı`));
    }catch{ showToast("Yedek yüklenemedi. Tekrar dene.", true); }
  }

  const sync = user
    ? syncState==="cloud" ? { Icon:Cloud, label:"Senkronize", tone:"ok" }
      : syncState==="error" ? { Icon:CloudOff, label:"Bağlantı hatası", tone:"err" }
      : syncState==="offline" ? { Icon:CloudOff, label:"Çevrimdışı", tone:"local" }
      : { Icon:RefreshCw, label:"Eşitleniyor", tone:"busy" }
    : { Icon:CloudOff, label:"Bu cihazda", tone:"local" };
  const total = moneyParts(monthlyTotal);

  /* ---------- Görünümler ---------- */

  const overview = (
    <div className="stack ozetPage">
      <section className="hero card" aria-labelledby="hero-label"
        style={{ "--g1":glow[0]||"#2563eb", "--g2":glow[1]||glow[0]||"#7c3aed", "--g3":glow[2]||glow[0]||"#db2777" }}>
        <div className="heroMain">
          <span className="eyebrow" id="hero-label">Aylık toplam</span>
          <p className="heroValue num" aria-label={money(monthlyTotal)}><CountUp value={monthlyTotal}/></p>
          <p className="heroSub">{active.length ? `${paidCount} aktif abonelik${trials.length ? ` · ${trials.length} deneme` : ""}` : "Henüz abonelik yok"}</p>
          {active.length>0 && (budget ? (
            <button className={`budget${budgetPct>100 ? " isOver" : budgetPct>85 ? " isNear" : ""}`} onClick={()=>setBudgetOpen(true)}
              aria-label={`Bu ay bütçe: ${money(thisMonthTotal)} / ${money(budget)}, yüzde ${Math.round(budgetPct)}. Bütçeyi düzenle`}>
              <span className="budgetTop"><span><Target size={14} aria-hidden="true"/> Bu ay bütçe</span><span className="num">%{Math.round(budgetPct)}</span></span>
              <span className="budgetTrack"><motion.span className="budgetFill" initial={{scaleX:0}} animate={{scaleX:Math.min(budgetPct,100)/100}} transition={{duration:.5, ease:[.2,.8,.2,1]}}/></span>
              <span className="budgetSub num">{budgetPct>100 ? `${money(thisMonthTotal-budget)} aştın` : `${money(budget-thisMonthTotal)} kaldı`} · {money(budget)}</span>
            </button>
          ) : (
            <button className="btn btnLink budgetSet" onClick={()=>setBudgetOpen(true)}><Target size={16} aria-hidden="true"/> Aylık bütçe belirle</button>
          ))}
        </div>
        <dl className="stats">
          <div className="stat" style={{"--ic":"#60a5fa"}}><span className="statIcon" aria-hidden="true"><CalendarDays size={16}/></span><dt>Bu ay ödenecek</dt><dd className="num">{money(thisMonthTotal)}</dd></div>
          <div className="stat" style={{"--ic":"#fbbf24"}}><span className="statIcon" aria-hidden="true"><Clock3 size={16}/></span><dt>7 gün içinde</dt><dd className="num">{dueSoon.length} ödeme</dd>{dueSoon.length>0 && <span className="statNote num">{money(dueSoonTotal)}</span>}</div>
          <div className="stat" style={{"--ic":"#c084fc"}}><span className="statIcon" aria-hidden="true"><Repeat size={16}/></span><dt>Yıllık toplam</dt><dd className="num">{money(yearlyTotal)}</dd></div>
          <div className="stat wideOnly" style={{"--ic":"#34d399"}}><span className="statIcon" aria-hidden="true"><Layers size={16}/></span><dt>Abonelik başına</dt><dd className="num">{money(paidCount ? monthlyTotal/paidCount : 0)}</dd><span className="statSub">aylık ortalama</span></div>
        </dl>
        {spectrum.length>0 && <Spectrum items={spectrum} total={monthlyTotal} onPick={openEdit}/>}
      </section>

      {demoCount>0 && (
        <div className="banner" role="status">
          <FlaskConical size={20} aria-hidden="true"/>
          <p>Örnek verilere bakıyorsun. Tutarlar gerçek fiyat değildir.</p>
          <button className="btn btnGhost btnSm" onClick={clearDemo}><Trash2 size={16} aria-hidden="true"/> Örnekleri sil</button>
        </div>
      )}

      {pendingLocal.length>0 && (
        <div className="banner" role="status">
          <Cloud size={20} aria-hidden="true"/>
          <p>Bu cihazda bulutta olmayan <strong>{pendingLocal.length} kayıt</strong> var.</p>
          <button className="btn btnPrimary btnSm" onClick={migrateLocal}>Buluta aktar</button>
        </div>
      )}

      {budget>0 && budgetPct>100 && (
        <div className="banner bannerDanger" role="status">
          <Target size={20} aria-hidden="true"/>
          <p>{flow.monthName} ödemelerin bütçeni <strong className="num">{money(thisMonthTotal-budget)}</strong> aşıyor.</p>
          <button className="btn btnGhost btnSm" onClick={()=>{ clearFilters(); setView("abonelikler"); }}>Aboneliklere bak</button>
        </div>
      )}

      {subs.length>0 && (
        <div className="insights">
          {trials.length>0 && (
            <section className="card insight insightTrial" aria-labelledby="trial-title">
              <header className="insightHead"><Gift size={18} aria-hidden="true"/><h2 id="trial-title">Deneme süreleri</h2></header>
              <ul className="miniRows">
                {trials.slice(0,3).map(s => { const left=trialDaysLeft(s); return (
                  <li key={s.id}><button className="miniRow" onClick={()=>openEdit(s)}>
                    <Logo sub={s} size="xs"/><span className="grow">{s.name}</span>
                    <span className={left<=1 ? "pill pillDanger" : left<=3 ? "pill pillWarn" : "pill"}>{left===0 ? "Bugün bitiyor" : left===1 ? "Yarın bitiyor" : `${left} gün`}</span>
                  </button></li>
                ); })}
              </ul>
              <p className="insightFoot">Bitince ayda <strong className="num">{money(trials.reduce((t,s)=>t+monthlyCostAfterTrial(s,toTry),0))}</strong> eklenecek.</p>
            </section>
          )}
          {hikes.length>0 && (
            <section className="card insight insightHike" aria-labelledby="hike-title">
              <header className="insightHead"><TrendingUp size={18} aria-hidden="true"/><h2 id="hike-title">Son zamlar</h2></header>
              <ul className="miniRows">
                {hikes.slice(0,3).map(({s,ch}) => (
                  <li key={s.id}><button className="miniRow" onClick={()=>openEdit(s)}>
                    <Logo sub={s} size="xs"/><span className="grow">{s.name}</span>
                    <span className="pill pillDanger num">+%{Math.round(ch.pct)}</span>
                  </button></li>
                ))}
              </ul>
              <p className="insightFoot">Son 12 ayda {hikes.length} abonelik zamlandı.</p>
            </section>
          )}
          {savings.count>0 && (
            <section className="card insight insightSave" aria-labelledby="save-title">
              <header className="insightHead"><PiggyBank size={18} aria-hidden="true"/><h2 id="save-title">Tasarruf</h2></header>
              <p className="insightBig num">{money(savings.monthly)}<small> / ay</small></p>
              <p className="insightFoot">{savings.count} iptal · bugüne kadar yaklaşık <strong className="num">{money(savings.total)}</strong> cebinde kaldı.</p>
            </section>
          )}
          <button className="card insight insightYear" onClick={()=>setYearOpen(true)}>
            <header className="insightHead"><Sparkles size={18} aria-hidden="true"/><h2>{year} özetin</h2></header>
            <p className="insightFoot">Yıl boyunca ne kadar harcadın, en büyük kalem hangisi, zamlar ne getirdi?</p>
            <span className="insightCta">Özeti aç <ChevronRight size={16} aria-hidden="true"/></span>
          </button>
        </div>
      )}

      {!subs.length ? <EmptyStart onAdd={openNew} onDemo={user ? null : loadDemo}/> : (
        <div className="overviewGrid">
          <section className="card panel" aria-labelledby="up-title">
            <header className="cardHead"><h2 id="up-title">Sıradaki ödemeler</h2>
              <button className="btn btnLink" onClick={()=>{ clearFilters(); setView("abonelikler"); }}>Tümü <ChevronRight size={16} aria-hidden="true"/></button>
            </header>
            <ul className="rows">
              {upcoming.map((s,i) => (
                <li key={s.id} className={i>=5 ? "wideOnly" : undefined}>
                  <button className="row" onClick={()=>openEdit(s)}>
                    <Logo sub={s}/>
                    <span className="rowMain"><strong>{s.name}</strong><span>{inTrial(s) ? `Deneme ${parseDate(s.trialEnd).toLocaleDateString("tr-TR",{day:"numeric",month:"long"})} bitiyor` : shortDate(s)}</span></span>
                    <span className="rowEnd"><strong className="num">{priceLabel(s)}</strong><DuePill days={daysOf(s)}/></span>
                  </button>
                </li>
              ))}
            </ul>
            <footer className="panelFoot wideOnly"><span>{flow.monthName} ayında kalan</span><strong className="num">{money(flow.left)}</strong></footer>
          </section>

          <section className="card panel" aria-labelledby="cat-title">
            <header className="cardHead"><h2 id="cat-title">Kategoriler</h2><span className="muted">aylık</span></header>
            <ul className="bars">
              {categoryTotals.map(([c,v]) => (
                <li key={c}>
                  <button className="barRow" onClick={()=>{ clearFilters(); setCategoryFilter(c); setView("abonelikler"); }} aria-label={`${c}: ${money(v)}, toplamdaki payı yüzde ${monthlyTotal ? Math.round(v/monthlyTotal*100) : 0}. Bu kategorideki abonelikleri göster`}>
                    <span className="barTop"><span>{c}</span><span className="num">{money(v)}</span></span>
                    <span className="barTrack"><motion.span className="barFill" style={{"--bc":catColor[c]}} initial={{scaleX:0}} animate={{scaleX:v/maxCat}} transition={{duration:.5, ease:[.2,.8,.2,1]}}/></span>
                    <span className="barPct num">%{monthlyTotal ? Math.round(v/monthlyTotal*100) : 0}</span>
                  </button>
                </li>
              ))}
            </ul>
            <footer className="panelFoot wideOnly"><span>{categoryTotals.length} kategori · aylık</span><strong className="num">{money(monthlyTotal)}</strong></footer>
          </section>

          <div className="sideCol wideOnly">
            <section className="card" aria-labelledby="flow-title">
              <header className="cardHead"><h2 id="flow-title" >{flow.monthName} akışı</h2><span className="muted">{flow.doneCount}/{flow.items.length} ödendi</span></header>
              <div className="flowTrack" role="img" aria-label={`Ayın ${flow.today}. günü; ${flow.items.length} ödemenin ${flow.doneCount} tanesi geçti`}>
                <span className="flowProgress" style={{width:`${(flow.today-1)/(flow.dim-1)*100}%`}}/>
                {flow.items.map(({s,day}) => (
                  <i key={`${s.id}-${day}`} className={day<flow.today ? "isDone" : undefined} style={{left:`${(day-1)/(flow.dim-1)*100}%`, "--c":s.color}} title={`${day} · ${s.name}`}/>
                ))}
                <b style={{left:`${(flow.today-1)/(flow.dim-1)*100}%`}}/>
              </div>
              <div className="flowScale num"><span>1</span><span>Bugün · {flow.today}</span><span>{flow.dim}</span></div>
              <dl className="flowStats">
                <div><dt>Ödenen</dt><dd className="num">{money(flow.paid)}</dd></div>
                <div><dt>Kalan</dt><dd className="num">{money(flow.left)}</dd></div>
              </dl>
            </section>

            <section className="card panel" aria-labelledby="card-title">
              <header className="cardHead"><h2 id="card-title">Ödeme yöntemleri</h2><span className="muted">aylık</span></header>
              <ul className="payMethods">
                {cardTotals.map(([c,{total,count}]) => (
                  <li key={c}>
                    <button className="row" onClick={()=>{ clearFilters(); setCardFilter(c); setView("abonelikler"); }}>
                      <span className="pmIcon" aria-hidden="true"><CreditCard size={18}/></span>
                      <span className="rowMain"><strong>{c}</strong><span>{count} abonelik</span></span>
                      <span className="rowEnd"><strong className="num">{money(total)}</strong></span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}
    </div>
  );

  const list = (
    <div className="stack">
      <header className="pageHead">
        <div><h1 className="pageTitle">Abonelikler</h1><p className="muted">{active.length} aktif{archived.length ? ` · ${archived.length} arşivde` : ""} · aylık {money(monthlyTotal)}</p></div>
        <button className="btn btnPrimary hideMobile" onClick={openNew}><Plus size={18} aria-hidden="true"/> Abonelik ekle</button>
      </header>

      <div className={subs.length ? "listLayout" : undefined}>
      {subs.length>0 && (
        <aside className="listSide">
        <div className="toolbar">
          <label className="search">
            <Search size={18} aria-hidden="true"/>
            <span className="sr">Aboneliklerde ara</span>
            <input type="search" placeholder="Platform, kategori ya da kart ara" value={query} onChange={e=>setQuery(e.target.value)}/>
            {query && <button className="iconBtn iconBtnSm" onClick={()=>setQuery("")} aria-label="Aramayı temizle"><X size={16} aria-hidden="true"/></button>}
          </label>
          {cards.length>1 && (
            <label className="selectWrap">
              <span className="sr">Ödeme yöntemine göre filtrele</span>
              <select className="input" value={cardFilter} onChange={e=>setCardFilter(e.target.value)}>
                <option value="Tümü">Tüm kartlar</option>
                {cards.map(c=><option key={c} value={c}>{c}</option>)}
              </select>
            </label>
          )}
          <div className="chips" role="group" aria-label="Kategori filtresi">
            {["Tümü",...categories].map(c => (
              <button key={c} className={categoryFilter===c ? "chip isOn" : "chip"} aria-pressed={categoryFilter===c} onClick={()=>setCategoryFilter(c)}
                style={catColor[c] ? {"--cc":catColor[c]} : undefined}>{catColor[c] && <i className="chipDot" aria-hidden="true"/>}{c}</button>
            ))}
          </div>
        </div>
          {filteredSpectrum.length>0 && <Spectrum compact items={filteredSpectrum} total={filteredMonthly} onPick={openEdit} title={filtersActive ? "Filtredekilerin dağılımı" : "Aylık dağılım"} legendCount={3}/>}
          <dl className="sideSummary wideOnly">
            <div><dt>Gösterilen</dt><dd className="num">{filtered.length} / {active.length}</dd></div>
            <div><dt>Aylık tutar</dt><dd className="num">{money(filteredMonthly)}</dd></div>
            <div><dt>Yıllık tutar</dt><dd className="num">{money(filteredMonthly*12)}</dd></div>
          </dl>
        </aside>
      )}

      <div className="listMain">
      {!subs.length ? <EmptyStart onAdd={openNew} onDemo={user ? null : loadDemo}/> : filtered.length ? (
        <section className="card cardFlush" aria-label="Abonelik listesi">
          <ul className="rows">
            <AnimatePresence initial={false}>
              {filtered.map(s => {
                const days = daysOf(s);
                return (
                  <motion.li key={s.id} layout="position" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0, transition:{duration:.12}}}>
                    <button className="row rowLg rowTint" style={{"--c":s.color||"#64748b"}} onClick={()=>openEdit(s)} aria-label={`${s.name}, ${priceLabel(s)} ${cycleLabel(s.cycle)}${inTrial(s) ? ", deneme süresinde" : ""}, ${dueText(days)}. Düzenle`}>
                      <Logo sub={s}/>
                      <span className="rowMain">
                        <strong>{s.name}</strong>
                        <span className="rowMeta">
                          {inTrial(s) && <span className="tag tagTrial"><Gift size={12} aria-hidden="true"/> Deneme</span>}
                          {shareCount(s)>1 && <span className="tag"><Users size={12} aria-hidden="true"/> {shareCount(s)} kişi</span>}
                          {lastPriceChange(s)?.pct>0 && <span className="tag tagHike"><TrendingUp size={12} aria-hidden="true"/> %{Math.round(lastPriceChange(s).pct)}</span>}
                          <span>{[s.category, s.card && s.card!=="Belirtilmedi" ? s.card : null].filter(Boolean).join(" · ")}</span>
                        </span>
                      </span>
                      <span className="rowDate"><DuePill days={days}/><span className="muted">{shortDate(s)}</span></span>
                      <span className="rowEnd"><strong className="num">{priceLabel(s)}</strong><span className="muted">{shareCount(s)>1 ? `payın ${money(chargeTry(s,toTry))}` : cycleLabel(s.cycle)}</span></span>
                      <ChevronRight className="rowChevron" size={18} aria-hidden="true"/>
                    </button>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        </section>
      ) : (
        <div className="empty card">
          <Inbox size={28} aria-hidden="true"/>
          <p><strong>{filtersActive ? "Eşleşen abonelik yok." : "Aktif abonelik yok."}</strong></p>
          {filtersActive ? <button className="btn btnGhost" onClick={clearFilters}>Filtreleri temizle</button> : <button className="btn btnPrimary" onClick={openNew}><Plus size={18} aria-hidden="true"/> Abonelik ekle</button>}
        </div>
      )}
      {filtersActive && filtered.length>0 && <p className="muted center">{filtered.length} sonuç · <button className="btn btnLink inline" onClick={clearFilters}>filtreleri temizle</button></p>}
      {filteredArchived.length>0 && (
        <details className="archive card cardFlush">
          <summary><Archive size={18} aria-hidden="true"/><span className="grow">Arşiv <span className="muted">· {filteredArchived.length} abonelik</span></span>
            {savings.monthly>0 && <span className="pill pillOk num">ayda {money(savings.monthly)} tasarruf</span>}</summary>
          <ul className="rows">
            {filteredArchived.map(s => (
              <li key={s.id}>
                <button className="row rowLg isArchived" onClick={()=>openEdit(s)} aria-label={`${s.name}, ${statusOf(s)==="cancelled" ? "iptal edildi" : "duraklatıldı"}. Düzenle`}>
                  <Logo sub={s}/>
                  <span className="rowMain">
                    <strong>{s.name}</strong>
                    <span className="rowMeta">
                      <span className="tag">{statusOf(s)==="cancelled" ? <><X size={12} aria-hidden="true"/> İptal</> : <><PauseCircle size={12} aria-hidden="true"/> Duraklatıldı</>}</span>
                      <span>{(()=>{ const d=parseDate(statusOf(s)==="cancelled" ? s.cancelledAt : s.pausedAt); return d ? d.toLocaleDateString("tr-TR",{day:"numeric",month:"long",year:"numeric"}) : s.category; })()}</span>
                    </span>
                  </span>
                  <span className="rowEnd"><strong className="num">{priceLabel(s)}</strong><span className="muted">{cycleLabel(s.cycle)}</span></span>
                  <ChevronRight className="rowChevron" size={18} aria-hidden="true"/>
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      </div>
      </div>
    </div>
  );

  return <MotionConfig reducedMotion="user">
    <a href="#main" className="skip">İçeriğe geç</a>
    <div className="app">
      <header className="topbar">
        <div className="topbarInner">
          <div className="brand"><img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width="32" height="32"/><span>Abonelik Takip</span></div>
          <nav className="tabs tabsTop" aria-label="Bölümler">
            {VIEWS.map(({id,label,Icon}) => (
              <a key={id} href={`#${id}`} className={view===id ? "tab isOn" : "tab"} aria-current={view===id ? "page" : undefined}
                onClick={e=>{ e.preventDefault(); setView(id); }}>
                {view===id && <motion.span className="tabPill" layoutId="tabPill" transition={{type:"spring", stiffness:500, damping:38}}/>}
                <Icon size={18} aria-hidden="true"/>{label}</a>
            ))}
          </nav>
          <div className="topActions">
            <span className={`syncPill sync-${sync.tone}`} role="status"><sync.Icon size={16} aria-hidden="true"/><span>{sync.label}</span></span>
            {(() => { const isLight = resolveTheme(themePref) === "light"; return (
              <button className="iconBtn themeBtn" onClick={()=>changeTheme(isLight ? "dark" : "light")}
                aria-label={isLight ? "Gece moduna geç" : "Gündüz moduna geç"} title={isLight ? "Gece modu" : "Gündüz modu"}>
                {isLight ? <Moon size={20} aria-hidden="true"/> : <Sun size={20} aria-hidden="true"/>}
              </button>); })()}
            {user ? (
              <button className="avatarBtn" onClick={()=>setMenuOpen(true)} aria-label="Hesap ve ayarlar" aria-haspopup="dialog">
                {user.photoURL ? <img src={user.photoURL} alt="" referrerPolicy="no-referrer"/> : <User size={20} aria-hidden="true"/>}
              </button>
            ) : (
              <>
                {firebaseReady && <button className="btn btnGhost btnSm hideMobile" onClick={googleLogin}><LogIn size={18} aria-hidden="true"/> Google ile gir</button>}
                <button className="iconBtn" onClick={()=>setMenuOpen(true)} aria-label="Daha fazla" aria-haspopup="dialog"><MoreHorizontal size={22} aria-hidden="true"/></button>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="main" className="content" tabIndex={-1}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={view} initial={{opacity:0, y:6}} animate={{opacity:1, y:0}} exit={{opacity:0, transition:{duration:.1}}} transition={{duration:.2, ease:"easeOut"}}>
            {view==="ozet" && overview}
            {view==="abonelikler" && list}
            {view==="takvim" && <Suspense fallback={<div className="card calendarCard" style={{minHeight:480}} aria-busy="true"/>}><Calendar subs={subs} Logo={Logo} toTry={toTry} onEdit={openEdit}/></Suspense>}
          </motion.div>
        </AnimatePresence>
      </main>

      <nav className="tabs tabsBottom" aria-label="Bölümler">
        {VIEWS.slice(0,2).map(({id,label,Icon}) => (
          <a key={id} href={`#${id}`} className={view===id ? "tab isOn" : "tab"} aria-current={view===id ? "page" : undefined} onClick={e=>{ e.preventDefault(); setView(id); }}>{view===id && <motion.i className="tabDot" layoutId="tabDot" transition={{type:"spring", stiffness:500, damping:38}}/>}<Icon size={22} aria-hidden="true"/><span>{label}</span></a>
        ))}
        <button className="fab" onClick={openNew} aria-label="Abonelik ekle"><Plus size={26} aria-hidden="true"/></button>
        {VIEWS.slice(2).map(({id,label,Icon}) => (
          <a key={id} href={`#${id}`} className={view===id ? "tab isOn" : "tab"} aria-current={view===id ? "page" : undefined} onClick={e=>{ e.preventDefault(); setView(id); }}>{view===id && <motion.i className="tabDot" layoutId="tabDot" transition={{type:"spring", stiffness:500, damping:38}}/>}<Icon size={22} aria-hidden="true"/><span>{label}</span></a>
        ))}
        <button className="tab" onClick={()=>setMenuOpen(true)} aria-haspopup="dialog"><MoreHorizontal size={22} aria-hidden="true"/><span>Daha fazla</span></button>
      </nav>
    </div>

    <SubscriptionSheet open={sheet.open} editing={sheet.editing} onClose={()=>setSheet({open:false, editing:null})}
      onSave={saveSub} onDelete={removeSub} categories={categories} cards={cards.filter(c=>c!=="Belirtilmedi")}/>

    {(yearOpen || yearMounted.current) && <Suspense fallback={null}><YearSummary open={yearOpen} onClose={()=>setYearOpen(false)} subs={subs} toTry={toTry} year={year}/></Suspense>}
    <BudgetSheet open={budgetOpen} onClose={()=>setBudgetOpen(false)} budget={budget} thisMonth={thisMonthTotal} monthlyAvg={monthlyTotal} onSave={saveBudget}/>

    <Sheet open={menuOpen} onClose={()=>setMenuOpen(false)} title={user ? (user.displayName || "Hesabın") : "Ayarlar"} labelledBy="menu-title"
      description={user ? user.email : "Kayıtların şu an yalnızca bu cihazda."}>
      <div className="menu">
        {user ? (
          <>
            <button className="menuItem" onClick={()=>{ enableNotifications(user); }}><Bell size={20} aria-hidden="true"/><span><strong>Bildirimleri aç</strong><small>Ödeme gününden önce hatırlat</small></span></button>
            {pendingLocal.length>0 && <button className="menuItem" onClick={migrateLocal}><Cloud size={20} aria-hidden="true"/><span><strong>Buluta aktar</strong><small>{pendingLocal.length} yerel kayıt</small></span></button>}
          </>
        ) : firebaseReady && (
          <button className="menuItem" onClick={()=>{ setMenuOpen(false); googleLogin(); }}><LogIn size={20} aria-hidden="true"/><span><strong>Google ile gir</strong><small>Cihazların arasında eşitle, bildirim al</small></span></button>
        )}
        <p className="menuLabel">Görünüm</p>
        <div className="menuTheme">
          <Segmented label="Tema" name="theme" value={themePref} onChange={changeTheme} options={[
            { value:"light", label:<><Sun size={16} aria-hidden="true"/>Gündüz</> },
            { value:"dark", label:<><Moon size={16} aria-hidden="true"/>Gece</> },
            { value:"system", label:<><MonitorSmartphone size={16} aria-hidden="true"/>Sistem</> },
          ]}/>
        </div>
        <p className="menuLabel">Planlama</p>
        <button className="menuItem" onClick={()=>{ setMenuOpen(false); setBudgetOpen(true); }}><Target size={20} aria-hidden="true"/><span><strong>Aylık bütçe</strong><small>{budget ? `${money(budget)} · bu ay %${Math.round(budgetPct)}` : "Belirlenmedi"}</small></span></button>
        <button className="menuItem" onClick={()=>{ setMenuOpen(false); setYearOpen(true); }} disabled={!subs.length}><Sparkles size={20} aria-hidden="true"/><span><strong>{year} özetin</strong><small>Yıllık harcama, en büyük kalem, zamlar</small></span></button>
        <button className="menuItem" onClick={async()=>{ const r=await refreshRates({ force:true }); setRates(r); showToast(r.fetchedAt ? "Kurlar güncellendi" : "Kurlara ulaşılamadı"); }}>
          <Coins size={20} aria-hidden="true"/><span><strong>Döviz kurları</strong>
          <small className="num">1 $ = {rates.USD.toLocaleString("tr-TR",{maximumFractionDigits:2})} ₺ · 1 € = {rates.EUR.toLocaleString("tr-TR",{maximumFractionDigits:2})} ₺ · {rates.date ? `${parseDate(rates.date)?.toLocaleDateString("tr-TR",{day:"numeric",month:"short"}) || rates.date} (${rates.source})` : "yaklaşık değer"} · yenile</small></span></button>
        <p className="menuLabel">Veri</p>
        <button className="menuItem" onClick={exportCsv} disabled={!subs.length}><Download size={20} aria-hidden="true"/><span><strong>CSV olarak indir</strong><small>Excel ve Numbers için</small></span></button>
        <button className="menuItem" onClick={exportJson} disabled={!subs.length}><Download size={20} aria-hidden="true"/><span><strong>Yedek indir</strong><small>JSON dosyası</small></span></button>
        <button className="menuItem" onClick={()=>importRef.current?.click()}><Upload size={20} aria-hidden="true"/><span><strong>Yedekten geri yükle</strong><small>JSON dosyası seç</small></span></button>
        <input ref={importRef} type="file" accept="application/json" onChange={importJson} hidden/>
        {user && <><p className="menuLabel">Hesap</p><button className="menuItem menuDanger" onClick={logout}><LogOut size={20} aria-hidden="true"/><span><strong>Çıkış yap</strong></span></button></>}
      </div>
    </Sheet>

    <Sheet open={Boolean(pendingImport)} onClose={()=>setPendingImport(null)} title="Yedek nasıl yüklensin?" labelledBy="import-title"
      description={`Yedekte ${pendingImport?.length || 0}, uygulamada ${subs.filter(s=>!s.demo).length} kayıt var.`}
      footer={<div className="btnRow">
        {!user && <button className="btn btnGhost btnDangerText" onClick={()=>applyImport(pendingImport,"replace")}>Hepsini değiştir</button>}
        <button className="btn btnPrimary grow" onClick={()=>applyImport(pendingImport,"merge")}><Check size={18} aria-hidden="true"/> Birleştir</button>
      </div>}>
      <p className="muted"><strong>Birleştir</strong> mevcut kayıtlarını korur; aynı kayıt iki yerde de varsa yedekteki geçerli olur.{!user && <> <strong>Hepsini değiştir</strong> şu anki kayıtlarını siler, yalnızca yedektekiler kalır.</>}</p>
    </Sheet>

    <div className="toastRegion" aria-live="polite">
      <AnimatePresence>{toast && <motion.div className="toast" initial={{opacity:0,y:12}} animate={{opacity:1,y:0}} exit={{opacity:0,y:8,transition:{duration:.15}}}>{toast.isError ? <AlertCircle size={18} aria-hidden="true"/> : <Check size={18} aria-hidden="true"/>}{toast.message}</motion.div>}</AnimatePresence>
    </div>
  </MotionConfig>;
}

function EmptyStart({ onAdd, onDemo }){
  return (
    <div className="empty card emptyStart">
      <span className="emptyIcon" aria-hidden="true"><CalendarDays size={28}/></span>
      <h2>İlk aboneliğini ekle</h2>
      <p>Netflix, Spotify, iCloud… Ödeme günü yaklaşınca burada ve takvimde görünür.</p>
      <button className="btn btnPrimary" onClick={onAdd}><Plus size={18} aria-hidden="true"/> Abonelik ekle</button>
      {onDemo && <button className="btn btnLink" onClick={onDemo}>Örnek verilerle dene</button>}
    </div>
  );
}

function BudgetSheet({ open, onClose, budget, thisMonth, monthlyAvg, onSave }){
  const [value,setValue] = useState("");
  const [saving,setSaving] = useState(false);
  useEffect(() => { if(open){ setValue(budget ? priceInput(budget) : ""); setSaving(false); } }, [open, budget]);
  const v = parsePrice(value);
  async function submit(e){ e.preventDefault(); setSaving(true); await onSave(value === "" ? 0 : v); }
  return (
    <Sheet open={open} onClose={onClose} title="Aylık bütçe" labelledBy="budget-title" initialFocus="input"
      description="Bu ayki ödemelerin bu tutarı geçince Özet'te uyarı görürsün."
      footer={<div className="btnRow">
        {budget>0 && <button type="button" className="btn btnGhost" onClick={()=>onSave(0)} disabled={saving}>Kaldır</button>}
        <button type="submit" form="budget-form" className="btn btnPrimary grow" disabled={saving || (value !== "" && !(v > 0))}><Check size={18} aria-hidden="true"/> Kaydet</button>
      </div>}>
      <form id="budget-form" className="formStack" onSubmit={submit} noValidate>
        <label className="field">
          <span className="fieldLabel">Aylık limit (₺)</span>
          <input className="input num" type="text" autoComplete="off" inputMode="decimal" placeholder="Örn: 1500" value={value} onChange={e=>setValue(e.target.value)}/>
        </label>
        <dl className="flowStats">
          <div><dt>Bu ay ödenecek</dt><dd className="num">{money(thisMonth)}</dd></div>
          <div><dt>Aylık ortalama</dt><dd className="num">{money(monthlyAvg)}</dd></div>
        </dl>
        {v > 0 && <p className={thisMonth > v ? "fieldError" : "fieldHint"}>{thisMonth > v ? `Bu ay ${money(thisMonth - v)} aşıyorsun.` : `Bu ay ${money(v - thisMonth)} payın kalıyor.`}</p>}
      </form>
    </Sheet>
  );
}

