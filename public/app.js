const $ = id => document.getElementById(id);
const headers = () => ({ 'Content-Type': 'application/json', 'x-admin-password': $('password').value });

async function upload(input) {
  const file = input.files[0];
  if (!file) return '';
  const r = await fetch('/api/upload?name=' + encodeURIComponent(file.name), {
    method: 'POST', headers: { 'x-admin-password': $('password').value }, body: file
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || 'فشل الرفع');
  return data.filePath;
}

async function loadPresets() {
  const { presets } = await (await fetch('/api/presets')).json();
  $('preset').innerHTML = '<option value="">بدون قالب</option>' +
    presets.map(p => `<option value="${p.id}" data-platform="${p.platform}" data-type="${p.type}" data-grade="${p.grade || ''}" data-time="${p.time}">${p.label} — ${p.time} القاهرة</option>`).join('');
  $('preset').onchange = () => {
    const o = $('preset').selectedOptions[0];
    if (!o.value) return;
    $('platform').value = o.dataset.platform;
    $('type').value = o.dataset.type;
    $('grade').value = o.dataset.grade;
    const today = new Date().toISOString().slice(0, 10);
    $('scheduledAt').value = `${today}T${o.dataset.time}`;
  };
}

async function loadItems() {
  const r = await fetch('/api/items', { headers: headers() });
  const db = await r.json();
  if (!r.ok) { $('items').textContent = db.error; return; }
  $('items').innerHTML = db.items.filter(i => i.status !== 'cancelled').map(i => `
    <div class="item"><b>${i.title}</b> — ${i.platform} — ${i.grade || ''}<br>
    الحالة: ${i.status} · الموعد: ${i.scheduledAt || 'فوري'}<br>
    ${i.filePath ? 'الملف: ' + i.filePath + '<br>' : ''}${i.coverPath ? 'الغلاف: ' + i.coverPath + '<br>' : ''}
    <button onclick="publishItem('${i.id}')">نشر / جدولة على المنصة</button>
    <button onclick="cancelItem('${i.id}')">إلغاء</button></div>`).join('') || 'لا عناصر بعد';
}

window.publishItem = async id => {
  const r = await fetch(`/api/items/${id}/publish`, { method: 'POST', headers: headers() });
  const data = await r.json();
  $('msg').textContent = r.ok ? 'تم النشر/الجدولة' : (data.results ? JSON.stringify(data.results) : data.error);
  loadItems();
};
window.cancelItem = async id => {
  await fetch(`/api/items/${id}`, { method: 'DELETE', headers: headers() });
  loadItems();
};

$('add').onclick = async () => {
  try {
    const item = {
      title: $('title').value, caption: $('caption').value, platform: $('platform').value,
      type: $('type').value, grade: $('grade').value,
      scheduledAt: $('scheduledAt').value ? new Date($('scheduledAt').value).toISOString() : '',
      filePath: await upload($('file')), coverPath: await upload($('cover'))
    };
    const r = await fetch('/api/items', { method: 'POST', headers: headers(), body: JSON.stringify(item) });
    const data = await r.json();
    $('msg').textContent = r.ok ? 'اتضاف لجدول النشر وسجل منع التكرار' : data.error;
    loadItems();
  } catch (e) { $('msg').textContent = e.message; }
};

$('clipBtn').onclick = async () => {
  try {
    const filePath = await upload($('clipFile'));
    const r = await fetch('/api/clip', { method: 'POST', headers: headers(),
      body: JSON.stringify({ filePath, start: +$('clipStart').value, duration: +$('clipDuration').value }) });
    const data = await r.json();
    $('clipMsg').textContent = r.ok ? 'المقطع جاهز: ' + data.filePath : data.error;
  } catch (e) { $('clipMsg').textContent = e.message; }
};

loadPresets();
loadItems();
