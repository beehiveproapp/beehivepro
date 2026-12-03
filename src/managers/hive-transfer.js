// ==========================================
// نقل الخلايا المحددة إلى موقع آخر (الواجهة + الربط بالقاعدة والسحابة)
// ==========================================
// المنطق الفعلي (التخطيط، إعادة الربط، سجل التنقلات) في analytics/hive-moves.js
// وهو مغطّى باختبارات Node؛ هذه الوحدة فقط تعرض النافذة وتستدعيه وتحدّث الشاشة.

import { executeTransfer, findConflicts } from '../analytics/hive-moves.js';
import { DBHelper } from '../core/db-helper.js';
import { managers, state } from '../core/state.js';
import { beehiveManager, escapeHtml, getElement } from '../core/utils.js';
import { FirebaseHelper } from '../services/firebase-helper.js';
import { updateSelectionUI } from '../ui/floating-actions.js';
import { hideModal, showModal, showNotification } from '../ui/notifications.js';
import { createSiteButtons, createSiteRecord, openSite } from './sites.js';

const NEW_SITE_VALUE = '__new__';
let transferInProgress = false;

function getSelectedHiveIds() {
    return Array.from(document.querySelectorAll('.hive-select-checkbox:checked'))
        .map((cb) => parseInt(cb.dataset.hiveId, 10))
        .filter((id) => !isNaN(id));
}

function formatHiveCount(n) {
    if (n === 1) return 'خلية واحدة';
    if (n === 2) return 'خليتين';
    if (n <= 10) return `${n} خلايا`;
    return `${n} خلية`;
}

// يعرض/يخفي حقل اسم الموقع الجديد، ويكشف الأرقام المتعارضة في الموقع الهدف
// (خلايا مختلفة بنفس الرقم) ويعرض خيار التعامل معها قبل أي كتابة.
async function refreshTargetState(selectedIds) {
    const select = getElement('transfer-target-site');
    if (!select) return;
    const value = select.value;
    const isNew = value === NEW_SITE_VALUE;

    getElement('transfer-new-site-box').style.display = isNew ? 'block' : 'none';
    const box = getElement('transfer-conflict-box');
    box.style.display = 'none';
    box.innerHTML = '';
    if (isNew) return; // موقع جديد فارغ: لا تعارض ممكن

    const targetRecords = await DBHelper.getAll('hives', 'siteId', value);
    // قد يكون المستخدم غيّر الاختيار أو أغلق النافذة أثناء انتظار القراءة.
    const currentSelect = getElement('transfer-target-site');
    if (!currentSelect || currentSelect.value !== value) return;

    const conflicts = findConflicts(selectedIds, targetRecords.map((r) => r.hiveId));
    if (conflicts.length === 0) return;

    const currentBox = getElement('transfer-conflict-box');
    currentBox.style.display = 'block';
    currentBox.innerHTML = `
        <div style="border: 1px solid var(--warning-color); border-radius: var(--radius-md); padding: 10px;">
            <div>⚠️ الأرقام <strong>${conflicts.join('، ')}</strong> مستخدمة بالفعل في هذا الموقع لخلايا أخرى.</div>
            <label for="transfer-conflict-strategy" style="margin-top: 8px; display: block;">ماذا نفعل بها؟</label>
            <select id="transfer-conflict-strategy">
                <option value="skip">تخطيها (تبقى في موقعها الحالي)</option>
                <option value="renumber">نقلها برقم جديد (يُحفظ تاريخها ويُسجَّل رقمها القديم)</option>
            </select>
        </div>`;
}

export async function showTransferModal() {
    const selectedIds = getSelectedHiveIds();
    if (selectedIds.length === 0) return;

    const sites = await DBHelper.getAll('sites');
    const fromSite = sites.find((s) => s.id === state.activeSiteId);
    if (!fromSite) return;

    const options = sites
        .filter((s) => s.id !== fromSite.id)
        .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`)
        .join('');

    const html = `
        <div class="form-grid" style="text-align: right; margin-top: 15px;">
            <div style="grid-column: 1 / -1;">
                <label for="transfer-target-site">نقل إلى الموقع:</label>
                <select id="transfer-target-site">
                    ${options}
                    <option value="${NEW_SITE_VALUE}">➕ موقع جديد…</option>
                </select>
            </div>
            <div id="transfer-new-site-box" style="grid-column: 1 / -1; display: none;">
                <label for="transfer-new-site-name">اسم الموقع الجديد:</label>
                <input type="text" id="transfer-new-site-name" placeholder="مثال: وادي دوعن">
            </div>
            <div id="transfer-conflict-box" style="grid-column: 1 / -1; display: none;"></div>
            <div style="grid-column: 1 / -1;">
                <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
                    <input type="checkbox" id="transfer-open-target" checked style="width: auto; margin: 0;">
                    الانتقال إلى الموقع بعد النقل
                </label>
            </div>
        </div>`;

    showModal({
        title: `🚚 نقل ${formatHiveCount(selectedIds.length)} إلى موقع آخر`,
        message: `من «${fromSite.name}». تنتقل الخلايا بكامل سجلاتها وتاريخها، ويُسجَّل النقل في سجل تنقلات كل خلية.`,
        customHTML: html,
        confirmText: 'نقل الخلايا',
        onConfirm: () => runTransfer(fromSite, selectedIds)
    });

    getElement('transfer-target-site').addEventListener('change', () => refreshTargetState(selectedIds));
    refreshTargetState(selectedIds);
}

async function runTransfer(fromSite, selectedIds) {
    if (transferInProgress) return;
    transferInProgress = true;

    let createdSiteId = null;
    try {
        const targetValue = getElement('transfer-target-site').value;
        let toSite;

        if (targetValue === NEW_SITE_VALUE) {
            const name = getElement('transfer-new-site-name').value.trim();
            if (!name) return showNotification('اكتب اسم الموقع الجديد.', 'error');
            const existing = await DBHelper.getAll('sites');
            if (existing.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
                return showNotification('هذا الاسم مستخدم بالفعل لموقع آخر.', 'error');
            }
            createdSiteId = await createSiteRecord(name);
            toSite = { id: createdSiteId, name };
        } else {
            const target = await DBHelper.get('sites', targetValue);
            if (!target) return showNotification('الموقع الهدف لم يعد موجوداً.', 'error');
            toSite = { id: target.id, name: target.name };
        }

        const conflictStrategy = getElement('transfer-conflict-strategy')?.value || 'skip';
        const result = await executeTransfer({
            db: DBHelper,
            fromSite,
            toSite,
            selectedIds,
            conflictStrategy
        });

        if (result.hives.length === 0) {
            await discardCreatedSite(createdSiteId);
            createdSiteId = null;
            // تبقى النافذة مفتوحة ليغيّر المستخدم الاستراتيجية أو الموقع.
            return showNotification(
                `لم تُنقل أي خلية: الأرقام المختارة مستخدمة بالفعل في «${escapeHtml(toSite.name)}». اختر إعادة الترقيم أو موقعاً آخر.`,
                'warning',
                6000
            );
        }

        // رفع السجلات المعدّلة للسحابة في الخلفية (نفس أسلوب بقية العمليات في التطبيق)
        if (FirebaseHelper.currentUser) {
            (async () => {
                for (const record of result.hives) {
                    if (record.recordId) await FirebaseHelper.saveItem('hives', record.recordId, record);
                }
            })().catch(() => console.log('سيتم الرفع لاحقاً'));
        }

        // إزالة التحديد وإخفاء الشريط العائم
        document.querySelectorAll('.hive-select-checkbox').forEach((cb) => (cb.checked = false));
        const selectAll = getElement('select-all-hives');
        if (selectAll) selectAll.checked = false;
        updateSelectionUI();
        hideModal();

        const openTarget = getElement('transfer-open-target')?.checked;
        if (createdSiteId || openTarget) await createSiteButtons();
        if (openTarget) await openSite(toSite.id);
        else beehiveManager.getActive()?.refreshUI();

        const { plan } = result;
        let text = `تم نقل ${formatHiveCount(plan.moves.length)} إلى «${escapeHtml(toSite.name)}» بكامل سجلاتها.`;
        if (plan.renumbered.length) {
            text += ' ' + plan.renumbered.map((m) => `الخلية ${m.fromId} أصبحت ${m.toId}`).join('، ') + '.';
        }
        if (plan.skipped.length) text += ` تُخطّيت لتعارض الرقم: ${plan.skipped.join('، ')}.`;
        showNotification(text, plan.skipped.length ? 'warning' : 'success', 6000);
    } catch (error) {
        console.error('فشل نقل الخلايا:', error);
        await discardCreatedSite(createdSiteId);
        showNotification('فشل النقل ولم يتغير شيء في بياناتك. حاول مرة أخرى.', 'error', 5000);
    } finally {
        transferInProgress = false;
    }
}

// إن أُنشئ موقع جديد ثم لم يتم النقل فعلياً، لا نترك موقعاً فارغاً عالقاً.
async function discardCreatedSite(siteId) {
    if (!siteId) return;
    try {
        await DBHelper.delete('sites', siteId);
        managers.delete(siteId);
        if (FirebaseHelper.currentUser) await FirebaseHelper.deleteItem('sites', siteId);
        await createSiteButtons();
    } catch (e) {
        console.error('تعذّر حذف الموقع المؤقت:', e);
    }
}
