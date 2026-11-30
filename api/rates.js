// Güncel döviz kurları: 1 USD / 1 EUR kaç TL.
// Kaynak sırası: Avrupa Merkez Bankası (frankfurter.dev) → open.er-api.com.
// Vercel kenar önbelleği sayesinde dış servis günde yalnızca birkaç kez çağrılır.

async function fromFrankfurter() {
  const res = await fetch("https://api.frankfurter.dev/v1/latest?base=TRY&symbols=USD,EUR");
  if (!res.ok) throw new Error(`frankfurter ${res.status}`);
  const data = await res.json();
  return { USD: 1 / data.rates.USD, EUR: 1 / data.rates.EUR, date: data.date, source: "ECB" };
}

async function fromOpenEr() {
  const res = await fetch("https://open.er-api.com/v6/latest/TRY");
  if (!res.ok) throw new Error(`open.er-api ${res.status}`);
  const data = await res.json();
  const date = data.time_last_update_unix ? new Date(data.time_last_update_unix * 1000).toISOString().slice(0, 10) : null;
  return { USD: 1 / data.rates.USD, EUR: 1 / data.rates.EUR, date, source: "open.er-api.com" };
}

module.exports = async function handler(req, res) {
  for (const source of [fromFrankfurter, fromOpenEr]) {
    try {
      const rates = await source();
      if (rates.USD > 0 && rates.EUR > 0 && Number.isFinite(rates.USD) && Number.isFinite(rates.EUR)) {
        res.setHeader("Cache-Control", "public, s-maxage=21600, stale-while-revalidate=86400");
        return res.status(200).json({ ok: true, ...rates });
      }
    } catch (error) {
      console.error("Kur alınamadı:", error.message);
    }
  }
  return res.status(502).json({ ok: false, error: "Kur servislerine ulaşılamadı" });
};
