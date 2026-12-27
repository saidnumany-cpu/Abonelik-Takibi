import { useEffect, useRef, useState } from "react";
import { Check, Plus, Trash2, Loader2, AlertCircle, Users, Gift, History, TrendingUp, TrendingDown } from "lucide-react";
import { Sheet, Segmented, Logo, detectPlatform, findBrand, BRANDS } from "./ui.jsx";
import { CYCLES, STATUS, WEEKDAYS_LONG, isoDate, parseDate, today, statusOf, parsePrice, priceInput } from "./billing.js";
import { TEMPLATES } from "./templates.js";

const monthNames = ["Ocak","Şubat","Mart","Nisan","Mayıs","Haziran","Temmuz","Ağustos","Eylül","Ekim","Kasım","Aralık"];
const SWATCHES = ["#2563eb","#7c3aed","#db2777","#e11d48","#ea580c","#ca8a04","#16a34a","#0891b2","#475569"];
const DEFAULT_CATEGORIES = ["Film/Dizi","Müzik","Video","Bulut","Yapay Zeka","Tasarım","Oyun","Alışveriş","Eğitim","Verimlilik","Sosyal","Güvenlik","Sağlık","Dijital"];
// Hazır logosu olmayan abonelikler için tek dokunuşla emoji
const EMOJIS = ["📺","🎬","🎵","🎧","🎮","☁️","🤖","🎨","📚","💪","🏋️","🧘","📰","🛒","🍔","☕","🚗","📱","💡","🔒","🏠","🐶","✈️","⭐"];
const CUR_SIGN = { TRY:"₺", USD:"$", EUR:"€" };

const isoWeekdayToday = () => (new Date().getDay()+6)%7+1;

export const emptyForm = () => ({
  name:"", price:"", currency:"TRY", cycle:"monthly", paymentDay:"",
  paymentMonth:new Date().getMonth() + 1, paymentWeekday:isoWeekdayToday(),
  category:"Dijital", card:"", color:"#2563eb", iconType:"auto", customIcon:"",
  hasTrial:false, trialEnd:"", startDate:isoDate(today()), shares:"1", status:"active"
});

function validate(f){
  const e = {};
  if(!f.name.trim()) e.name = "Platform adını yaz.";
  if(!(parsePrice(f.price) > 0)) e.price = "0'dan büyük bir tutar gir. Örn: 149,99";
  if(f.cycle !== "weekly"){
    const d = Number(f.paymentDay);
    if(!f.paymentDay || !Number.isInteger(d) || d < 1 || d > 31) e.paymentDay = "1 ile 31 arasında bir gün gir.";
  }
  if(f.hasTrial && !parseDate(f.trialEnd)) e.trialEnd = "Denemenin bittiği günü seç.";
  if(f.startDate && f.startDate > isoDate(today())) e.startDate = "Başlangıç bugünden sonra olamaz.";
  const sh = Number(f.shares);
  if(!Number.isInteger(sh) || sh < 1 || sh > 50) e.shares = "1 ile 50 arasında bir kişi sayısı gir.";
  if(f.iconType === "image" && f.customIcon && !/^https?:\/\//i.test(f.customIcon.trim())) e.customIcon = "Adres http:// ya da https:// ile başlamalı.";
  return e;
}

const fmtPrice = (p, c) => `${Number(p).toLocaleString("tr-TR",{maximumFractionDigits:2})} ${CUR_SIGN[c] || c}`;

export default function SubscriptionSheet({ open, editing, onClose, onSave, onDelete, categories, cards }){
  const [form,setForm] = useState(emptyForm);
  const [errors,setErrors] = useState({});
  const [saving,setSaving] = useState(false);
  const [confirmDelete,setConfirmDelete] = useState(false);
  const formRef = useRef(null);
  const looksRef = useRef(null);

  useEffect(() => {
    if(!open) return;
    setErrors({}); setSaving(false); setConfirmDelete(false);
    setForm(editing
      ? { ...emptyForm(), ...editing,
          price:priceInput(editing.price), startDate:editing.startDate || "", paymentDay:String(editing.paymentDay || ""),
          paymentMonth:Number(editing.paymentMonth) || new Date().getMonth()+1,
          paymentWeekday:Number(editing.paymentWeekday) || isoWeekdayToday(),
          card: editing.card === "Belirtilmedi" ? "" : (editing.card || ""),
          hasTrial: Boolean(editing.trialEnd), trialEnd: editing.trialEnd || "",
          shares: String(editing.shares || 1), status: statusOf(editing) }
      : emptyForm());
  }, [open, editing]);

  const set = (patch) => { setForm(f => ({ ...f, ...patch })); setErrors(e => { const n = { ...e }; Object.keys(patch).forEach(k => delete n[k]); return n; }); };

  // "Görünüm" bölümünü açıp istenen ikon türüne geçer
  function chooseIcon(type){
    set({ iconType:type, customIcon:"" });
    const d = looksRef.current; if(d){ d.open = true; setTimeout(() => { d.scrollIntoView({ block:"nearest", behavior:"smooth" }); if(type==="image") d.querySelector('[name="customIcon"]')?.focus(); }, 30); }
  }

  function handleName(value){
    const p = detectPlatform(value);
    set(p ? { name:value, category:p.category, color:p.color } : { name:value });
  }

  function applyTemplate(t){
    const p = detectPlatform(t.name);
    set({ name:t.name, currency:t.currency, cycle:t.cycle, category:p?.category || "Dijital", color:p?.color || "#2563eb" });
    setTimeout(() => formRef.current?.querySelector('[name="price"]')?.focus(), 30);
  }

  // Deneme bitiş tarihi seçilince ilk ödeme o gün olur
  function handleTrialEnd(value){
    const d = parseDate(value);
    set(d ? { trialEnd:value, paymentDay:String(d.getDate()), paymentMonth:d.getMonth()+1, paymentWeekday:(d.getDay()+6)%7+1 } : { trialEnd:value });
  }

  async function submit(e){
    e.preventDefault();
    const errs = validate(form);
    setErrors(errs);
    if(Object.keys(errs).length){
      const first = Object.keys(errs)[0];
      formRef.current?.querySelector(`[name="${first}"]`)?.focus();
      return;
    }
    setSaving(true);
    try{ await onSave(form); }
    catch{ setSaving(false); setErrors({ form:"Kaydedilemedi. Bağlantını kontrol edip tekrar dene." }); }
  }

  async function doDelete(){
    setSaving(true);
    try{ await onDelete(editing); }
    catch{ setSaving(false); setErrors({ form:"Silinemedi. Tekrar dene." }); }
  }

  const err = (k) => errors[k] ? { "aria-invalid":true, "aria-describedby":`${k}-err` } : {};
  const Msg = ({ k }) => errors[k] ? <p className="fieldError" id={`${k}-err`}><AlertCircle size={14} aria-hidden="true"/>{errors[k]}</p> : null;
  const categoryOptions = [...new Set([...categories, ...DEFAULT_CATEGORIES])];
  const preview = { ...form, name: form.name || "?" };

  const shares = Math.max(1, Number(form.shares) || 1);
  const price = parsePrice(form.price);
  const myShare = price > 0 && shares > 1 ? price / shares : null;
  const priceChanged = editing && price > 0 && (price !== Number(editing.price) || form.currency !== (editing.currency || "TRY"));
  const changePct = priceChanged && form.currency === (editing.currency || "TRY") && Number(editing.price) ? (price - Number(editing.price)) / Number(editing.price) * 100 : null;
  const history = Array.isArray(editing?.priceHistory) ? editing.priceHistory : [];
  const needsMonth = form.cycle === "yearly" || form.cycle === "quarterly" || form.cycle === "semiannual";
  const showTemplates = !editing && !form.name.trim();
  const brand = findBrand(form.name);
  const noLogo = form.name.trim().length >= 2 && !brand && form.iconType === "auto";

  const footer = confirmDelete ? (
    <div className="confirmRow" role="alert">
      <p><strong>{editing?.name}</strong> silinsin mi? Bu işlem geri alınamaz. Sadece bıraktıysan <em>İptal edildi</em> olarak işaretlemek tasarruf hesabını korur.</p>
      <div className="btnRow">
        <button type="button" className="btn btnGhost" onClick={() => setConfirmDelete(false)} disabled={saving}>Vazgeç</button>
        <button type="button" className="btn btnDanger" onClick={doDelete} disabled={saving}>
          {saving ? <Loader2 className="spin" size={18} aria-hidden="true"/> : <Trash2 size={18} aria-hidden="true"/>} Sil
        </button>
      </div>
    </div>
  ) : (
    <div className="btnRow">
      {editing && <button type="button" className="btn btnGhost btnDangerText" onClick={() => setConfirmDelete(true)} disabled={saving}><Trash2 size={18} aria-hidden="true"/> Sil</button>}
      <button type="submit" form="sub-form" className="btn btnPrimary grow" disabled={saving}>
        {saving ? <><Loader2 className="spin" size={18} aria-hidden="true"/> Kaydediliyor…</>
          : editing ? <><Check size={18} aria-hidden="true"/> Değişiklikleri kaydet</>
          : <><Plus size={18} aria-hidden="true"/> Aboneliği ekle</>}
      </button>
    </div>
  );

  return (
    <Sheet open={open} onClose={onClose} title={editing ? "Aboneliği düzenle" : "Yeni abonelik"} labelledBy="sub-sheet-title" footer={footer}>
      <form id="sub-form" ref={formRef} onSubmit={submit} noValidate className="formStack">
        {errors.form && <p className="formError" role="alert"><AlertCircle size={16} aria-hidden="true"/>{errors.form}</p>}

        <div className="previewRow">
          <Logo sub={preview} size="lg"/>
          <label className="field grow">
            <span className="fieldLabel">Platform</span>
            <input name="name" className="input" placeholder="Örn: Netflix" autoComplete="off" list="brand-list" value={form.name} onChange={e=>handleName(e.target.value)} {...err("name")}/>
            <datalist id="brand-list">{BRANDS.map(b => <option key={b.title} value={b.title}/>)}</datalist>
            <Msg k="name"/>
            {noLogo && (
              <p className="logoNudge">
                <span>Bu servisin hazır logosu yok.</span>
                <button type="button" className="linkBtn" onClick={()=>chooseIcon("emoji")}>Emoji seç</button>
                <span aria-hidden="true">·</span>
                <button type="button" className="linkBtn" onClick={()=>chooseIcon("image")}>Görsel linki ekle</button>
              </p>
            )}
          </label>
        </div>

        {showTemplates && (
          <div className="field">
            <span className="fieldLabel">Hızlı ekle</span>
            <div className="templates" role="list">
              {TEMPLATES.map(t => {
                const p = detectPlatform(t.name);
                return (
                  <button key={t.name} type="button" role="listitem" className="tpl" onClick={()=>applyTemplate(t)}>
                    <Logo sub={{ name:t.name, color:p?.color }} size="xs"/><span>{t.name}</span>
                  </button>
                );
              })}
            </div>
            <p className="fieldHint">Tutar boş gelir; faturandaki fiyatı yaz.</p>
          </div>
        )}

        <div className="grid2">
          <label className="field">
            <span className="fieldLabel">Tutar</span>
            <input name="price" className="input num" type="text" autoComplete="off" inputMode="decimal" placeholder="0,00" value={form.price} onChange={e=>set({price:e.target.value})} {...err("price")}/>
            <Msg k="price"/>
          </label>
          <Segmented label="Para birimi" name="currency" value={form.currency} onChange={v=>set({currency:v})}
            options={[{value:"TRY",label:"₺"},{value:"USD",label:"$"},{value:"EUR",label:"€"}]}/>
        </div>

        {priceChanged && (
          <p className="notice" role="status">
            {changePct > 0 ? <TrendingUp size={16} aria-hidden="true"/> : <TrendingDown size={16} aria-hidden="true"/>}
            <span>Eski fiyat ({fmtPrice(editing.price, editing.currency || "TRY")}) fiyat geçmişine kaydedilecek
              {changePct != null && <> · <strong className="num">{changePct > 0 ? "+" : ""}%{Math.round(changePct)}</strong></>}.</span>
          </p>
        )}

        <Segmented label="Periyot" name="cycle" value={form.cycle} onChange={v=>set({cycle:v})}
          options={Object.entries(CYCLES).map(([value,c]) => ({ value, label:c.short }))}/>

        <div className="grid2">
          {form.cycle === "weekly" ? (
            <label className="field">
              <span className="fieldLabel">Ödeme günü</span>
              <select name="paymentWeekday" className="input" value={form.paymentWeekday} onChange={e=>set({paymentWeekday:Number(e.target.value)})}>
                {WEEKDAYS_LONG.map((w,i)=><option value={i+1} key={w}>Her {w}</option>)}
              </select>
            </label>
          ) : (
            <label className="field">
              <span className="fieldLabel">Ödeme günü</span>
              <input name="paymentDay" className="input num" type="number" min="1" max="31" inputMode="numeric" placeholder="1–31" value={form.paymentDay} onChange={e=>set({paymentDay:e.target.value})} {...err("paymentDay")} aria-describedby={errors.paymentDay ? "paymentDay-err" : "paymentDay-hint"}/>
              {errors.paymentDay ? <Msg k="paymentDay"/> : <p className="fieldHint" id="paymentDay-hint">{Number(form.paymentDay) > 28 ? "Kısa aylarda ayın son günü sayılır." : "Ayın hangi günü çekiliyor?"}</p>}
            </label>
          )}
          {needsMonth && (
            <label className="field">
              <span className="fieldLabel">{form.cycle === "yearly" ? "Ödeme ayı" : "İlk ödeme ayı"}</span>
              <select name="paymentMonth" className="input" value={form.paymentMonth} onChange={e=>set({paymentMonth:Number(e.target.value)})}>
                {monthNames.map((m,i)=><option value={i+1} key={m}>{m}</option>)}
              </select>
            </label>
          )}
        </div>

        <div className="grid2">
          <label className="field">
            <span className="fieldLabel">Kategori</span>
            <input name="category" className="input" list="category-list" placeholder="Örn: Müzik" value={form.category} onChange={e=>set({category:e.target.value})}/>
            <datalist id="category-list">{categoryOptions.map(c=><option key={c} value={c}/>)}</datalist>
          </label>
          <label className="field">
            <span className="fieldLabel">Kart <em>isteğe bağlı</em></span>
            <input name="card" className="input" list="card-list" placeholder="Örn: Kredi kartı" value={form.card} onChange={e=>set({card:e.target.value})}/>
            <datalist id="card-list">{cards.map(c=><option key={c} value={c}/>)}</datalist>
          </label>
        </div>

        <label className="field">
          <span className="fieldLabel">Başlangıç tarihi <em>isteğe bağlı</em></span>
          <input name="startDate" className="input" type="date" max={isoDate(today())} value={form.startDate} onChange={e=>set({startDate:e.target.value})} {...err("startDate")}/>
          {errors.startDate ? <Msg k="startDate"/> : <p className="fieldHint">Bundan önceki ödemeler toplamlara girmez. Eskiden beri kullanıyorsan o tarihi seç.</p>}
        </label>

        <div className="optionCard">
          <label className="toggleRow">
            <span className="toggleIcon" aria-hidden="true"><Gift size={18}/></span>
            <span className="toggleText"><strong>Ücretsiz deneme süresinde</strong><small>Bitmeden önce hatırlatırız</small></span>
            <input type="checkbox" className="switch" checked={form.hasTrial} onChange={e=>set({ hasTrial:e.target.checked, trialEnd: e.target.checked ? form.trialEnd : "" })}/>
          </label>
          {form.hasTrial && (
            <label className="field">
              <span className="fieldLabel">Deneme bitiş tarihi</span>
              <input name="trialEnd" className="input" type="date" min={isoDate(today())} value={form.trialEnd} onChange={e=>handleTrialEnd(e.target.value)} {...err("trialEnd")}/>
              {errors.trialEnd ? <Msg k="trialEnd"/> : <p className="fieldHint">İlk ödeme bu gün alınır. Deneme bitene kadar toplamlara eklenmez.</p>}
            </label>
          )}
        </div>

        <div className="optionCard">
          <div className="toggleRow">
            <span className="toggleIcon" aria-hidden="true"><Users size={18}/></span>
            <span className="toggleText"><strong>Paylaşılan abonelik</strong><small>{myShare ? <>Senin payın <b className="num">{fmtPrice(myShare, form.currency)}</b></> : "Aile ya da arkadaşlarla bölüşüyorsan"}</small></span>
            <label className="stepper">
              <span className="sr">Kaç kişi paylaşıyor</span>
              <button type="button" className="iconBtn iconBtnSm" onClick={()=>set({shares:String(Math.max(1, shares-1))})} disabled={shares<=1} aria-label="Bir kişi azalt">−</button>
              <input name="shares" className="num" type="number" min="1" max="50" inputMode="numeric" value={form.shares} onChange={e=>set({shares:e.target.value})} {...err("shares")}/>
              <button type="button" className="iconBtn iconBtnSm" onClick={()=>set({shares:String(Math.min(50, shares+1))})} aria-label="Bir kişi ekle">+</button>
            </label>
          </div>
          <Msg k="shares"/>
        </div>

        {editing && (
          <Segmented label="Durum" name="status" value={form.status} onChange={v=>set({status:v})}
            options={Object.entries(STATUS).map(([value,label]) => ({ value, label: value==="cancelled" ? "İptal" : value==="paused" ? "Duraklat" : label }))}/>
        )}
        {editing && form.status !== "active" && (
          <p className="fieldHint statusHint">
            {form.status === "cancelled"
              ? "Toplamlardan, takvimden ve hatırlatmalardan çıkar; ne kadar tasarruf ettiğin Özet'te görünür."
              : "Geçici olarak toplamlardan ve takvimden çıkar. İstediğin zaman Aktif'e alabilirsin."}
          </p>
        )}

        {editing && history.length > 1 && (
          <details className="moreOptions">
            <summary><History size={16} aria-hidden="true"/> Fiyat geçmişi <span>{history.length} kayıt</span></summary>
            <ol className="priceHistory">
              {[...history].reverse().map((h,i,arr) => {
                const prev = arr[i+1];
                const pct = prev && prev.currency === h.currency && Number(prev.price) ? (h.price - prev.price) / prev.price * 100 : null;
                return (
                  <li key={`${h.date}-${i}`}>
                    <span className="muted">{h.date ? parseDate(h.date).toLocaleDateString("tr-TR",{day:"numeric",month:"short",year:"numeric"}) : "İlk kayıt"}</span>
                    <strong className="num">{fmtPrice(h.price, h.currency)}</strong>
                    {pct != null && Math.round(pct) !== 0 && <span className={pct > 0 ? "pill pillDanger" : "pill pillOk"}>{pct > 0 ? "+" : ""}%{Math.round(pct)}</span>}
                  </li>
                );
              })}
            </ol>
          </details>
        )}

        <details ref={looksRef} className="moreOptions" open={form.iconType !== "auto" || undefined}>
          <summary>Görünüm <span>ikon ve renk</span></summary>
          <div className="formStack">
            <Segmented label="İkon" name="iconType" value={form.iconType} onChange={v=>set({iconType:v, customIcon: v==="auto" ? "" : form.customIcon})}
              options={[{value:"auto",label:"Logo"},{value:"emoji",label:"Emoji"},{value:"image",label:"Görsel"}]}/>
            {form.iconType === "auto" && (
              <p className="fieldHint">{brand ? `${brand.title} logosu otomatik kullanılıyor.` : "Adı tanınan servislerin logosu otomatik gelir. Bu isim için hazır logo yok; emoji ya da görsel seçebilirsin."}</p>
            )}
            {form.iconType === "emoji" && (
              <fieldset className="field">
                <legend className="fieldLabel">Emoji</legend>
                <div className="emojiGrid">
                  {EMOJIS.map(em => (
                    <button key={em} type="button" className={form.customIcon.trim()===em ? "emojiBtn isOn" : "emojiBtn"} aria-pressed={form.customIcon.trim()===em} onClick={()=>set({customIcon:em})}>{em}</button>
                  ))}
                </div>
                <input name="customIcon" className="input" placeholder="Ya da klavyeden bir emoji yaz" aria-label="Başka bir emoji" maxLength={8} value={EMOJIS.includes(form.customIcon.trim()) ? "" : form.customIcon} onChange={e=>set({customIcon:e.target.value})}/>
              </fieldset>
            )}
            {form.iconType === "image" && (
              <label className="field">
                <span className="fieldLabel">Görsel adresi</span>
                <input name="customIcon" className="input" inputMode="url" placeholder="https://…/logo.png" value={form.customIcon} onChange={e=>set({customIcon:e.target.value})} {...err("customIcon")}/>
                <Msg k="customIcon"/>
              </label>
            )}
            <fieldset className="field">
              <legend className="fieldLabel">Renk</legend>
              <div className="swatches">
                {SWATCHES.map(c => (
                  <label key={c} className={form.color.toLowerCase()===c ? "swatch isOn" : "swatch"} style={{"--sw":c}}>
                    <input type="radio" name="color" value={c} checked={form.color.toLowerCase()===c} onChange={()=>set({color:c})}/>
                    <span className="sr">{c}</span>
                  </label>
                ))}
                <label className={SWATCHES.includes(form.color.toLowerCase()) ? "swatch custom" : "swatch custom isOn"} style={{"--sw":form.color}} title="Özel renk">
                  <input type="color" value={form.color} onChange={e=>set({color:e.target.value})} aria-label="Özel renk seç"/>
                </label>
              </div>
            </fieldset>
          </div>
        </details>
      </form>
    </Sheet>
  );
}
