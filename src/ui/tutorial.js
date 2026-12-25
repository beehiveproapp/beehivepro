// ==========================================
// نظام الجولة التعريفية (Onboarding Tutorial)
// ==========================================

import { DBHelper } from '../core/db-helper.js';
import { FirebaseHelper } from '../services/firebase-helper.js';

let currentTutorialStep = 0;
let tutorialSteps = [];

const isVisible = (el) => !!el && el.offsetWidth > 0 && el.offsetHeight > 0 && getComputedStyle(el).visibility !== 'hidden';

// ===== إطار الإضاءة: يُرسم فوق العنصر ويعتّم كل ما حوله =====
// (رفع z-index للعنصر نفسه لا ينفع: شريط التنقل له طبقة عرض خاصة تبقيه تحت الطبقة الداكنة، فكان العنصر معتَّماً)
let spotTarget = null;

function spotlightEl() {
    let el = document.getElementById('tutorial-spotlight');
    if (!el) {
        el = document.createElement('div');
        el.id = 'tutorial-spotlight';
        el.className = 'tutorial-spotlight';
        document.body.appendChild(el);
    }
    return el;
}

function positionSpotlight() {
    const el = spotlightEl();
    const overlay = document.getElementById('tutorial-overlay');
    if (!spotTarget || !isVisible(spotTarget)) {
        el.style.display = 'none';
        overlay?.classList.remove('has-spot');
        return;
    }
    const r = spotTarget.getBoundingClientRect();
    const pad = 6;
    Object.assign(el.style, {
        display: 'block',
        left: `${r.left - pad}px`, top: `${r.top - pad}px`,
        width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px`
    });
    overlay?.classList.add('has-spot');   // الطبقة الداكنة تصير شفافة لأن الإطار نفسه يعتّم المحيط
}

function clearSpotlight() {
    spotTarget = null;
    positionSpotlight();
}

window.addEventListener('resize', () => { if (spotTarget) positionSpotlight(); });
window.addEventListener('scroll', () => { if (spotTarget) positionSpotlight(); }, { passive: true, capture: true });

// زر التبويب الظاهر فعلاً: شريط التنقل السفلي على الجوال، أو أزرار التبويبات في الشاشات الكبيرة
const navButton = (tab) => [...document.querySelectorAll(`[data-tab="${tab}"]`)]
    .find((el) => el.matches('.bottom-nav-btn, .tab-button') && isVisible(el)) || null;

// كل خطوة: التبويب الذي تُعرض فيه، والعنصر المظلَّل (افتراضياً زر التبويب نفسه).
// تُحذف تلقائياً أي خطوة لا يكون عنصرها ظاهراً (مثل «النجوم» إن كانت الميزة مُعطّلة) بدل ظهور نص يشرح شيئاً غير مرئي.
function initTutorialSteps() {
    const all = [
        {
            welcome: true,
            title: "أهلاً بك في عالمك الخاص 🍯",
            text: "تربية النحل ليست مجرد مهنة، بل شغف يرافقه الكثير من التعب. صممنا هذا المساعد الذكي ليحمل عنك عبء الحسابات والتذكر، ويترك لك متعة العمل الصافي مع النحل. دعنا نكتشف كيف سنجعل يومك في المنحل أسهل!"
        },
        {
            tab: "dashboard-tab",
            title: "نبض منحلك في مكان واحد 📊",
            text: "تخيل أن تطمئن على صحة كل خلاياك بنظرة واحدة! هنا ستجد ملخصاً ذكياً يخبرك فوراً أين يجب أن تركز جهدك اليوم، وتوصيات آلية تنبهك بالخلايا التي تحتاج لتدخلك العاجل لإنقاذها."
        },
        {
            tab: "hives-tab",
            title: "سجل النحال الرقمي 📝",
            text: "وداعاً للدفاتر الورقية التي تضيع أو تتلف بآثار العسل! وأنت واقف أمام الخلية، يمكنك تدوين حالتها، قوة ملكتها، ومخزونها في ثوانٍ معدودة لتكوّن تاريخاً دقيقاً لكل طائفة."
        },
        {
            tab: "hives-tab",
            target: () => document.getElementById('quick-actions-btn'),
            requires: () => navButton('hives-tab'),
            title: "عصاك السحرية لتوفير الوقت ⚡",
            text: "لأن وقتك ثمين بين الخلايا. هل قمت بإضافة شمع أساس أو تغذية لـ 20 خلية معاً؟ بضغطة واحدة هنا يمكنك تسجيل هذا الإجراء لكل تلك الخلايا دفعة واحدة دون الحاجة لفتح سجل كل خلية على حدة."
        },
        {
            tab: "stars-tab",
            title: "حكمة الأجداد مدمجة بالتقنية 🌟",
            text: "النحال الماهر يعرف مواسمه. لقد دمجنا لك حركة النجوم (كالوسم وسهيل) بحالة النحل، لنوفر لك نصائح استباقية تخبرك متى تتوقع التطريد، أو متى تجهز طوائفك لقطفة العسل الكبرى."
        },
        {
            tab: "analysis-tab",
            title: "مستشارك الخاص للتطوير 📈",
            text: "البيانات هنا تتحول إلى قرارات ناجحة. راقب كيف تتأثر قوة الخلية بعمر الملكة بمرور الزمن من خلال رسومات واضحة. هذه التحليلات ستساعدك على استبعاد الملكات الضعيفة ومضاعفة إنتاجك للموسم القادم."
        }
    ];
    tutorialSteps = all.filter((step) => step.welcome || (step.requires ? step.requires() : navButton(step.tab)));
}

const stepTarget = (step) => (step.welcome ? null : (step.target ? step.target() : navButton(step.tab)));

// الانتقال إلى تبويب الخطوة (بنفس زر التنقل الذي يضغطه المستخدم)
function switchToTab(tab) {
    if (!tab) return;
    const btn = navButton(tab);
    if (btn && !btn.classList.contains('active')) btn.click();
}

export async function startTutorial() {
    // التحقق السريع من التخزين المحلي القوي لمنع التكرار المزعج
    if (localStorage.getItem("hasSeenTutorial") === "true") return;
    
    const hasSeen = (await DBHelper.get("settings", "hasSeenTutorial"))?.value;
    if (hasSeen) {
        localStorage.setItem("hasSeenTutorial", "true");
        return;
    }

    initTutorialSteps();
    currentTutorialStep = 0;
    
    // إخفاء القوائم الجانبية لو كانت مفتوحة لتجنب التداخل
    const sidebar = document.getElementById('main-sidebar');
    if(sidebar && window.innerWidth <= 768) sidebar.classList.remove('open');
    const overlay = document.getElementById('mobile-sidebar-overlay');
    if(overlay) overlay.classList.remove('active');

    document.getElementById('tutorial-overlay').classList.add('active');
    showTutorialStep();
}

let tutorialBusy = false;

async function showTutorialStep() {
    if (currentTutorialStep >= tutorialSteps.length) {
        endTutorial();
        return;
    }

    tutorialBusy = true;
    const step = tutorialSteps[currentTutorialStep];
    const dialog = document.getElementById('tutorial-dialog');

    // إخفاء إطار الإضاءة السابق
    clearSpotlight();

    // تعبئة البيانات
    document.getElementById('tutorial-title').innerHTML = step.title;
    document.getElementById('tutorial-text').textContent = step.text;
    document.getElementById('tutorial-progress').textContent = `الخطوة ${currentTutorialStep + 1} من ${tutorialSteps.length}`;

    // تغيير زر التالي في الخطوة الأخيرة
    if (currentTutorialStep === tutorialSteps.length - 1) {
        document.getElementById('tutorial-next').innerHTML = 'ابدأ العمل! <i class="fas fa-check"></i>';
        document.getElementById('tutorial-next').style.backgroundColor = 'var(--success-color)';
    } else {
        document.getElementById('tutorial-next').innerHTML = 'التالي <i class="fas fa-chevron-left"></i>';
        document.getElementById('tutorial-next').style.backgroundColor = 'var(--header-alt-color)';
    }

    dialog.classList.add('active');
    dialog.classList.remove('at-top');

    // نعرض التبويب الذي تشرحه الخطوة أولاً ثم نظلّل عنصره (كان العنصر يبقى مخفياً في تبويب آخر)
    switchToTab(step.tab);
    await new Promise((resolve) => setTimeout(resolve, 320));

    const target = stepTarget(step);
    if (target && isVisible(target)) {
        // نضع العنصر في أعلى الشاشة (لا وسطها) كي لا تغطيه النافذة السفلية
        target.scrollIntoView({ block: 'start' });
        window.scrollBy(0, -110);
        await new Promise((resolve) => setTimeout(resolve, 120));
        spotTarget = target;
        positionSpotlight();

        // إن غطّت النافذةُ العنصرَ المظلَّل ننقلها إلى أعلى الشاشة
        const d = dialog.getBoundingClientRect();
        const t = target.getBoundingClientRect();
        const overlaps = !(t.bottom <= d.top || t.top >= d.bottom || t.right <= d.left || t.left >= d.right);
        if (overlaps) dialog.classList.add('at-top');
    }
    tutorialBusy = false;
}

export function nextTutorialStep() {
    if (tutorialBusy) return;   // لا نتخطى خطوة بضغطتين سريعتين أثناء الانتقال بين التبويبات
    currentTutorialStep++;
    showTutorialStep();
}

export async function endTutorial() {
    document.getElementById('tutorial-overlay').classList.remove('active');
    document.getElementById('tutorial-dialog').classList.remove('active', 'at-top');
    switchToTab('dashboard-tab');   // نعيد المستخدم إلى الرئيسية بعد الجولة
    clearSpotlight();
    
    // حفظ قوي جداً في المتصفح لعدم الإزعاج مرة أخرى
    localStorage.setItem("hasSeenTutorial", "true");
    await DBHelper.put("settings", { key: "hasSeenTutorial", value: true });
    
    if (typeof FirebaseHelper !== 'undefined' && FirebaseHelper.currentUser) {
        FirebaseHelper.saveItem("settings", "hasSeenTutorial", { key: "hasSeenTutorial", value: true });
    }
}
