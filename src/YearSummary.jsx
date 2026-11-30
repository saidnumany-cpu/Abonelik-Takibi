import { useMemo, useState } from "react";
import { Share2, Check, TrendingUp, PiggyBank, CalendarDays, Crown, Tag } from "lucide-react";
import { Sheet, Logo } from "./ui.jsx";
import { yearSpend, lastPriceChange, savingsOf, CYCLES, cycleOf, shareCount, parseDate } from "./billing.js";

const MONTHS = ["Ocak","Şubat","Mart","Nisan","Mayıs","Haziran","Temmuz","Ağustos","Eylül","Ekim","Kasım","Aralık"];
const tl = (v) => Math.round(v).toLocaleString("tr-TR") + " ₺";

export function computeYear(subs, toTry, year){
  const rows = subs.map(s => ({ s, ...yearSpend(s, year, toTry) })).filter(r => r.count > 0);
  const total = rows.reduce((t,r) => t + r.total, 0);
  const payments = rows.reduce((t,r) => t + r.count, 0);
  const perMonth = Array(12).fill(0);
  rows.forEach(r => r.perMonth.forEach((v,i) => perMonth[i] += v));
  const busiest = perMonth.reduce((best,v,i) => v > perMonth[best] ? i : best, 0);
  const byCat = {};
  rows.forEach(r => { const c = r.s.category || "Diğer"; byCat[c] = (byCat[c] || 0) + r.total; });
  const topCat = Object.entries(byCat).sort((a,b) => b[1]-a[1])[0] || null;
  const sorted = [...rows].sort((a,b) => b.total - a.total);
  const hikes = subs.map(s => ({ s, ch: lastPriceChange(s, 400) }))
    .filter(({ch}) => ch && ch.pct > 0 && ch.date.getFullYear() === year)
    .map(({s,ch}) => ({ s, ch, extra: (toTry(ch.to, ch.currency) - toTry(ch.from, ch.currency)) / shareCount(s) * CYCLES[cycleOf(s)].perMonth * 12 }));
  const cancelled = subs.filter(s => s.status === "cancelled" && parseDate(s.cancelledAt)?.getFullYear() === year);
  const savedMonthly = cancelled.reduce((t,s) => t + savingsOf(s, toTry).monthly, 0);
  const shared = rows.filter(r => shareCount(r.s) > 1);
  const sharedSaved = shared.reduce((t,r) => t + r.total * (shareCount(r.s) - 1), 0);
  return { year, rows: sorted, total, payments, perMonth, busiest, topCat, byCatCount: Object.keys(byCat).length, hikes, cancelled, savedMonthly, sharedSaved };
}

export default function YearSummary({ open, onClose, subs, toTry, year }){
  const data = useMemo(() => computeYear(subs, toTry, year), [subs, toTry, year]);
  const [shared,setShared] = useState(false);
  const maxMonth = Math.max(...data.perMonth, 1);
  const top = data.rows[0];

  async function share(){
    const lines = [
      `${year} abonelik özetim`,
      `Toplam: ${tl(data.total)} (${data.payments} ödeme)`,
      top && `En büyük kalem: ${top.s.name} · ${tl(top.total)}`,
      data.topCat && `En çok harcanan kategori: ${data.topCat[0]}`,
      `Günde ortalama ${tl(data.total / 365)}`,
    ].filter(Boolean).join("\n");
    try{
      if(navigator.share) await navigator.share({ title:`${year} abonelik özetim`, text: lines });
      else { await navigator.clipboard.writeText(lines); setShared(true); setTimeout(() => setShared(false), 2000); }
    }catch{}
  }

  return (
    <Sheet open={open} onClose={onClose} title={`${year} özetin`} labelledBy="year-title"
      description="Kayıtlı aboneliklerinden hesaplanan tahmini yıl toplamı."
      footer={data.rows.length ? <div className="btnRow"><button className="btn btnPrimary grow" onClick={share}>{shared ? <><Check size={18} aria-hidden="true"/> Kopyalandı</> : <><Share2 size={18} aria-hidden="true"/> Özeti paylaş</>}</button></div> : null}>
      {!data.rows.length ? <p className="muted">Bu yıl için hesaplanacak ödeme yok.</p> : (
        <div className="wrapped">
          <section className="wSlide wHero">
            <span className="wEyebrow">{year} boyunca aboneliklere</span>
            <p className="wBig num">{tl(data.total)}</p>
            <p className="wSub">{data.payments} ödeme · ayda ortalama {tl(data.total / 12)} · günde {tl(data.total / 365)}</p>
          </section>

          {top && (
            <section className="wSlide">
              <span className="wEyebrow"><Crown size={14} aria-hidden="true"/> En büyük kalem</span>
              <div className="wTop">
                <Logo sub={top.s} size="lg"/>
                <div><strong>{top.s.name}</strong><span className="num">{tl(top.total)} · toplamın %{Math.round(top.total / data.total * 100)}'i</span></div>
              </div>
              <ol className="wRank">
                {data.rows.slice(1, 5).map((r,i) => (
                  <li key={r.s.id}><span className="num">{i+2}</span><Logo sub={r.s} size="xs"/><span>{r.s.name}</span><b className="num">{tl(r.total)}</b></li>
                ))}
              </ol>
            </section>
          )}

          <section className="wSlide">
            <span className="wEyebrow"><CalendarDays size={14} aria-hidden="true"/> Aylara göre</span>
            <div className="wChart" role="img" aria-label={`En yoğun ay ${MONTHS[data.busiest]}: ${tl(data.perMonth[data.busiest])}`}>
              {data.perMonth.map((v,i) => (
                <div key={i} className={i === data.busiest ? "wBar isTop" : "wBar"}>
                  <i style={{ height: `${Math.max(4, v / maxMonth * 100)}%` }}/>
                  <span>{MONTHS[i].slice(0,1)}</span>
                </div>
              ))}
            </div>
            <p className="wSub">En yoğun ay <strong>{MONTHS[data.busiest]}</strong>: {tl(data.perMonth[data.busiest])}</p>
          </section>

          {data.topCat && (
            <section className="wSlide">
              <span className="wEyebrow"><Tag size={14} aria-hidden="true"/> Favori kategori</span>
              <p className="wMid">{data.topCat[0]}</p>
              <p className="wSub">{tl(data.topCat[1])} · {data.byCatCount} kategori içinde ilk sırada</p>
            </section>
          )}

          {data.hikes.length > 0 && (
            <section className="wSlide wWarn">
              <span className="wEyebrow"><TrendingUp size={14} aria-hidden="true"/> Bu yılın zamları</span>
              <p className="wMid">{data.hikes.length} abonelik zamlandı</p>
              <p className="wSub">Yıllık ek yük yaklaşık {tl(data.hikes.reduce((t,h) => t + h.extra, 0))}: {data.hikes.map(h => `${h.s.name} +%${Math.round(h.ch.pct)}`).join(", ")}</p>
            </section>
          )}

          {(data.savedMonthly > 0 || data.sharedSaved > 0) && (
            <section className="wSlide wOk">
              <span className="wEyebrow"><PiggyBank size={14} aria-hidden="true"/> Kazandıkların</span>
              {data.savedMonthly > 0 && <p className="wMid">{data.cancelled.length} iptal · ayda {tl(data.savedMonthly)}</p>}
              {data.sharedSaved > 0 && <p className="wSub">Paylaşarak bu yıl {tl(data.sharedSaved)} ödemekten kurtuldun.</p>}
            </section>
          )}
        </div>
      )}
    </Sheet>
  );
}
