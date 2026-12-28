// معرّف ثابت لهذا الجهاز (يُنشأ مرة واحدة). يُكتب مع كل تعديل في السحابة ليعرف
// الخادم أي جهاز أجرى التعديل، فلا يرسل له إشعاراً بتعديله هو.
const KEY = 'beehive_device_id';

export function getDeviceId() {
    try {
        let id = localStorage.getItem(KEY);
        if (!id) {
            id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)).replace(/[^A-Za-z0-9-]/g, '');
            localStorage.setItem(KEY, id);
        }
        return id;
    } catch {
        return 'unknown-device';
    }
}
