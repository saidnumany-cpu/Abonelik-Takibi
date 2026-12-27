// "Örnek verilerle dene" için kurgusal kayıtlar. Tutarlar gerçek fiyat değildir.
// Tarihler bugüne göre hesaplanır; örnek her zaman güncel görünür. demo:true olanlar buluta aktarılmaz.
import { isoDate, today } from "./billing.js";
import { findBrand } from "./ui.jsx";

const shift = (days) => { const d = today(); d.setDate(d.getDate() + days); return d; };

export function demoSubs(){
  const start = isoDate(new Date(today().getFullYear() - 1, 0, 1));
  const make = (id, name, price, dueIn, extra = {}) => {
    const due = shift(dueIn), brand = findBrand(name);
    return {
      id:`demo-${id}`, demo:true, name, price, currency:"TRY", cycle:"monthly",
      paymentDay:due.getDate(), paymentMonth:due.getMonth()+1, paymentWeekday:(due.getDay()+6)%7+1,
      category:brand?.category || "Dijital", card:"Banka kartı", color:brand?.color || "#2563eb",
      iconType:"auto", customIcon:"", trialEnd:"", shares:1, status:"active", startDate:start,
      cancelledAt:"", pausedAt:"", priceHistory:[{ date:start, price, currency:extra.currency || "TRY" }], ...extra,
    };
  };
  return [
    make(1, "Netflix", 240, 1, { priceHistory:[{ date:start, price:200, currency:"TRY" }, { date:isoDate(shift(-60)), price:240, currency:"TRY" }] }),
    make(2, "Spotify Premium", 100, 4),
    make(3, "YouTube Premium", 160, 9, { shares:4, card:"Kredi kartı" }),
    make(4, "Figma", 15, 12, { currency:"USD", card:"Kredi kartı" }),
    make(5, "iCloud+", 50, 17),
    make(6, "Spor salonu", 900, 22, { category:"Sağlık", color:"#16a34a", iconType:"emoji", customIcon:"🏋️", card:"Kredi kartı" }),
    make(7, "Duolingo Super", 600, 45, { cycle:"yearly" }),
    make(8, "Notion", 200, 3, { trialEnd:isoDate(shift(3)), startDate:isoDate(shift(-11)) }),
    make(9, "Disney+", 150, 6, { status:"cancelled", cancelledAt:isoDate(shift(-75)) }),
  ];
}
