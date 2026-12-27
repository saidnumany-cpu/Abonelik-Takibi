import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, CalendarDays, Edit3, Gift, Users } from "lucide-react";
import { paymentDaysInMonth, chargeOn, priceOn, parseDate, shareCount } from "./billing.js";
import { Spectrum, CountUp } from "./Spectrum.jsx";

const MONTHS = ["Ocak","Şubat","Mart","Nisan","Mayıs","Haziran","Temmuz","Ağustos","Eylül","Ekim","Kasım","Aralık"];
const WEEKDAYS = ["Pzt","Sal","Çar","Per","Cum","Cmt","Paz"];
const WEEKDAYS_LONG = ["Pazar","Pazartesi","Salı","Çarşamba","Perşembe","Cuma","Cumartesi"];

const wholeTl = (v) => Math.round(v).toLocaleString("tr-TR") + " ₺";
const exactTl = (v) => v.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ₺";
const SIGN = { USD: "$", EUR: "€" };
const priceText = ({ price, currency }) => (currency === "TRY" ? exactTl(price) : `${price.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} ${SIGN[currency] || currency}`);
// Bu gün, aboneliğin deneme süresinin bittiği (ilk ücretli) gün mü?
const isTrialEnd = (s, y, m, d) => { const t = parseDate(s.trialEnd); return Boolean(t && t.getFullYear() === y && t.getMonth() === m && t.getDate() === d); };

export default function Calendar({ subs, Logo, toTry, onEdit }) {
  const now = new Date();
  const todayKey = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

  const [view, setView] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [selected, setSelected] = useState(now.getDate());

  const isCurrentMonth = view.year === now.getFullYear() && view.month === now.getMonth();

  // Gün → o günkü ödemeler
  const byDay = useMemo(() => {
    const map = {};
    subs.forEach((s) => {
      paymentDaysInMonth(s, view.year, view.month).forEach((d) => (map[d] ||= []).push(s));
    });
    return map;
  }, [subs, view.year, view.month]);
  // Geçmiş aylarda o günkü fiyat gösterilir
  const dateOf = (d) => new Date(view.year, view.month, d);
  const amount = (s, d) => chargeOn(s, dateOf(d), toTry);
  const payments = useMemo(() => Object.entries(byDay).flatMap(([d, list]) => list.map((s) => ({ s, v: amount(s, Number(d)) }))), [byDay, toTry]);

  const monthTotal = useMemo(
    () => payments.reduce((sum, p) => sum + p.v, 0),
    [payments]
  );
  const paymentCount = payments.length;
  // Ayın dağılımı: abonelik başına bu ay ödenen toplam
  const monthSpectrum = useMemo(() => {
    const map = new Map();
    payments.forEach(({ s, v }) => { const x = map.get(s.id) || { s, v: 0 }; x.v += v; map.set(s.id, x); });
    return [...map.values()].sort((a, b) => b.v - a.v);
  }, [payments]);
  const glow = monthSpectrum.slice(0, 3).map((x) => x.s.color || "#2563eb");

  // Bu aydaki en yakın (bugün veya sonrası) ödeme günü
  const nextDay = useMemo(() => {
    const days = Object.keys(byDay).map(Number).sort((a, b) => a - b);
    return days.find((d) => new Date(view.year, view.month, d).getTime() >= todayKey) ?? null;
  }, [byDay, view, todayKey]);

  const firstOffset = (new Date(view.year, view.month, 1).getDay() + 6) % 7; // Pazartesi başlangıç
  const daysInMonth = new Date(view.year, view.month + 1, 0).getDate();
  const cells = [
    ...Array.from({ length: firstOffset }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7) cells.push(null);

  function goMonth(delta) {
    const d = new Date(view.year, view.month + delta, 1);
    setView({ year: d.getFullYear(), month: d.getMonth() });
    const isNowMonth = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    setSelected(isNowMonth ? now.getDate() : null);
  }
  function goToday() {
    setView({ year: now.getFullYear(), month: now.getMonth() });
    setSelected(now.getDate());
  }

  const selectedList = selected ? byDay[selected] || [] : [];
  const selectedDate = selected ? new Date(view.year, view.month, selected) : null;
  const selectedTotal = selectedList.reduce((sum, s) => sum + amount(s, selected), 0);

  return (
    <section className="calendarCard card" aria-label="Ödeme takvimi"
      style={{ "--g1": glow[0] || "#2563eb", "--g2": glow[1] || glow[0] || "#7c3aed", "--g3": glow[2] || glow[0] || "#db2777" }}>
      <header className="calHeader">
        <div className="calTitle">
          <CalendarDays size={20} aria-hidden="true" />
          <h2>{MONTHS[view.month]} <span>{view.year}</span></h2>
        </div>
        <div className="calSummary">
          <strong className="num" aria-label={wholeTl(monthTotal)}><CountUp value={monthTotal} whole /></strong>
          <span>{paymentCount ? `bu ay ${paymentCount} ödeme` : "bu ay ödeme yok"}</span>
        </div>
        <div className="calNav">
          {!isCurrentMonth && <button className="calToday" onClick={goToday}>Bugün</button>}
          <button className="calArrow" onClick={() => goMonth(-1)} aria-label="Önceki ay"><ChevronLeft size={20} aria-hidden="true" /></button>
          <button className="calArrow" onClick={() => goMonth(1)} aria-label="Sonraki ay"><ChevronRight size={20} aria-hidden="true" /></button>
        </div>
      </header>

      {monthSpectrum.length > 0 && <div className="calSpectrum"><Spectrum key={`${view.year}-${view.month}`} compact items={monthSpectrum} total={monthTotal} onPick={onEdit} title={`${MONTHS[view.month]} dağılımı`} legendCount={4} /></div>}

      <div className="calBody">
        <div className="calMonth">
          <div className="calWeekdays">{WEEKDAYS.map((w) => <span key={w}>{w}</span>)}</div>
          <div className="calGrid">
            {cells.map((day, i) => {
              if (!day) return <div className="calCell calBlank" key={`b${i}`} />;
              const list = byDay[day] || [];
              const time = new Date(view.year, view.month, day).getTime();
              const total = list.reduce((sum, s) => sum + amount(s, day), 0);
              const cls = [
                "calCell",
                list.length && "hasPay",
                time < todayKey && "isPast",
                time === todayKey && "isToday",
                day === nextDay && "isNext",
                day === selected && "isSelected",
              ].filter(Boolean).join(" ");
              return (
                <button
                  key={day}
                  className={cls}
                  onClick={() => setSelected(day)}
                  aria-pressed={day === selected}
                  aria-label={`${day} ${MONTHS[view.month]}${list.length ? `, ${list.length} ödeme, ${wholeTl(total)}` : ""}`}
                  style={list.length ? { "--pay": list[0].color } : undefined}
                >
                  <span className="calNum">{day}</span>
                  {list.length > 0 && (
                    <>
                      <span className="calLogos">
                        {list.slice(0, 3).map((s) => <Logo key={s.id} sub={s} size="xs" />)}
                        {list.length > 3 && <em>+{list.length - 3}</em>}
                      </span>
                      <span className="calDots">{list.slice(0, 4).map((s) => <i key={s.id} style={{ background: s.color }} />)}</span>
                      <span className="calAmount">{wholeTl(total)}</span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <aside className="calDetail" aria-live="polite" style={selectedList.length ? { "--dc": selectedList[0].color || "#64748b" } : undefined}>
          {selectedDate ? (
            <>
              <div className="calDetailHead">
                <span>{WEEKDAYS_LONG[selectedDate.getDay()]}</span>
                <h3>{selected} {MONTHS[view.month]}</h3>
              </div>
              {selectedList.length ? (
                <>
                  <ul className="calPayList">
                    {selectedList.map((s) => (
                      <li key={s.id}>
                        <Logo sub={s} size="sm" />
                        <div>
                          <strong>{s.name}</strong>
                          <span>
                            {isTrialEnd(s, view.year, view.month, selected) ? <><Gift size={13} aria-hidden="true" /> Deneme bitiyor · ilk ödeme</>
                              : shareCount(s) > 1 ? <><Users size={13} aria-hidden="true" /> {shareCount(s)} kişi · payın {exactTl(amount(s, selected))}</>
                              : s.card && s.card !== "Belirtilmedi" ? s.card : s.category}
                          </span>
                        </div>
                        <b>{priceText(priceOn(s, selectedDate))}</b>
                        <button className="calEdit" onClick={() => onEdit(s)} aria-label={`${s.name} düzenle`} title="Düzenle"><Edit3 size={16} aria-hidden="true" /></button>
                      </li>
                    ))}
                  </ul>
                  {selectedList.length > 1 && <div className="calDayTotal"><span>Gün toplamı</span><strong>{exactTl(selectedTotal)}</strong></div>}
                </>
              ) : (
                <p className="calEmpty">
                  Bu gün ödeme yok.
                  {nextDay && nextDay > selected && <> Sıradaki ödeme <button onClick={() => setSelected(nextDay)}>{nextDay} {MONTHS[view.month]}</button>.</>}
                </p>
              )}
            </>
          ) : (
            <p className="calEmpty">Ödemeleri görmek için takvimden bir gün seç.</p>
          )}
          {paymentCount > 0 && (
            <div className="calMonthList wideOnly">
              <h4>Ayın tüm ödemeleri</h4>
              <ul>
                {Object.keys(byDay).map(Number).sort((x, y) => x - y).flatMap((d) => byDay[d].map((s) => (
                  <li key={`${d}-${s.id}`}>
                    <button className={d === selected ? "isOn" : undefined} onClick={() => setSelected(d)}>
                      <span className="calMlDay num">{d}</span>
                      <Logo sub={s} size="xs" />
                      <span className="calMlName">{s.name}</span>
                      <b className="num">{priceText(priceOn(s, dateOf(d)))}</b>
                    </button>
                  </li>
                )))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}
