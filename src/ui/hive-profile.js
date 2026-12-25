// ==========================================
// 🧠 ملف الخلية: ملخصها + خبرة الدعم المتراكمة + إمكانية استبعاد عملية خاطئة من التعلّم
// ==========================================
import { buildHiveProfiles, listTransferEvents, REFILL_LABELS } from '../analytics/support-learning.js';
import { DBHelper } from '../core/db-helper.js';
import { state } from '../core/state.js';
import { escapeHtml } from '../core/utils.js';
import { FirebaseHelper } from '../services/firebase-helper.js';
import { hideModal, showModal, showNotification } from './notifications.js';

const fmtDate = (iso) => new Date(iso).toLocaleDateString('ar-EG', { year: 'numeric', month: 'short', day: 'numeric' });
const pct = (n, d) => (d > 0 ? `${n} من ${d}` : '—');

function eventRow(ev) {
    const doneText = ev.role === 'donor'
        ? `${REFILL_LABELS[ev.refill]}`
        : (ev.pulled ? 'سُحب منها إطار' : 'لم يُسحب منها شيء');
    let outcome = 'لا فحص تالٍ بعد';
    if (ev.followUp) {
        outcome = ev.role === 'donor'
            ? (ev.held ? '✅ لم تتراجع بعد السحب' : '↘️ تراجعت بعد السحب')
            : (ev.responded ? '✅ استجابت للدعم' : '⏳ لم تستجب بعد');
    }
    return `<li style="padding:8px 0;border-bottom:1px solid var(--border-color);${ev.ignored ? 'opacity:.5;' : ''}">
        <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start;">
            <div style="min-width:0;overflow-wrap:anywhere;">
                <strong>${ev.role === 'donor' ? 'مانحة' : 'مستلمة'}</strong> مع خلية ${escapeHtml(String(ev.partner))}
                <small style="opacity:.75;"> — ${escapeHtml(fmtDate(ev.date))}</small><br>
                <small>${escapeHtml(doneText)} · ${escapeHtml(outcome)}${ev.ignored ? ' · (مستبعدة من التعلّم)' : ''}</small>
            </div>
            <button type="button" data-profile-ignore="${ev.recordId}" style="flex-shrink:0;margin:0;min-height:32px;padding:2px 10px;font-size:0.8em;">
                ${ev.ignored ? 'إعادة للتعلّم' : 'استبعاد'}
            </button>
        </div>
    </li>`;
}

async function render(hiveId, manager) {
    const records = await manager.loadHistoryForHive(hiveId);
    const weak = state.recsConfig?.weakFramesThreshold ?? 3;
    const profile = buildHiveProfiles(new Map([[hiveId, records]]), { weak }).get(hiveId);
    const events = listTransferEvents(records, { weak });
    const last = records[records.length - 1];
    const peak = records.reduce((m, r) => Math.max(m, r.frames || 0), 0);

    const d = profile?.asDonor, r = profile?.asReceiver;
    const donorHtml = d && d.count > 0
        ? `عادتك معها: <strong>${escapeHtml(REFILL_LABELS[d.preferredRefill])}</strong> (${pct(d.preferredCount, d.count)}) · لم تتراجع بعد السحب: ${pct(d.held, d.followUps)}`
        : 'لم تُسجَّل لها عملية كمانحة بعد.';
    const recvHtml = r && r.count > 0
        ? `عادتك معها: <strong>${r.preferredPulled === 1 ? 'تسحب منها إطاراً' : 'لا تسحب منها شيئاً (تغطي براويزها)'}</strong> (${pct(r.preferredCount, r.count)}) · استجابت للدعم: ${pct(r.responded, r.followUps)}`
        : 'لم تُسجَّل لها عملية كمستلمة بعد.';

    return `<div style="text-align:right;">
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px;font-size:0.9em;">
            <span>🗒️ ${records.length} فحص</span>
            <span>🧱 الآن ${last ? last.frames : '—'} إطار</span>
            <span>📈 الأعلى ${peak}</span>
            ${last?.queenYear ? `<span>👑 ملكة ${escapeHtml(String(last.queenYear))}</span>` : ''}
        </div>
        <div style="margin:0 0 12px;padding:10px;border:1px solid var(--border-color);border-radius:8px;">
            <div style="font-weight:bold;margin-bottom:6px;">🔢 رقم الخلية</div>
            <div style="display:flex;gap:8px;align-items:center;">
                <input type="number" id="profile-new-id" min="1" value="${hiveId}" style="flex:1;min-width:0;margin:0;">
                <button type="button" id="profile-renumber" style="margin:0;flex-shrink:0;min-height:44px;">تغيير الرقم</button>
            </div>
            <small style="display:block;margin-top:6px;opacity:.75;">إذا تغيّر رقمها في المنحل. يبقى كل تاريخها، ولا يُضاف فحص جديد.</small>
        </div>
        <h4 style="margin:8px 0 4px;">كمانحة</h4><p style="margin:0;font-size:0.9em;">${donorHtml}</p>
        <h4 style="margin:10px 0 4px;">كمستلمة</h4><p style="margin:0;font-size:0.9em;">${recvHtml}</p>
        <h4 style="margin:12px 0 4px;">عمليات الدعم المسجّلة</h4>
        ${events.length === 0
            ? '<p style="margin:0;font-size:0.9em;opacity:.8;">لا توجد عمليات دعم بعد. تتكوّن الخبرة تلقائياً كلما سجّلتَ «تم الدعم».</p>'
            : `<ul id="profile-events" style="list-style:none;padding:0;margin:0;max-height:240px;overflow-y:auto;">${[...events].reverse().map(eventRow).join('')}</ul>`}
        <p style="margin:10px 0 0;font-size:0.78em;opacity:.7;">«استبعاد» يُخرج عملية خاطئة من حساب العادات فقط، ولا يغيّر أعداد الإطارات المسجّلة.</p>
    </div>`;
}

export async function openHiveProfile(hiveId, manager) {
    showModal({
        title: `🧠 ملف الخلية ${hiveId}`,
        message: '',
        customHTML: await render(hiveId, manager),
        showConfirm: false,
        cancelText: 'إغلاق'
    });
    const box = document.getElementById('modal-custom-content');
    box?.addEventListener('click', async (e) => {
        if (e.target.closest('#profile-renumber')) {
            const newId = parseInt(document.getElementById('profile-new-id')?.value, 10);
            if (newId === hiveId) return showNotification('الرقم الجديد مثل الحالي.', 'warning');
            const res = await manager.renumberHive(hiveId, newId);
            if (!res.ok) return showNotification(res.reason, 'error');
            hideModal();
            showNotification(`تم تغيير رقم الخلية ${hiveId} إلى ${newId}.`, 'success');
            return;
        }
        const btn = e.target.closest('[data-profile-ignore]');
        if (!btn) return;
        btn.disabled = true;
        try {
            const recordId = Number(btn.dataset.profileIgnore);
            const rec = (await manager.loadHistoryForHive(hiveId)).find(r => r.recordId === recordId);
            if (!rec) return;
            rec.transferIgnore = !rec.transferIgnore;
            await DBHelper.put('hives', rec);
            if (FirebaseHelper.currentUser) FirebaseHelper.saveItem('hives', rec.recordId, rec).catch(() => {});
            box.innerHTML = await render(hiveId, manager);
        } catch (err) {
            console.error(err);
            showNotification('تعذر تحديث العملية.', 'error');
        }
    });
}
