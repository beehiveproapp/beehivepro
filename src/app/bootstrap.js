// ==========================================
// نقطة الدخول الرئيسية
// ==========================================

import { showFirebaseAuthModal } from '../auth/auth-ui.js';
import { DBHelper } from '../core/db-helper.js';
import { getElement } from '../core/utils.js';
import { FirebaseHelper } from '../services/firebase-helper.js';
import { showNotification } from '../ui/notifications.js';
import { startTutorial } from '../ui/tutorial.js';
import { initializeApp } from './init.js';

window.onload = async function () {
    try {
        await DBHelper.init();
        await initializeApp();

        const user = await FirebaseHelper.init();
        
        if (!user && !document.body.classList.contains('local-mode')) {
            showFirebaseAuthModal();
        }
        
        setTimeout(() => {
            if (document.getElementById("firebase-modal").style.display !== "flex") {
                startTutorial();
            } else {
                const observer = new MutationObserver((mutations) => {
                    if (document.getElementById("firebase-modal").style.display === "none") {
                        startTutorial();
                        observer.disconnect();
                    }
                });
                observer.observe(document.getElementById("firebase-modal"), { attributes: true, attributeFilter: ['style'] });
            }
        }, 500);
        
    } catch (e) {
        console.error("Failed to initialize the application:", e);
        showNotification("فشل تهيئة التطبيق، سيتم العمل محلياً", "error");
        getElement("main-app-content").classList.remove("app-hidden");
    }
};
