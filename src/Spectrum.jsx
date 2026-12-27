import { useEffect, useRef, useState } from "react";
import { motion, animate, useReducedMotion } from "framer-motion";

function money(v){ return v.toLocaleString("tr-TR",{minimumFractionDigits:2,maximumFractionDigits:2})+" ₺"; }
function moneyParts(v){ const [int,dec] = v.toLocaleString("tr-TR",{minimumFractionDigits:2,maximumFractionDigits:2}).split(","); return { int, dec }; }

/* Sayıyı açılışta ve değiştiğinde yumuşakça sayarak gösterir */
export function CountUp({ value, whole = false }){
  const reduce = useReducedMotion();
  const [shown,setShown] = useState(reduce ? value : 0);
  const from = useRef(reduce ? value : 0);
  useEffect(() => {
    if(reduce){ setShown(value); from.current = value; return; }
    const controls = animate(from.current, value, { duration: from.current === 0 ? 1.1 : .5, ease:[.2,.8,.2,1], onUpdate: v => setShown(v) });
    from.current = value;
    return () => controls.stop();
  }, [value, reduce]);
  if(whole) return <span aria-hidden="true">{Math.round(shown).toLocaleString("tr-TR")} ₺</span>;
  const p = moneyParts(shown);
  return <><span aria-hidden="true">{p.int}</span><small aria-hidden="true">,{p.dec} ₺</small></>;
}

/* Harcama spektrumu: aylık toplamın abonelik abonelik dağılımı, her dilim kendi marka renginde */
export function Spectrum({ items, total, onPick, title = "Paranın gittiği yer", legendCount = 5, compact = false }){
  const [hover,setHover] = useState(null);
  const legend = items.slice(0,legendCount);
  const rest = items.length - legend.length;
  const focus = hover != null ? items[hover] : null;
  return (
    <div className={compact ? "spectrum isCompact" : "spectrum"}>
      <div className="specHead">
        <span>{focus ? <><b>{focus.s.name}</b> · {money(focus.v)} / ay</> : title}</span>
        <span className="num">{focus ? `%${Math.round(focus.v/total*100)}` : `${items.length} abonelik`}</span>
      </div>
      <div className="specBar" onMouseLeave={()=>setHover(null)}>
        {items.map((x,i) => (
          <motion.button key={x.s.id} className={hover===i ? "specSeg isOn" : hover!=null ? "specSeg isDim" : "specSeg"}
            style={{ flexGrow:x.v, "--c":x.s.color||"#64748b" }}
            initial={{ scaleY:0, opacity:0 }} animate={{ scaleY:1, opacity:1 }}
            transition={{ delay:.15 + i*.05, duration:.45, ease:[.2,.8,.2,1] }}
            onMouseEnter={()=>setHover(i)} onFocus={()=>setHover(i)} onBlur={()=>setHover(null)} onClick={()=>onPick(x.s)}
            aria-label={`${x.s.name}: ayda ${money(x.v)}, toplamdaki payı yüzde ${Math.round(x.v/total*100)}. Düzenle`}/>
        ))}
      </div>
      <ul className="specLegend">
        {legend.map((x,i) => (
          <li key={x.s.id} onMouseEnter={()=>setHover(i)} onMouseLeave={()=>setHover(null)}>
            <i style={{ background:x.s.color||"#64748b" }}/><span>{x.s.name}</span><b className="num">%{Math.round(x.v/total*100)}</b>
          </li>
        ))}
        {rest>0 && <li className="specMore">+{rest} diğer</li>}
      </ul>
    </div>
  );
}
