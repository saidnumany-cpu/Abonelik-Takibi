# Abonelik Takip

Firebase senkronizasyonlu iPhone + Mac uyumlu PWA.

## Lokal kurulum

```bash
cd abonelik-takip-firebase
cp .env.example .env
npm install
npm run dev
```

`.env` dosyasına Firebase config değerlerini yaz.

## Firebase ayarları

Authentication > Sign-in method > Google > Enable

Firestore Database > Create database > Production mode

Rules bölümüne `firestore.rules` içeriğini yapıştır.

## GitHub

```bash
git init
git add .
git commit -m "abonelik takip firebase"
git branch -M main
git remote add origin https://github.com/saidnumany-cpu/abonelik-takip.git
git push -u origin main
```

## Vercel

Project Settings > Environment Variables kısmına `.env` değerlerini ekle.

Ayrıca güvenlik için `CRON_SECRET` adında rastgele uzun bir değer ekle (ör. `openssl rand -hex 32`).
Vercel Cron bu değeri hatırlatma isteğine otomatik ekler; böylece `/api/send-reminders`
adresini başkası çağıramaz. `/api/test-notification` da sadece bu değerle çalışır:

```bash
curl -H "Authorization: Bearer CRON_SECRET_DEGERI" https://voidbysaid.studio/abonelik-takibi/api/test-notification
```

Sonra Deploy.

## Özellikler

- Haftalık, aylık, 3 aylık, 6 aylık ve yıllık periyotlar. 29–31 gibi ödeme günleri kısa aylarda ayın son gününe kayar.
- Ücretsiz deneme takibi: deneme bitene kadar toplamlara eklenmez, bitmeden bir gün önce ve bittiği gün bildirim gider.
- Duraklat / iptal et: arşive alınır, iptallerden aylık ve toplam tasarruf Özet'te görünür.
- Fiyat geçmişi: fiyat değişince eski fiyat kaydedilir, son 12 aydaki zamlar listelenir.
- Paylaşılan abonelik: kişi sayısı girilince tüm toplamlar senin payınla hesaplanır.
- Başlangıç tarihi: bu tarihten önceki ödemeler toplamlara, takvime ve yıllık özete girmez.
- Örnek veriler: boş ekranda "Örnek verilerle dene"; yalnızca cihazda tutulur, tek dokunuşla silinir.
- Çevrimdışı kayıt: girişliyken internet yoksa değişiklik cihazda bekler, bağlantı gelince eşitlenir.
- Aylık bütçe: girişliyken hesapla eşitlenir, aşılınca uyarı verir.
- Yıllık özet ekranı (paylaşılabilir).
- Hızlı ekleme şablonları (tutar bilerek boş gelir).
- Canlı döviz kurları: `/api/rates` (Avrupa Merkez Bankası verisi, 6 saat önbellek). Ek ortam değişkeni gerekmez.
- Ana ekran kısayolları (`manifest.json` → `shortcuts`): Android ve masaüstü Chrome/Edge'de çalışır; iOS Safari desteklemez.
