// ==========================================
// إدارة البيانات (استيراد / تصدير)
// ==========================================

import { DBHelper } from '../core/db-helper.js';
import { getElement } from '../core/utils.js';
import { hideModal, showModal, showNotification } from '../ui/notifications.js';
import { markBackupDone } from '../core/storage-safety.js';
import { FirebaseHelper } from './firebase-helper.js';
import { isOnline } from './connectivity.js';

// أقصى مدة ننتظرها لرفع ما استُورد قبل إعادة التحميل (بلا إنترنت تبقى الكتابة في طابور الرفع وتُرسل لاحقاً)
const UPLOAD_WAIT_MS = 12000;

export async function exportData() {
    const data = {};
    for (const store of DBHelper.STORES) {
        data[store] = await DBHelper.getAll(store);
    }
    if (Object.values(data).every(arr => arr.length === 0)) {
        showNotification("لا توجد بيانات لتصديرها.", "warning");
    } else {
        showExportModal(JSON.stringify(data, null, 2));
    }
}

function showExportModal(jsonData) {
    showModal({
        title: "تصدير / نسخ احتياطي للبيانات",
        message: "يمكنك مشاركة بياناتك مع تطبيق آخر لحفظها كملف، أو نسخها يدويًا ولصقها في مكان آمن.",
        customHTML: `<textarea readonly style="width: 100%; height: 200px; margin-bottom: 15px; font-family: monospace; direction: ltr; background-color: var(--bg-color); color: var(--text-color);">${jsonData}</textarea>
                     <div id="export-actions" style="display: flex; gap: 10px; justify-content: center;"></div>`,
        showConfirm: false,
        cancelText: "إغلاق"
    });

    const actionsDiv = getElement("export-actions");

    // حفظ كملف (الأنسب للجوال: يُحفظ في «التنزيلات» ويمكن استيراده لاحقاً)
    const fileBtn = document.createElement("button");
    fileBtn.innerHTML = '<i class="fas fa-download"></i> حفظ كملف';
    fileBtn.style.backgroundColor = "var(--success-color)";
    fileBtn.addEventListener("click", () => {
        const blob = new Blob([jsonData], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `نسخة-المنحل-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        markBackupDone();
        showNotification("تم حفظ النسخة الاحتياطية كملف.", "success");
    });
    actionsDiv.appendChild(fileBtn);

    if (navigator.share) {
        const shareBtn = document.createElement("button");
        shareBtn.innerHTML = '<i class="fas fa-share-alt"></i> مشاركة البيانات';
        shareBtn.addEventListener("click", () => {
            navigator.share({
                title: `نسخة احتياطية من بيانات المنحل - ${new Date().toLocaleDateString()}`,
                text: jsonData
            }).then(() => { markBackupDone(); showNotification("تمت المشاركة بنجاح!", "success"); })
              .catch(err => console.log("خطأ في المشاركة:", err));
        });
        actionsDiv.appendChild(shareBtn);
    }

    const copyBtn = document.createElement("button");
    copyBtn.innerHTML = '<i class="fas fa-copy"></i> نسخ إلى الحافظة';
    copyBtn.style.backgroundColor = "var(--info-color)";
    copyBtn.addEventListener("click", () => {
        navigator.clipboard.writeText(jsonData).then(() => {
            markBackupDone();
            showNotification("تم نسخ البيانات إلى الحافظة بنجاح!", "success");
            copyBtn.innerHTML = '<i class="fas fa-check"></i> تم النسخ!';
            setTimeout(() => { copyBtn.innerHTML = '<i class="fas fa-copy"></i> نسخ إلى الحافظة'; }, 2000);
        }).catch(err => showNotification("فشل النسخ!", "error"));
    });
    actionsDiv.appendChild(copyBtn);
}

export function importData() {
    showModal({
        title: "دمج البيانات",
        message: "سيتم دمج البيانات من الملف مع بياناتك الحالية: تُضاف السجلات الجديدة فقط وتُتخطى المكررة (نفس الخلية والتاريخ)، وتُحدَّث الإعدادات. وإن كنت مسجلاً الدخول تُرفع السجلات الجديدة إلى حسابك. هذا الإجراء لا يمكن التراجع عنه.",
        confirmText: "أفهم، متابعة",
        onConfirm: () => {
            hideModal();
            const input = document.createElement("input");
            input.type = "file";
            input.accept = ".json,text/plain";
            input.onchange = (e) => {
                const file = e.target.files[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = async (event) => {
                    try {
                        const importedData = JSON.parse(event.target.result);
                        if (!DBHelper.STORES.every(store => Array.isArray(importedData[store]))) {
                            throw new Error("تنسيق الملف غير صالح أو تالف.");
                        }

                        // معالجة تعارض المعرفات (IDs) للمواقع
                        const existingSites = await DBHelper.getAll("sites");
                        const siteMap = new Map(existingSites.map(s => [s.name.toLowerCase(), s.id]));
                        const idMapping = {};
                        const toUpload = [];   // [المجموعة، المعرّف، السجل] لما أُضيف محلياً ويجب أن يصل السحابة

                        if (importedData.sites) {
                            for (const site of importedData.sites) {
                                const siteNameLower = site.name.toLowerCase();
                                if (siteMap.has(siteNameLower)) {
                                    idMapping[site.id] = siteMap.get(siteNameLower);
                                } else {
                                    const newId = "site_" + Date.now() + "_" + Math.floor(Math.random() * 1000);
                                    const newSite = { ...site, id: newId };
                                    await DBHelper.add("sites", newSite);
                                    toUpload.push(["sites", newId, newSite]);
                                    idMapping[site.id] = newId;
                                }
                            }
                        }

                        // منع التكرار: السجل الذي له نفس التوقيع موجود مسبقاً يُتخطى (استيراد نفس النسخة مرتين كان يضاعف كل السجلات)
                        const sigOf = {
                            hives: (r) => [r.siteId, r.hiveId, r.date, r.source || "", r.autoTag || ""].join("|"),
                            tasks: (t) => [t.siteId, t.text || "", t.dueDate || t.date || ""].join("|")
                        };
                        const known = {
                            hives: new Set((await DBHelper.getAll("hives")).map(sigOf.hives)),
                            tasks: new Set((await DBHelper.getAll("tasks")).map(sigOf.tasks))
                        };
                        let addedCount = 0;
                        let duplicateCount = 0;

                        const dataStores = ["hives", "tasks"];
                        for (const store of dataStores) {
                            if (importedData[store]) {
                                for (const item of importedData[store]) {
                                    if (item.siteId && idMapping[item.siteId]) {
                                        item.siteId = idMapping[item.siteId];
                                    } else {
                                        continue; // تخطي البيانات اليتيمة
                                    }

                                    const signature = sigOf[store](item);
                                    if (known[store].has(signature)) { duplicateCount++; continue; }
                                    known[store].add(signature);

                                    // إزالة المعرفات القديمة لإنشاء معرفات جديدة تلقائياً
                                    if (store === "hives" && item.recordId) delete item.recordId;
                                    else if (store === "tasks" && item.id) delete item.id;

                                    // add يُرجع المفتاح المولَّد (recordId للخلايا، id للمهام) الذي نحتاجه للرفع
                                    const newKey = await DBHelper.add(store, item);
                                    toUpload.push([store, newKey, store === "hives" ? { ...item, recordId: newKey } : { ...item, id: newKey }]);
                                    addedCount++;
                                }
                            }
                        }

                        if (importedData.settings) {
                            for (const setting of importedData.settings) {
                                // هوية الحساب المرتبط بهذا الجهاز لا تُؤخذ من ملف: نسخة من حساب آخر كانت
                                // تُوهم التطبيق بتبديل الحساب عند إعادة التحميل فيمسح ما استُورد
                                if (setting.key === "lastSyncedUserId") continue;
                                await DBHelper.put("settings", setting);
                            }
                        }

                        // الاستيراد يكتب محلياً فقط، فنرفع السجلات الجديدة لحساب المستخدم يدوياً
                        // (بدونه تبقى على هذا الجهاز وحده، وتضيع عند تبديل الحساب أو إعادة تسجيل الدخول)
                        const canUpload = FirebaseHelper.currentUser && FirebaseHelper.isTrustedUser(FirebaseHelper.currentUser);
                        let uploadedNote = "";
                        if (canUpload && toUpload.length) {
                            // بلا إنترنت لا فائدة من الانتظار: الكتابات تبقى في طابور الرفع وتُرسل عند عودة الاتصال
                            const waitMs = isOnline() ? UPLOAD_WAIT_MS : 1500;
                            showNotification(`جاري رفع ${toUpload.length} سجلاً إلى حسابك...`, "info", waitMs);
                            const uploads = toUpload.map(([collection, id, record]) =>
                                FirebaseHelper.saveItem(collection, id, record).catch(() => {}));
                            await Promise.race([
                                Promise.allSettled(uploads),
                                new Promise((resolve) => setTimeout(resolve, waitMs)),
                            ]);
                            uploadedNote = isOnline() ? " ورُفعت إلى حسابك." : " وستُرفع إلى حسابك عند عودة الإنترنت.";
                        }

                        showNotification(`تم الدمج: ${addedCount} سجلاً جديداً${duplicateCount ? `، وتم تخطي ${duplicateCount} مكرراً` : ""}.${uploadedNote} سيتم إعادة تحميل التطبيق.`, "success", 4000);
                        setTimeout(() => window.location.reload(), 4000);
                    } catch (err) {
                        showNotification("فشل دمج البيانات: " + err.message, "error");
                    }
                };
                reader.readAsText(file);
            };
            input.click();
        }
    });
}
