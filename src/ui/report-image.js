// يرسم التقرير صورةً، ويعرضها قبل المشاركة مع خيار النص.
import { showNotification } from './notifications.js';

const W = 1080, P = 48;

function wrap(ctx, text, max) {
    const lines = [];
    let line = '';
    for (const word of String(text).split(' ')) {
        const next = line ? `${line} ${word}` : word;
        if (line && ctx.measureText(next).width > max) { lines.push(line); line = word; } else line = next;
    }
    return [...lines, line];
}

export function drawReport(siteName, date, model) {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = 8000;
    const ctx = canvas.getContext('2d');
    const family = getComputedStyle(document.body).fontFamily;
    const font = (size, bold) => { ctx.font = `${bold ? 700 : 400} ${size}px ${family}`; };
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const fill = (color, x, y, w, h) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
    let y = 0;
    const text = (value, size, bold, color = '#3f2d1d', gap = 1.6) => {
        font(size, bold);
        for (const line of wrap(ctx, value, W - 2 * P)) {
            ctx.fillStyle = color;
            ctx.fillText(line, W - P, y + size * gap / 2);
            y += size * gap;
        }
    };
    fill('#fffaf2', 0, 0, W, canvas.height);
    fill('#b4530a', 0, 0, W, 190);
    y = 26;
    text(`📋 تقرير المنحل${siteName ? ` — ${siteName}` : ''}`, 48, true, '#fff');
    text(`${date} · الخلايا ${model.total} · متوسط الإطارات ${model.avg}`, 32, false, '#fff');
    y = 215;
    for (const table of model.tables) {
        text(table.title, 38, true, '#b4530a');
        [table.head, ...table.rows].forEach((row, i) => {
            font(30, i === 0);
            const cells = row.map((c, k) => wrap(ctx, c, table.widths[k] * (W - 2 * P) - 28));
            const h = Math.max(...cells.map((c) => c.length)) * 46 + 22;
            fill(i === 0 ? '#f6e3c8' : i % 2 ? '#ffffff' : '#fdf3e4', P, y, W - 2 * P, h);
            let right = W - P;
            cells.forEach((lines, k) => {
                const w = table.widths[k] * (W - 2 * P);
                ctx.strokeStyle = '#e4cba6';
                ctx.strokeRect(right - w, y, w, h);
                ctx.fillStyle = '#3f2d1d';
                lines.forEach((line, n) => ctx.fillText(line, right - 14, y + 34 + n * 46));
                right -= w;
            });
            y += h;
        });
        y += 8;
        text(table.note, 26, false, '#7a6650');
        y += 26;
    }
    text('الخلاصة', 38, true, '#b4530a');
    model.summary.forEach((s) => text(`• ${s}`, 32));
    y += 20;
    text('— من تطبيق إدارة المناحل', 26, false, '#7a6650');
    const out = document.createElement('canvas');
    out.width = W;
    out.height = Math.min(Math.ceil(y + 30), canvas.height);
    out.getContext('2d').drawImage(canvas, 0, 0);
    return out;
}

export async function showReportDialog(canvas, title, text) {
    await document.fonts?.ready;
    const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'));
    const file = new File([blob], 'apiary-report.png', { type: 'image/png' });
    const url = URL.createObjectURL(blob);
    const dialog = document.createElement('dialog');
    dialog.className = 'report-dialog';
    dialog.innerHTML = '<img alt="معاينة تقرير المنحل"><div><button type="button" class="btn btn-primary" data-r="image">مشاركة كصورة</button><button type="button" class="btn" data-r="text">مشاركة كنص</button><button type="button" class="btn" data-r="close">إغلاق</button></div>';
    dialog.querySelector('img').src = url;
    dialog.addEventListener('close', () => { URL.revokeObjectURL(url); dialog.remove(); });
    dialog.addEventListener('click', async (e) => {
        const kind = e.target.dataset.r;
        if (!kind) return;
        try {
            if (kind === 'image') {
                if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title });
                else Object.assign(document.createElement('a'), { href: url, download: file.name }).click();
            } else if (kind === 'text') {
                if (navigator.share) await navigator.share({ title, text });
                else { await navigator.clipboard.writeText(text); dialog.close(); showNotification('تم نسخ التقرير. الصقه في واتساب أو أي تطبيق.', 'success'); }
            } else dialog.close();
        } catch (err) { if (err?.name !== 'AbortError') console.warn(err); }
    });
    document.body.appendChild(dialog);
    dialog.showModal();
}
