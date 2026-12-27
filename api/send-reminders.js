const { initializeApp, getApps, cert } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");

function initFirebaseAdmin() {
  if (getApps().length > 0) return;

  const privateKey = process.env.FIREBASE_PRIVATE_KEY
    ? process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n")
    : undefined;

  initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey,
    }),
  });
}

function getTurkeyToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));

  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    key: `${map.year}-${map.month}-${map.day}`,
  };
}

/* ---------- Ödeme takvimi ----------
   src/billing.js ile aynı kurallar (UTC gün hassasiyetinde):
   haftalık / aylık / 3 aylık / 6 aylık / yıllık; 29-31 kısa aylarda ayın son günü;
   deneme süresi bitmeden ödeme yok; duraklatılan ve iptal edilenler atlanır. */
const STEP_MONTHS = { monthly: 1, quarterly: 3, semiannual: 6, yearly: 12 };
const DAY_MS = 86400000;

function parseIsoDay(str) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str || "");
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

function paymentDaysInMonth(subscription, year, month0) {
  const cycle = subscription.cycle || "monthly";
  const dim = new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();

  if (cycle === "weekly") {
    const weekday = Math.min(Math.max(Number(subscription.paymentWeekday || 1), 1), 7);
    const days = [];
    for (let d = 1; d <= dim; d++) {
      const iso = ((new Date(Date.UTC(year, month0, d)).getUTCDay() + 6) % 7) + 1;
      if (iso === weekday) days.push(d);
    }
    return days;
  }

  const day = Math.min(Math.min(Math.max(Number(subscription.paymentDay || 1), 1), 31), dim);
  const step = STEP_MONTHS[cycle] || 1;
  if (step === 1) return [day];
  const anchor = Math.min(Math.max(Number(subscription.paymentMonth || 1), 1), 12) - 1;
  return (((month0 - anchor) % step) + step) % step === 0 ? [day] : [];
}

function daysUntilPayment(subscription, today) {
  const status = subscription.status || "active";
  if (status !== "active") return null;

  const todayDate = Date.UTC(today.year, today.month - 1, today.day);
  const trialEnd = parseIsoDay(subscription.trialEnd);
  const start = Math.max(todayDate, trialEnd || 0, parseIsoDay(subscription.startDate) || 0);
  const startDate = new Date(start);

  for (let i = 0; i <= 13; i++) {
    const first = new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth() + i, 1));
    const y = first.getUTCFullYear();
    const m0 = first.getUTCMonth();
    for (const d of paymentDaysInMonth(subscription, y, m0)) {
      const date = Date.UTC(y, m0, d);
      if (date >= start) return Math.round((date - todayDate) / DAY_MS);
    }
  }
  return null;
}

function daysUntilTrialEnd(subscription, today) {
  if ((subscription.status || "active") !== "active") return null;
  const trialEnd = parseIsoDay(subscription.trialEnd);
  if (!trialEnd) return null;
  return Math.round((trialEnd - Date.UTC(today.year, today.month - 1, today.day)) / DAY_MS);
}

function formatPrice(subscription) {
  const price = Number(subscription.price || 0);
  const currency = subscription.currency || "TRY";

  if (currency === "TRY") {
    return `${price.toLocaleString("tr-TR")} TL`;
  }

  return `${price.toLocaleString("tr-TR")} ${currency}`;
}

module.exports = async function handler(req, res) {
  // Vercel'de CRON_SECRET tanımlıysa, Vercel Cron isteklere otomatik
  // "Authorization: Bearer <CRON_SECRET>" ekler. Başkası URL'yi çağıramaz.
  if (process.env.CRON_SECRET && req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ ok: false, error: "Yetkisiz" });
  }

  try {
    initFirebaseAdmin();

    const db = getFirestore();
    const messaging = getMessaging();
    const today = getTurkeyToday();

    const usersSnapshot = await db.collection("users").get();

    let checkedUsers = 0;
    let sentCount = 0;
    let skippedCount = 0;
    let failedCount = 0;
    let deletedTokenCount = 0;

    for (const userDoc of usersSnapshot.docs) {
      checkedUsers += 1;

      const user = userDoc.data();

      if (user.notificationsEnabled !== true) {
        skippedCount += 1;
        continue;
      }

      if (user.lastReminderDate === today.key) {
        skippedCount += 1;
        continue;
      }

      const subscriptionsSnapshot = await db
        .collection("users")
        .doc(userDoc.id)
        .collection("subscriptions")
        .get();

      const dueSubscriptions = [];

      subscriptionsSnapshot.forEach((subDoc) => {
        const subscription = subDoc.data();
        const trialLeft = daysUntilTrialEnd(subscription, today);

        // Deneme süresi bitiyorsa ödeme yerine "deneme bitiyor" hatırlatması
        if (trialLeft === 0 || trialLeft === 1) {
          dueSubscriptions.push({ ...subscription, daysLeft: trialLeft, trial: true });
          return;
        }

        const daysLeft = daysUntilPayment(subscription, today);

        if (daysLeft === 0 || daysLeft === 1) {
          dueSubscriptions.push({
            ...subscription,
            daysLeft,
          });
        }
      });

      if (!dueSubscriptions.length) {
        skippedCount += 1;
        continue;
      }

      const tokensSnapshot = await db
        .collection("users")
        .doc(userDoc.id)
        .collection("notificationTokens")
        .where("enabled", "==", true)
        .get();

      const tokens = [];

      tokensSnapshot.forEach((tokenDoc) => {
        const data = tokenDoc.data();

        if (data.token) {
          tokens.push({
            id: tokenDoc.id,
            ref: tokenDoc.ref,
            token: data.token,
          });
        }
      });

      if (!tokens.length) {
        skippedCount += 1;
        continue;
      }

      const first = dueSubscriptions[0];

      let title = "Abonelik hatırlatması";
      let body = "";

      const when = first.daysLeft === 0 ? "bugün" : "yarın";

      if (dueSubscriptions.length === 1 && first.trial) {
        title = `${first.name} denemesi ${when} bitiyor`;
        body = `İptal etmezsen ${formatPrice(first)} ödenecek.`;
      } else if (dueSubscriptions.length === 1) {
        title = first.daysLeft === 0 ? "Bugün ödeme var" : "Yarın ödeme var";
        body = `${first.name} için ${formatPrice(first)} ödeme ${when}.`;
      } else if (dueSubscriptions.some((s) => s.trial)) {
        title = "Yaklaşan ödemeler ve deneme süreleri";
        body = dueSubscriptions
          .map((s) => (s.trial ? `${s.name} denemesi bitiyor` : `${s.name} ${formatPrice(s)}`))
          .join(" · ");
      } else {
        title = "Yaklaşan abonelik ödemeleri";
        body = `${dueSubscriptions.length} abonelik için bugün veya yarın ödeme var.`;
      }

      const results = await Promise.allSettled(
        tokens.map((item) =>
          messaging.send({
            token: item.token,
            notification: {
              title,
              body,
            },
            data: {
              title,
              body,
              url: "/abonelik-takibi/",
            },
            webpush: {
              notification: {
                title,
                body,
                icon: "/abonelik-takibi/icon-192.png",
                badge: "/abonelik-takibi/badge-96.png",
                tag: "abonelik-takip-reminder",
                renotify: "true",
                requireInteraction: "true",
              },
              fcmOptions: {
                link: "https://www.voidbysaid.studio/abonelik-takibi/",
              },
            },
          })
        )
      );

      let userSentCount = 0;

      for (let i = 0; i < results.length; i++) {
        const result = results[i];
        const tokenItem = tokens[i];

        if (result.status === "fulfilled") {
          userSentCount += 1;
          sentCount += 1;
          continue;
        }

        failedCount += 1;

        const errorCode = result.reason?.errorInfo?.code || result.reason?.code;

        if (
          errorCode === "messaging/registration-token-not-registered" ||
          errorCode === "messaging/invalid-registration-token"
        ) {
          await tokenItem.ref.delete();
          deletedTokenCount += 1;
        }

        console.error("Bildirim gönderilemedi:", {
          userId: userDoc.id,
          tokenDocId: tokenItem.id,
          errorCode,
          message: result.reason?.message,
        });
      }

      if (userSentCount > 0) {
        await userDoc.ref.set(
          {
            lastReminderDate: today.key,
            lastReminderAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }
    }

    return res.status(200).json({
      ok: true,
      date: today.key,
      checkedUsers,
      sentCount,
      skippedCount,
      failedCount,
      deletedTokenCount,
    });
  } catch (error) {
    console.error("send-reminders error:", error);

    return res.status(500).json({
      ok: false,
      error: error.message,
    });
  }
};
