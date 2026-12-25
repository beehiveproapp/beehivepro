'use strict';
// يرسل إشعاراً لأجهزة المستخدم الأخرى كلما سُجّلت أو عُدّلت بيانات (مواقع/خلايا/مهام).

const { onDocumentWritten } = require('firebase-functions/v2/firestore');
const { defineSecret, defineString } = require('firebase-functions/params');
const admin = require('firebase-admin');
const webpush = require('web-push');
const { notifyOtherDevices } = require('./lib/notify');

admin.initializeApp();

// غيّرها لموقع قاعدة Firestore عندك إن لم يكن us-central1 (تجده في Firebase Console ← Firestore ← Data، أعلى الصفحة)
const REGION = 'us-central1';

// المفتاح العام نفسه الموجود في src/config/push-config.js
const VAPID_PUBLIC_KEY = 'BIS7PkWZKKn4VJhnLzJ8I1fVy2R5gGeGIQxaT0p_Ed0JDG58HqUWQDWEojzkx4AUG3jMYdEOPYY3lUSF_7ycYAM';
const VAPID_PRIVATE_KEY = defineSecret('VAPID_PRIVATE_KEY');
const VAPID_SUBJECT = defineString('VAPID_SUBJECT');   // مثال: mailto:you@example.com

function makeTrigger(collection) {
  return onDocumentWritten(
    {
      document: `users/{uid}/${collection}/{docId}`,
      region: REGION,
      secrets: [VAPID_PRIVATE_KEY],
      memory: '256MiB',
      maxInstances: 5,
    },
    async (event) => {
      const after = event.data && event.data.after;
      if (!after || !after.exists) return;   // الحذف لا يُرسل إشعاراً
      webpush.setVapidDetails(VAPID_SUBJECT.value(), VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY.value());
      const result = await notifyOtherDevices({
        db: admin.firestore(),
        webpush,
        uid: event.params.uid,
        writerDeviceId: after.data().deviceId || null,
      });
      console.log(collection, event.params.docId, JSON.stringify(result));
    },
  );
}

exports.notifyHiveChange = makeTrigger('hives');
exports.notifySiteChange = makeTrigger('sites');
exports.notifyTaskChange = makeTrigger('tasks');
