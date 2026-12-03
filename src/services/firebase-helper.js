// ==========================================
// Firebase Helper: إدارة المزامنة السحابية (Modular SDK v9+)
// ==========================================

import {
    collection,
    doc,
    setDoc,
    deleteDoc,
    getDocs,
    onSnapshot,
    query,
    limit,
    serverTimestamp,
} from 'firebase/firestore';
import {
    onAuthStateChanged,
    GoogleAuthProvider,
    signInWithPopup,
    signInWithRedirect,
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    sendEmailVerification,
    sendPasswordResetEmail,
    reload as reloadFirebaseUser,
    signOut as firebaseSignOut,
} from 'firebase/auth';

import { confirmSignOut, hideFirebaseAuthModal, showVerificationPendingView } from '../auth/auth-ui.js';
import { auth, db } from '../config/firebase-config.js';
import { DBHelper } from '../core/db-helper.js';
import { managers, state } from '../core/state.js';
import { beehiveManager, getElement, renderHiveTableSkeleton } from '../core/utils.js';
import { BeehiveManager } from '../managers/beehive-manager.js';
import { createSiteButtons, openSite } from '../managers/sites.js';
import { showNotification } from '../ui/notifications.js';

// ==========================================
// رسائل أخطاء Firebase مترجمة وواضحة للمستخدم
// (بدلاً من عرض error.message الخام بالإنجليزية كما كان سابقاً)
// ==========================================
const AUTH_ERROR_MESSAGES = {
    "auth/invalid-email": "صيغة البريد الإلكتروني غير صحيحة.",
    "auth/user-not-found": "لا يوجد حساب مرتبط بهذا البريد الإلكتروني.",
    "auth/wrong-password": "كلمة المرور غير صحيحة.",
    "auth/invalid-credential": "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
    "auth/invalid-login-credentials": "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
    "auth/email-already-in-use": "هذا البريد الإلكتروني مستخدم بالفعل، جرّب تسجيل الدخول بدلاً من إنشاء حساب.",
    "auth/weak-password": "كلمة المرور ضعيفة جداً، استخدم 6 أحرف على الأقل.",
    "auth/too-many-requests": "محاولات كثيرة جداً، الرجاء الانتظار قليلاً قبل المحاولة مجدداً.",
    "auth/network-request-failed": "تعذر الاتصال بالخادم، تحقق من اتصالك بالإنترنت.",
    "auth/user-disabled": "تم تعطيل هذا الحساب من قبل الإدارة.",
    "auth/popup-closed-by-user": "تم إغلاق نافذة تسجيل الدخول قبل الإكمال.",
    "auth/cancelled-popup-request": "تم إلغاء عملية تسجيل الدخول.",
    "auth/popup-blocked": "منع المتصفح النافذة المنبثقة، سيتم استخدام طريقة بديلة.",
    "auth/missing-email": "الرجاء إدخال البريد الإلكتروني.",
};

function translateAuthError(error) {
    return AUTH_ERROR_MESSAGES[error?.code] || "حدث خطأ غير متوقع، الرجاء المحاولة مرة أخرى.";
}

function isValidEmailFormat(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
}

export const FirebaseHelper = {
    isSyncing: false,
    syncInProgress: false,
    currentUser: null,
    unsubscribers: [],
    _lastVerificationEmailSentAt: 0,
    // وضع "متصفح محلياً بدون مزامنة" لحساب حقيقي الدخول لكنه لم يفعّل بريده بعد.
    // يمنع هذا العلم إزعاج المستخدم بنافذة التفعيل بشكل متكرر في نفس الجلسة
    // بعد أن اختار صراحة المتابعة محلياً.
    _unverifiedContinueLocally: false,

    clearListeners() {
        this.unsubscribers.forEach(unsub => unsub());
        this.unsubscribers = [];
    },

    // حساب "حقيقي وموثّق" = إما مسجّل عبر Google (البريد موثّق مسبقاً من Google)
    // أو مسجّل بالبريد/كلمة المرور وقام فعلياً بالنقر على رابط التفعيل المرسل
    // لبريده. أي حساب آخر (بريد وهمي/غير مملوك فعلياً) يبقى بلا صلاحية مزامنة.
    isTrustedUser(user) {
        if (!user) return false;
        const isGoogleAccount = user.providerData?.some(p => p.providerId === "google.com");
        return Boolean(isGoogleAccount || user.emailVerified);
    },

    async init() {
        return new Promise((resolve) => {
            onAuthStateChanged(auth, async (user) => {
                this.currentUser = user;
                await this.updateAuthUI(user);

                if (user && this.isTrustedUser(user)) {
                    this._unverifiedContinueLocally = false;
                    hideFirebaseAuthModal();
                    await this.handleLoginSyncStrategy(user);
                } else if (user && !this._unverifiedContinueLocally) {
                    // حساب بريد/كلمة مرور لم يُفعَّل بعد: لا نمنحه صلاحية مزامنة
                    // سحابية (حتى لا نرفع بيانات محلية تحت بريد قد لا يملكه صاحب
                    // الجهاز فعلاً)، ونعرض له شاشة "تفعيل الحساب مطلوب" بدل الدخول
                    // المباشر للتطبيق.
                    showVerificationPendingView(user.email);
                }
                resolve(user);
            });
        });
    },

    // إعادة إرسال رابط التفعيل لحساب البريد/كلمة المرور الحالي، مع مهلة 60
    // ثانية بين كل محاولة وأخرى لمنع إساءة الاستخدام/الإزعاج.
    async resendVerificationEmail() {
        const user = auth.currentUser;
        if (!user) return { ok: false, message: "لا يوجد مستخدم حالياً." };

        const secondsSinceLast = (Date.now() - this._lastVerificationEmailSentAt) / 1000;
        if (secondsSinceLast < 60) {
            const remaining = Math.ceil(60 - secondsSinceLast);
            return { ok: false, cooldown: remaining, message: `الرجاء الانتظار ${remaining} ثانية قبل إعادة الإرسال.` };
        }

        try {
            await sendEmailVerification(user);
            this._lastVerificationEmailSentAt = Date.now();
            return { ok: true, message: "تم إرسال رابط تفعيل جديد إلى بريدك." };
        } catch (error) {
            console.error("Resend verification error:", error);
            return { ok: false, message: translateAuthError(error) };
        }
    },

    // إعادة تحميل حالة المستخدم من Firebase للتحقق مما إذا كان قد فعّل بريده
    // (بعد نقره على الرابط في بريده الإلكتروني)، ثم استئناف تدفق الدخول
    // الطبيعي إن كان الحساب أصبح موثّقاً.
    async checkVerificationNow() {
        const user = auth.currentUser;
        if (!user) return false;
        try {
            await reloadFirebaseUser(user);
            this.currentUser = auth.currentUser;
            if (this.isTrustedUser(this.currentUser)) {
                this._unverifiedContinueLocally = false;
                hideFirebaseAuthModal();
                await this.updateAuthUI(this.currentUser);
                await this.handleLoginSyncStrategy(this.currentUser);
                showNotification("تم تفعيل حسابك بنجاح، جاري تفعيل المزامنة السحابية!", "success");
                return true;
            }
            return false;
        } catch (error) {
            console.error("Check verification error:", error);
            return false;
        }
    },

    // السماح بالمتابعة محلياً مؤقتاً دون تفعيل المزامنة السحابية، لحساب حقيقي
    // لم يفعّل بريده بعد (بخلاف "تخطي" الذي هو للعمل بلا حساب من الأساس).
    continueLocallyUnverified() {
        this._unverifiedContinueLocally = true;
        hideFirebaseAuthModal();
        showNotification("أنت تعمل محلياً بدون مزامنة حتى تُفعّل بريدك الإلكتروني", "warning");
    },

    async sendPasswordReset(email) {
        try {
            await sendPasswordResetEmail(auth, String(email).trim().toLowerCase());
            return { ok: true, message: "تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني." };
        } catch (error) {
            console.error("Password reset error:", error);
            return { ok: false, message: translateAuthError(error) };
        }
    },

    // دالة جديدة: رفع عنصر واحد فقط للسحابة (إضافة أو تعديل)
    async saveItem(collectionName, docId, data) {
        if (!this.currentUser) return;
        try {
            const userId = this.currentUser.uid;
            // إضافة طابع زمني ورقم المستخدم
            const dataToUpload = { ...data, lastUpdated: serverTimestamp(), userId: userId };
            
            // التأكد من أن المعرف نصي
            const safeDocId = String(docId);
            
            const docRef = doc(db, "users", userId, collectionName, safeDocId);
            await setDoc(docRef, dataToUpload, { merge: true });
            console.log(`Saved to cloud: ${collectionName}/${safeDocId}`);
        } catch (error) {
            console.error("Cloud Save Error:", error);
            showNotification("فشل الحفظ في السحابة، سيتم المحاولة لاحقاً", "warning");
        }
    },

    // دالة جديدة: حذف عنصر واحد من السحابة
    async deleteItem(collectionName, docId) {
        if (!this.currentUser) return;
        try {
            const userId = this.currentUser.uid;
            const docRef = doc(db, "users", userId, collectionName, String(docId));
            await deleteDoc(docRef);
            console.log(`Deleted from cloud: ${collectionName}/${docId}`);
        } catch (error) {
            console.error("Cloud Delete Error:", error);
        }
    },

    async handleLoginSyncStrategy(user) {
        const userId = user.uid;
        const syncIndicator = getElement("sync-status-indicator");
        syncIndicator.style.display = "block";
        syncIndicator.className = "auth-status signed-in";
        syncIndicator.innerHTML = `<i class="fas fa-spinner fa-spin"></i> جاري التحقق من بيانات السحابة...`;

        try {
            // هل هذا الحساب هو نفسه آخر حساب تمت مزامنته على هذا الجهاز؟
            // إن كان كذلك فالبيانات المحلية أصلاً مطابقة له، ولا داعي لمسحها
            // وإعادة تنزيلها بالكامل من جديد في كل مرة يسجّل فيها الدخول؛
            // يكفي تفعيل الاستماع اللحظي الذي "يحدّث" فقط ما تغيّر فعلياً.
            const lastSyncedUserSetting = await DBHelper.get("settings", "lastSyncedUserId");
            const isSameAccountAsBefore = lastSyncedUserSetting?.value === userId;

            if (isSameAccountAsBefore) {
                console.log("Same account already synced on this device. Updating instead of re-downloading.");
                syncIndicator.innerHTML = `<i class="fas fa-sync fa-spin"></i> جاري تحديث البيانات...`;
                this.setupRealTimeSync();
            } else {
                const sitesQuery = query(collection(db, "users", userId, "sites"), limit(1));
                const cloudSitesSnapshot = await getDocs(sitesQuery);

                if (!cloudSitesSnapshot.empty) {
                    console.log("Found cloud data for a new/different local account. Downloading...");
                    showNotification("جاري جلب بياناتك من السحابة...", "info");
                    // شاشة هيكلية بدل ترك جدول الخلايا فارغاً أثناء انتظار
                    // استجابة الشبكة — يستبدلها displayHives() تلقائياً حين
                    // تصل البيانات الفعلية عبر setupRealTimeSync أدناه.
                    renderHiveTableSkeleton();

                    // مسح البيانات المحلية لتجنب التكرار عند الاستيراد من السحابة
                    // (هذا يحدث فقط عند دخول حساب مختلف عن آخر حساب كان مخزّناً
                    // محلياً، أو عند أول دخول لهذا الحساب على هذا الجهاز)
                    await DBHelper.clearStores(["sites", "hives", "tasks", "settings"]);

                    managers.clear();
                    state.sites = [];
                    state.activeSiteId = null;

                    // تفعيل الاستماع للتغييرات (وهو ما سيجلب البيانات فعلياً)
                    this.setupRealTimeSync();

                    syncIndicator.innerHTML = `<i class="fas fa-check-circle"></i> تمت المزامنة`;
                } else {
                    console.log("New user or empty cloud. Uploading local data...");
                    await this.syncLocalToCloud(); // رفع أولي شامل فقط
                    this.setupRealTimeSync();
                }
            }

            // نحفظ هوية الحساب الحالي محلياً، حتى نعرف في المرة القادمة (إن
            // سجّل نفس المستخدم الدخول مجدداً على هذا الجهاز) أن البيانات
            // المحلية مطابقة له فنكتفي بالتحديث بدل إعادة الجلب الكامل.
            await DBHelper.put("settings", { key: "lastSyncedUserId", value: userId });

            setTimeout(() => {
                syncIndicator.innerHTML = `<i class="fas fa-cloud"></i> متصل: ${user.email}`;
            }, 2000);

        } catch (error) {
            console.error("Login Sync Error:", error);
            syncIndicator.innerHTML = `<i class="fas fa-exclamation-triangle"></i> خطأ في الاتصال`;
        }
    },
    
    async updateAuthUI(user) {
        const statusElement = getElement("current-sync-status");
        const syncIndicator = getElement("sync-status-indicator");

        if (user && this.isTrustedUser(user)) {
            statusElement.innerHTML = `<p><i class="fas fa-check-circle" style="color:var(--success-color);"></i> مسجل الدخول: ${user.email}</p>`;
            statusElement.className = "auth-status signed-in";
            syncIndicator.style.display = "block";
        } else if (user && !this.isTrustedUser(user)) {
            // حساب موجود لكن لم يُفعَّل بريده بعد: نوضح ذلك بصراحة بدل إظهاره
            // كحساب متصل وموثوق بالكامل.
            statusElement.innerHTML = `
                <p><i class="fas fa-exclamation-triangle" style="color:var(--warning-color);"></i> ${user.email} — البريد غير مُفعّل</p>
                <p style="font-size:0.85em;">المزامنة السحابية متوقفة حتى يتم التفعيل</p>
                <button id="verify-now-btn-settings" style="background-color: var(--warning-color); margin-top:8px;">
                    <i class="fas fa-envelope-open-text"></i> تفعيل الحساب الآن
                </button>
            `;
            statusElement.className = "auth-status signed-out";
            syncIndicator.style.display = "block";
            syncIndicator.className = "auth-status signed-out";
            syncIndicator.innerHTML = `<i class="fas fa-exclamation-triangle"></i> <span id="sync-status-text">البريد غير مُفعّل، المزامنة متوقفة</span>`;

            const verifyBtn = document.getElementById('verify-now-btn-settings');
            if (verifyBtn) verifyBtn.addEventListener("click", () => showVerificationPendingView(user.email));
        } else {
            statusElement.innerHTML = `<p>الحالة: غير مسجل</p>`;
            statusElement.className = "auth-status signed-out";
            syncIndicator.style.display = "none";
        }

        // زر تسجيل الخروج يظهر لأي مستخدم مسجّل (موثّق أو بانتظار التفعيل)
        // حتى يتمكن ممن أدخل بريداً خاطئاً من الخروج والمحاولة ببريد صحيح.
        const oldLogoutBtn = document.getElementById('logout-btn-settings');
        if (oldLogoutBtn) oldLogoutBtn.remove();
        if (user) {
            const logoutBtn = document.createElement('button');
            logoutBtn.id = 'logout-btn-settings';
            logoutBtn.style.backgroundColor = 'var(--danger-color)';
            logoutBtn.style.marginTop = '10px';
            logoutBtn.innerHTML = '<i class="fas fa-sign-out-alt"></i> تسجيل الخروج';
            logoutBtn.addEventListener("click", confirmSignOut);
            statusElement.appendChild(logoutBtn);
        }
    },
    
    // المزامنة الشاملة (تستخدم فقط عند تسجيل الدخول لأول مرة أو الدمج اليدوي)
    async syncLocalToCloud() {
        if (this.syncInProgress || !this.currentUser) return;
        this.syncInProgress = true;
        
        try {
            // رفع المواقع
            const sites = await DBHelper.getAll("sites");
            for (const site of sites) {
                await this.saveItem("sites", site.id, site);
            }
            
            // رفع الخلايا
            const hives = await DBHelper.getAll("hives");
            for (const hive of hives) {
                // نستخدم recordId كمعرف للمستند
                if (hive.recordId) await this.saveItem("hives", hive.recordId, hive);
            }

            // رفع المهام
            const tasks = await DBHelper.getAll("tasks");
            for (const task of tasks) {
                if (task.id) await this.saveItem("tasks", task.id, task);
            }

            // رفع الإعدادات
            const settings = await DBHelper.getAll("settings");
            for (const setting of settings) {
                await this.saveItem("settings", setting.key, setting);
            }
            
        } catch (error) {
            console.error("Full Sync Error:", error);
        } finally {
            this.syncInProgress = false;
        }
    },
    
    setupRealTimeSync() {
        if (!this.currentUser) return;
        const userId = this.currentUser.uid;
        
        this.clearListeners(); // تنظيف قبل البدء

        // الاستماع للمواقع
        const sitesRef = collection(db, "users", userId, "sites");
        const unsubSites = onSnapshot(sitesRef, async (snapshot) => {
            let needsRefresh = false;
            if (snapshot.empty && state.sites.length === 0) return;

            for (const change of snapshot.docChanges()) {
                const siteData = change.doc.data();
                // بعض المستندات القديمة في السحابة لم تكن تخزّن حقل 'id' داخل
                // البيانات نفسها (كان يُعتمد فقط على معرّف المستند في Firestore).
                // لذلك نستخدم معرّف المستند (change.doc.id) كبديل احتياطي هنا،
                // وإلا فشل put لأن مخزن 'sites' ليس له key generator (لا autoIncrement).
                const siteId = siteData.id || change.doc.id;
                if (change.type === "added" || change.type === "modified") {
                    await DBHelper.put("sites", { id: siteId, name: siteData.name, sortState: siteData.sortState });
                    if (!managers.has(siteId)) managers.set(siteId, new BeehiveManager(siteId));
                    needsRefresh = true;
                }
                if (change.type === "removed") {
                    await DBHelper.delete("sites", siteId);
                    managers.delete(siteId);
                    needsRefresh = true;
                }
            }
            if (needsRefresh) {
                state.sites = await DBHelper.getAll("sites");
                await createSiteButtons();
                if (state.sites.length > 0 && !state.sites.find(s => s.id === state.activeSiteId)) openSite(state.sites[0].id);
                else if (state.sites.length > 0 && state.activeSiteId) beehiveManager.getActive().refreshUI();
            }
        });
        this.unsubscribers.push(unsubSites);

        // الاستماع للخلايا
        const hivesRef = collection(db, "users", userId, "hives");
        const unsubHives = onSnapshot(hivesRef, (snapshot) => {
            snapshot.docChanges().forEach(async (change) => {
                const hiveData = change.doc.data();
                // بديل احتياطي: إذا كان المستند قديماً ولا يحتوي حقل recordId
                // داخل بياناته، نستخدم معرّف مستند Firestore نفسه.
                hiveData.recordId = parseInt(hiveData.recordId ?? change.doc.id);

                if (change.type === "added" || change.type === "modified") {
                    if (!isNaN(hiveData.recordId)) await DBHelper.put("hives", hiveData);
                }
                if (change.type === "removed") {
                    const docId = parseInt(change.doc.id); 
                    if(!isNaN(docId)) await DBHelper.delete("hives", docId);
                }
                
                if (beehiveManager.getActive() && hiveData.siteId === state.activeSiteId) {
                    beehiveManager.getActive().refreshUI();
                }
            });
        });
        this.unsubscribers.push(unsubHives);
            
        // الاستماع للمهام
        const tasksRef = collection(db, "users", userId, "tasks");
        const unsubTasks = onSnapshot(tasksRef, (snapshot) => {
            snapshot.docChanges().forEach(async (change) => {
                const taskData = change.doc.data();
                // بديل احتياطي: إذا كان المستند قديماً ولا يحتوي حقل id داخل
                // بياناته، نستخدم معرّف مستند Firestore نفسه.
                taskData.id = parseInt(taskData.id ?? change.doc.id);

                if (change.type === "added" || change.type === "modified") {
                    if (!isNaN(taskData.id)) await DBHelper.put("tasks", taskData);
                }
                if (change.type === "removed") {
                    const docId = parseInt(change.doc.id);
                    if(!isNaN(docId)) await DBHelper.delete("tasks", docId);
                }
                
                if (beehiveManager.getActive()) beehiveManager.getActive().displayTasks();
            });
        });
        this.unsubscribers.push(unsubTasks);
    },

    // ==========================================
    // دوال المصادقة
    // Google: البريد موثّق مسبقاً من Google، لذا يُعتبر الحساب "حقيقياً" فوراً.
    // البريد/كلمة المرور: يُنشأ الحساب لكنه يبقى "غير موثوق" (بلا صلاحية
    // مزامنة سحابية) حتى ينقر صاحبه فعلياً على رابط التفعيل المُرسل لبريده.
    // هذا هو الفرق الجوهري الذي يمنع اعتبار أي بريد مكتوب عشوائياً "حساباً
    // حقيقياً" بمجرد كتابته.
    // ==========================================
    async signInWithGoogle() {
        try {
            const provider = new GoogleAuthProvider();
            try {
                await signInWithPopup(auth, provider);
            } catch (popupError) {
                // بعض المتصفحات (خصوصاً على الجوال) تمنع النوافذ المنبثقة؛
                // في هذه الحالة نستخدم إعادة التوجيه كبديل بدل فشل الدخول بصمت.
                if (popupError?.code === "auth/popup-blocked" || popupError?.code === "auth/operation-not-supported-in-this-environment") {
                    showNotification(translateAuthError(popupError), "warning");
                    await signInWithRedirect(auth, provider);
                    return;
                }
                throw popupError;
            }
            showNotification("تم تسجيل الدخول بنجاح!", "success");
        } catch (error) {
            if (error?.code === "auth/popup-closed-by-user" || error?.code === "auth/cancelled-popup-request") return;
            console.error("Google sign-in error:", error);
            showNotification(translateAuthError(error), "error");
        }
    },
    async signInWithEmail(email, password) {
        const cleanEmail = String(email || "").trim().toLowerCase();
        if (!isValidEmailFormat(cleanEmail)) {
            showNotification("صيغة البريد الإلكتروني غير صحيحة.", "error");
            return;
        }
        try {
            const credential = await signInWithEmailAndPassword(auth, cleanEmail, password);
            if (this.isTrustedUser(credential.user)) {
                showNotification("تم تسجيل الدخول بنجاح!", "success");
            } else {
                // قد يكون هذا الحساب أُنشئ سابقاً على جهاز آخر ولم يُفعَّل بعد.
                showNotification("تم تسجيل الدخول، لكن هذا الحساب لم يُفعَّل بريده بعد.", "warning");
            }
        } catch (error) {
            console.error("Email sign-in error:", error);
            showNotification(translateAuthError(error), "error");
        }
    },
    async signUpWithEmail(email, password) {
        const cleanEmail = String(email || "").trim().toLowerCase();
        if (!isValidEmailFormat(cleanEmail)) {
            showNotification("صيغة البريد الإلكتروني غير صحيحة.", "error");
            return;
        }
        try {
            const credential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
            try {
                await sendEmailVerification(credential.user);
                this._lastVerificationEmailSentAt = Date.now();
            } catch (verificationError) {
                console.error("Send verification error:", verificationError);
            }
            showNotification("تم إنشاء الحساب! أرسلنا رابط تفعيل إلى بريدك الإلكتروني.", "success");
        } catch (error) {
            console.error("Sign-up error:", error);
            showNotification(translateAuthError(error), "error");
        }
    },
    async signOut() {
        try {
            this.clearListeners();
            this._unverifiedContinueLocally = false;
            await firebaseSignOut(auth);

            // مسح الكاش المحلي عند الخروج (تماماً كما يحدث عند الدخول بحساب
            // مختلف)، حتى لا تبقى بيانات هذا الحساب ظاهرة محلياً لأي مستخدم
            // آخر يستخدم نفس الجهاز/المتصفح بعد تسجيل الخروج.
            await DBHelper.clearStores(["sites", "hives", "tasks", "settings"]);
            managers.clear();
            state.sites = [];
            state.activeSiteId = null;

            showNotification("تم تسجيل الخروج ومسح البيانات المحلية", "info");
            setTimeout(() => window.location.reload(), 1000);
        } catch (error) {
            console.error("Sign-out error:", error);
            showNotification("فشل تسجيل الخروج", "error");
        }
    }
};
