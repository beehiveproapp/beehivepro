'use strict';
// منطق إرسال الإشعارات (معزول عن Firebase ليسهل اختباره): يستقبل db و webpush جاهزين.

const THROTTLE_MS = 60 * 1000;
const PAYLOAD = {
  title: 'بيانات جديدة في منحلك',
  body: 'سُجّلت تحديثات من جهاز آخر. افتح التطبيق لتصلك.',
};

// إشعار واحد كحدٍّ أقصى في الدقيقة لكل مستخدم، حتى لا تُغرقه عملية تسجيل كبيرة
async function claimThrottle(db, uid, now) {
  const ref = db.doc(`users/${uid}/settings/pushThrottle`);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const last = snap.exists ? Number(snap.data().lastPushAt || 0) : 0;
    if (now - last < THROTTLE_MS) return false;
    tx.set(ref, { key: 'pushThrottle', lastPushAt: now }, { merge: true });
    return true;
  });
}

async function notifyOtherDevices({ db, webpush, uid, writerDeviceId, now = Date.now(), log = console }) {
  const snap = await db.collection(`users/${uid}/settings`).where('kind', '==', 'push-subscription').get();
  const targets = snap.docs.filter((d) => {
    const s = d.data();
    return s.endpoint && s.keys && s.deviceId !== writerDeviceId;   // لا نُشعر الجهاز الذي أجرى التعديل
  });
  if (!targets.length) return { sent: 0, targets: 0 };

  if (!(await claimThrottle(db, uid, now))) return { sent: 0, targets: targets.length, throttled: true };

  let sent = 0;
  await Promise.all(targets.map(async (d) => {
    const s = d.data();
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: s.keys },
        JSON.stringify(PAYLOAD),
        { TTL: 24 * 60 * 60, urgency: 'high', topic: 'beehive-changes' },
      );
      sent++;
    } catch (e) {
      if (e && (e.statusCode === 404 || e.statusCode === 410)) {
        await d.ref.delete();   // اشتراك منتهٍ (أُلغي الإذن أو حُذف التطبيق)
      } else {
        log.error('push failed', e && (e.statusCode || e.message));
      }
    }
  }));
  return { sent, targets: targets.length };
}

module.exports = { notifyOtherDevices, claimThrottle, THROTTLE_MS, PAYLOAD };
