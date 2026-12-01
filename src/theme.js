// Tema: "light" (Gündüz), "dark" (Gece) veya "system" (cihaz ayarı).
// İlk boyama index.html'deki satır içi betikle yapılır (parlama olmasın diye); burası sonradan değiştirir.
const KEY = "theme";
const COLORS = { light:"#f4f5f8", dark:"#07090e" };
const mq = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;

export function getThemePref(){
  try { const v = localStorage.getItem(KEY); return v === "light" || v === "dark" ? v : "system"; }
  catch { return "system"; }
}

export function resolveTheme(pref = getThemePref()){
  if(pref === "light" || pref === "dark") return pref;
  return mq?.matches ? "light" : "dark";
}

export function applyTheme(pref = getThemePref()){
  const t = resolveTheme(pref);
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", COLORS[t]);
  return t;
}

export function setThemePref(pref){
  try { pref === "system" ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, pref); } catch {}
  const root = document.documentElement;
  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if(!calm){ root.classList.add("themeSwitch"); clearTimeout(setThemePref.t); setThemePref.t = setTimeout(() => root.classList.remove("themeSwitch"), 300); }
  return applyTheme(pref);
}

// "Sistem" seçiliyken cihaz gece/gündüz değiştirirse uygulama da değişsin.
mq?.addEventListener?.("change", () => { if(getThemePref() === "system") applyTheme("system"); });
