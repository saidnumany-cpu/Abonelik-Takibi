/* =========================================================
   Ödeme takvimi ve tutar hesapları — uygulamanın tek doğruluk kaynağı.
   Not: api/send-reminders.js aynı takvim mantığını sunucuda tekrar eder;
   burayı değiştirirsen orayı da güncelle.
   ========================================================= */

export const CYCLES = {
  weekly:     { label:"Haftalık", short:"Hafta", word:"haftalık", perMonth:52/12, months:0 },
  monthly:    { label:"Aylık",    short:"Aylık", word:"aylık",   perMonth:1,     months:1 },
  quarterly:  { label:"3 aylık",  short:"3 ay", word:"3 aylık",  perMonth:1/3,   months:3 },
  semiannual: { label:"6 aylık",  short:"6 ay", word:"6 aylık",  perMonth:1/6,   months:6 },
  yearly:     { label:"Yıllık",   short:"Yıllık", word:"yıllık", perMonth:1/12,  months:12 },
};
export const cycleOf = (s) => CYCLES[s?.cycle] ? s.cycle : "monthly";
export const cycleLabel = (cycle) => (CYCLES[cycle] || CYCLES.monthly).word;

export const STATUS = { active:"Aktif", paused:"Duraklatıldı", cancelled:"İptal edildi" };
export const statusOf = (s) => STATUS[s?.status] ? s.status : "active";
export const isActive = (s) => statusOf(s) === "active";

export const WEEKDAYS_LONG = ["Pazartesi","Salı","Çarşamba","Perşembe","Cuma","Cumartesi","Pazar"]; // ISO 1..7

/* ---------- Tarih yardımcıları (yerel saat, gün hassasiyeti) ---------- */
export function today(){ const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
export function isoDate(d){ return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
export function parseDate(str){
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str || ""); if(!m) return null;
  return new Date(Number(m[1]), Number(m[2])-1, Number(m[3]));
}
const daysInMonth = (y, m0) => new Date(y, m0+1, 0).getDate();
const isoWeekday = (d) => (d.getDay()+6)%7+1;
const DAY = 86400000;
export const daysBetween = (a, b) => Math.round((b - a) / DAY);

/* Bir aboneliğin belirli bir aydaki ödeme günleri (kısıt uygulanmadan).
   31 gibi günler kısa aylarda ayın son gününe kayar. */
function rawDaysInMonth(s, y, m0){
  const cycle = cycleOf(s);
  const dim = daysInMonth(y, m0);
  if(cycle === "weekly"){
    const wd = Math.min(Math.max(Number(s.paymentWeekday || 1),1),7);
    const out = [];
    for(let d=1; d<=dim; d++) if(isoWeekday(new Date(y,m0,d)) === wd) out.push(d);
    return out;
  }
  const day = Math.min(Math.max(Number(s.paymentDay || 1),1),31);
  const clamped = Math.min(day, dim);
  if(cycle === "monthly") return [clamped];
  const anchor = Math.min(Math.max(Number(s.paymentMonth || 1),1),12) - 1;
  const step = CYCLES[cycle].months;
  return (((m0 - anchor) % step) + step) % step === 0 ? [clamped] : [];
}

/* Ödemenin gerçekten olacağı tarih mi? Deneme süresi, başlangıç, iptal ve duraklatma dikkate alınır. */
function chargeable(s, date){
  const trial = parseDate(s.trialEnd);
  if(trial && date < trial) return false;
  const begin = parseDate(s.startDate);
  if(begin && date < begin) return false;
  const status = statusOf(s);
  if(status !== "active"){
    const stop = parseDate(status === "cancelled" ? s.cancelledAt : s.pausedAt);
    if(!stop || date >= stop) return false;
  }
  return true;
}

/* Gün listesi: belirli bir ayda ödeme yapılan günler */
export function paymentDaysInMonth(s, y, m0){
  return rawDaysInMonth(s, y, m0).filter(d => chargeable(s, new Date(y, m0, d)));
}

/* Bugünden (dahil) sonraki ilk ödeme tarihi; yoksa null */
export function nextPaymentDate(s, from = today()){
  if(!isActive(s)) return null;
  const trial = parseDate(s.trialEnd);
  const begin = parseDate(s.startDate);
  const start = new Date(Math.max(from, trial || 0, begin || 0));
  for(let i=0; i<=13; i++){
    const y = start.getFullYear(), m0 = start.getMonth() + i;
    const first = new Date(y, m0, 1);
    const d = paymentDaysInMonth(s, first.getFullYear(), first.getMonth())
      .map(day => new Date(first.getFullYear(), first.getMonth(), day))
      .find(date => date >= start);
    if(d) return d;
  }
  return null;
}
export function daysUntil(s){ const n = nextPaymentDate(s); return n ? daysBetween(today(), n) : Infinity; }

export function inTrial(s, at = today()){ const t = parseDate(s.trialEnd); return Boolean(t && t >= at); }
export function trialDaysLeft(s){ const t = parseDate(s.trialEnd); return t ? daysBetween(today(), t) : null; }

/* ---------- Tutarlar ---------- */
// "149,99", "149.99" ve "1.499,90" yazımlarını sayıya çevirir; geçersizse NaN
export function parsePrice(value){
  let t = String(value ?? "").replace(/[\s₺]/g, "");
  if(!t) return NaN;
  const comma = t.lastIndexOf(","), dot = t.lastIndexOf(".");
  if(comma > dot) t = t.replace(/\./g, "").replace(",", ".");
  else if(comma >= 0) t = t.replace(/,/g, "");
  else if(/^[1-9]\d{0,2}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  return /^\d+(\.\d*)?$|^\.\d+$/.test(t) ? Number(t) : NaN;
}
// Sayıyı form alanında Türkçe yazımla göster
export const priceInput = (n) => String(n ?? "").replace(".", ",");

export const shareCount = (s) => Math.max(1, Math.round(Number(s.shares || 1)));

/* Tek ödemede senin payın (TL) */
export function chargeTry(s, toTry){ return toTry(s.price, s.currency) / shareCount(s); }

/* Belirli bir gündeki fiyat: fiyat geçmişi varsa o gün geçerli olan kayıt */
export function priceOn(s, date){
  const now = { price: Number(s.price), currency: s.currency || "TRY" };
  const h = Array.isArray(s.priceHistory) ? s.priceHistory : [];
  if(h.length < 2) return now;
  const iso = isoDate(date);
  if(!h[h.length-1].date || iso >= h[h.length-1].date) return now;
  const past = [...h].reverse().find(x => !x.date || x.date <= iso) || h[0];
  return { price: Number(past.price), currency: past.currency || "TRY" };
}
/* Belirli bir gündeki ödemede senin payın (TL) */
export function chargeOn(s, date, toTry){ const p = priceOn(s, date); return toTry(p.price, p.currency) / shareCount(s); }

/* Ortalama aylık maliyet (TL, senin payın) — deneme süresindekiler ve pasifler 0 */
export function monthlyCost(s, toTry){
  if(!isActive(s) || inTrial(s)) return 0;
  return chargeTry(s, toTry) * CYCLES[cycleOf(s)].perMonth;
}
/* Deneme bitince ödenecek aylık maliyet */
export function monthlyCostAfterTrial(s, toTry){ return chargeTry(s, toTry) * CYCLES[cycleOf(s)].perMonth; }

/* Belirli bir yıldaki tahmini toplam harcama; her ödeme o günkü fiyatla hesaplanır */
export function yearSpend(s, year, toTry){
  const perMonth = Array(12).fill(0);
  let count = 0;
  for(let m0=0; m0<12; m0++){
    for(const d of paymentDaysInMonth(s, year, m0)){
      perMonth[m0] += chargeOn(s, new Date(year, m0, d), toTry); count++;
    }
  }
  return { total: perMonth.reduce((a,b)=>a+b,0), perMonth, count };
}

/* ---------- Fiyat geçmişi ----------
   priceHistory: [{ date:"YYYY-MM-DD" | null, price, currency }] — her kayıt o fiyatın başladığı gün. */
export function withPriceHistory(next, prev){
  const todayIso = isoDate(today());
  if(!prev) return [{ date: todayIso, price: next.price, currency: next.currency }];
  const history = Array.isArray(prev.priceHistory) && prev.priceHistory.length
    ? prev.priceHistory
    : [{ date: prev.startDate || null, price: Number(prev.price), currency: prev.currency || "TRY" }];
  const changed = Number(prev.price) !== Number(next.price) || (prev.currency || "TRY") !== next.currency;
  if(!changed) return history;
  // Aynı gün iki kez düzenlendiyse son kaydı güncelle
  const last = history[history.length-1];
  if(last?.date === todayIso) return [...history.slice(0,-1), { date: todayIso, price: next.price, currency: next.currency }];
  return [...history, { date: todayIso, price: next.price, currency: next.currency }];
}

/* Son fiyat değişikliği (aynı para biriminde). within: gün cinsinden pencere */
export function lastPriceChange(s, within = 365){
  const h = Array.isArray(s.priceHistory) ? s.priceHistory : [];
  if(h.length < 2) return null;
  const cur = h[h.length-1], prev = h[h.length-2];
  if(cur.currency !== prev.currency || !Number(prev.price)) return null;
  const date = parseDate(cur.date);
  if(!date || daysBetween(date, today()) > within) return null;
  const diff = Number(cur.price) - Number(prev.price);
  if(!diff) return null;
  return { from: Number(prev.price), to: Number(cur.price), currency: cur.currency, date, pct: diff / Number(prev.price) * 100 };
}

/* İptal edilenlerden aylık tasarruf ve iptal tarihinden bu yana toplam tasarruf */
export function savingsOf(s, toTry){
  if(statusOf(s) !== "cancelled") return { monthly:0, total:0 };
  const monthly = monthlyCostAfterTrial(s, toTry);
  const since = parseDate(s.cancelledAt);
  const months = since ? Math.max(0, daysBetween(since, today()) / 30.44) : 0;
  return { monthly, total: monthly * months };
}

/* ---------- Döviz kurları ---------- */
// İnternet yoksa ve hiç kur indirilmediyse kullanılan yaklaşık değerler
export const FALLBACK_RATES = { TRY:1, USD:48, EUR:55, date:null, source:"yaklaşık" };
const RATES_KEY = "abonelik-rates";
const RATES_MAX_AGE = 12 * 3600 * 1000;

export function readCachedRates(){
  try{
    const r = JSON.parse(localStorage.getItem(RATES_KEY) || "null");
    if(r && r.USD > 0 && r.EUR > 0) return { ...r, TRY:1 };
  }catch{}
  return FALLBACK_RATES;
}

async function fetchJson(url){
  const res = await fetch(url, { cache:"no-store" });
  if(!res.ok) throw new Error(String(res.status));
  return res.json();
}

/* Önce kendi /api/rates uç noktamız (sunucu önbellekli), olmazsa doğrudan ECB verisi */
export async function refreshRates({ force = false } = {}){
  const cached = readCachedRates();
  if(!force && cached.fetchedAt && Date.now() - cached.fetchedAt < RATES_MAX_AGE) return cached;
  const attempts = [
    async () => { const r = await fetchJson(`${import.meta.env.BASE_URL}api/rates`); return { USD:r.USD, EUR:r.EUR, date:r.date, source:r.source }; },
    async () => { const r = await fetchJson("https://api.frankfurter.dev/v1/latest?base=TRY&symbols=USD,EUR"); return { USD:1/r.rates.USD, EUR:1/r.rates.EUR, date:r.date, source:"ECB" }; },
  ];
  for(const attempt of attempts){
    try{
      const r = await attempt();
      if(r.USD > 0 && r.EUR > 0){
        const next = { TRY:1, ...r, fetchedAt: Date.now() };
        localStorage.setItem(RATES_KEY, JSON.stringify(next));
        return next;
      }
    }catch{}
  }
  return cached;
}
