const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const DATA_FILE = path.join(ROOT, 'data', 'db.json');
const UPLOADS = path.join(ROOT, 'uploads');
fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
fs.mkdirSync(UPLOADS, { recursive: true });

const PRESETS = [
  { id: 'curiosity-yt', label: 'شورت فضولي — يوتيوب', platform: 'youtube', type: 'curiosity', time: '14:00' },
  { id: 'curiosity-fb', label: 'ريل فضولي — فيسبوك', platform: 'facebook', type: 'curiosity', time: '14:30' },
  ...['رابعة ابتدائي','خامسة ابتدائي','ساتة ابتدائي','أولى إعدادي','تانية إعدادي','تالتة إعدادي'].map((grade, i) => ({
    id: `exam-yt-${i+1}`, label: `مراجعة ${grade} — يوتيوب`, platform: 'youtube', type: 'exam', grade, time: `${15+i}:00`
  })),
  ...['رابعة ابتدائي','خامسة ابتدائي','ساتة ابتدائي','أولى إعدادي','تانية إعدادي','تالتة إعدادي'].map((grade, i) => ({
    id: `exam-fb-${i+1}`, label: `ريل مراجعة ${grade} — فيسبوك`, platform: 'facebook', type: 'exam', grade, time: `${15+i}:30`
  })),
  { id: 'lesson-g4', label: 'درس رابعة الطويل', platform: 'both', type: 'lesson', grade: 'رابعة ابتدائي', time: '15:00' },
  { id: 'lesson-g5', label: 'درس خامسة الطويل', platform: 'both', type: 'lesson', grade: 'خامسة ابتدائي', time: '16:00' },
  { id: 'lesson-g6', label: 'درس ساتة الطويل', platform: 'both', type: 'lesson', grade: 'ساتة ابتدائي', time: '17:00' },
];

function loadDb() {
  if (!fs.existsSync(DATA_FILE)) return { items: [], registry: [] };
  try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch { return { items: [], registry: [] }; }
}
function saveDb(db) { fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 2)); }
function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
function fingerprint(item) {
  return crypto.createHash('sha256')
    .update([item.platform, item.type, item.grade || '', (item.title || '').trim(), (item.scheduledAt || '').slice(0, 10)].join('|'))
    .digest('hex').slice(0, 16);
}
function authorized(req) {
  const pass = process.env.ADMIN_PASSWORD;
  if (!pass) return false;
  return req.headers['x-admin-password'] === pass;
}

async function publishFacebook(item) {
  const pageId = process.env.FB_PAGE_ID, token = process.env.FB_PAGE_ACCESS_TOKEN;
  if (!pageId || !token) return { ok: false, error: 'FB_PAGE_ID / FB_PAGE_ACCESS_TOKEN غير مضبوطة' };
  const params = new URLSearchParams({ message: item.caption || item.title, access_token: token });
  if (item.link) params.set('link', item.link);
  if (item.scheduledAt && new Date(item.scheduledAt) > new Date(Date.now() + 10 * 60000)) {
    params.set('published', 'false');
    params.set('scheduled_publish_time', String(Math.floor(new Date(item.scheduledAt).getTime() / 1000)));
  }
  const r = await fetch(`https://graph.facebook.com/v21.0/${pageId}/feed`, { method: 'POST', body: params });
  const data = await r.json();
  return r.ok ? { ok: true, id: data.id } : { ok: false, error: data.error?.message || 'Facebook error' };
}

async function youtubeAccessToken() {
  const { YOUTUBE_CLIENT_ID: id, YOUTUBE_CLIENT_SECRET: secret, YOUTUBE_REFRESH_TOKEN: refresh } = process.env;
  if (!id || !secret || !refresh) return null;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_secret: secret, refresh_token: refresh, grant_type: 'refresh_token' })
  });
  const data = await r.json();
  return data.access_token || null;
}

async function publishYouTube(item) {
  const token = await youtubeAccessToken();
  if (!token) return { ok: false, error: 'بيانات YouTube OAuth غير مضبوطة أو غير صالحة' };
  if (!item.filePath || !fs.existsSync(path.join(ROOT, item.filePath))) {
    return { ok: false, error: 'ارفع ملف الفيديو أولًا قبل الرفع ليوتيوب' };
  }
  const meta = { snippet: { title: item.title, description: item.caption || '', categoryId: '27' },
    status: { privacyStatus: item.scheduledAt && new Date(item.scheduledAt) > new Date() ? 'private' : 'public',
      ...(item.scheduledAt && new Date(item.scheduledAt) > new Date() ? { publishAt: new Date(item.scheduledAt).toISOString() } : {}),
      selfDeclaredMadeForKids: false } };
  const boundary = '----elazhary' + Date.now();
  const file = fs.readFileSync(path.join(ROOT, item.filePath));
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: video/*\r\n\r\n`),
    file, Buffer.from(`\r\n--${boundary}--`)
  ]);
  const r = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=multipart&part=snippet,status', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': `multipart/related; boundary=${boundary}` }, body
  });
  const data = await r.json();
  return r.ok ? { ok: true, id: data.id, url: `https://youtu.be/${data.id}` } : { ok: false, error: data.error?.message || 'YouTube error' };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname === '/api/health') return send(res, 200, { ok: true, app: 'Mohamed Elazhary Content Manager', timezone: process.env.TIMEZONE || 'Africa/Cairo' });
    if (url.pathname === '/api/presets') return send(res, 200, { presets: PRESETS });
    if (url.pathname.startsWith('/api/') && !authorized(req)) return send(res, 401, { error: 'كلمة سر الإدارة مطلوبة' });

    if (url.pathname === '/api/items' && req.method === 'GET') return send(res, 200, loadDb());
    if (url.pathname === '/api/items' && req.method === 'POST') {
      const item = JSON.parse((await readBody(req)).toString() || '{}');
      if (!item.title || !item.platform) return send(res, 400, { error: 'العنوان والمنصة مطلوبان' });
      const db = loadDb();
      item.id = crypto.randomUUID();
      item.status = item.status || 'scheduled';
      item.createdAt = new Date().toISOString();
      item.fingerprint = fingerprint(item);
      const dup = db.items.find(i => i.fingerprint === item.fingerprint && i.status !== 'cancelled');
      if (dup) return send(res, 409, { error: 'تكرار ممنوع: نفس العنصر مسجل بالفعل في سجل النشر', duplicateId: dup.id });
      db.items.push(item);
      db.registry.push({ fingerprint: item.fingerprint, itemId: item.id, at: item.createdAt, action: 'intent' });
      saveDb(db);
      return send(res, 201, item);
    }
    const itemMatch = url.pathname.match(/^\/api\/items\/([\w-]+)$/);
    if (itemMatch && req.method === 'DELETE') {
      const db = loadDb();
      const item = db.items.find(i => i.id === itemMatch[1]);
      if (item) item.status = 'cancelled';
      saveDb(db);
      return send(res, 200, { ok: true });
    }
    const pubMatch = url.pathname.match(/^\/api\/items\/([\w-]+)\/publish$/);
    if (pubMatch && req.method === 'POST') {
      const db = loadDb();
      const item = db.items.find(i => i.id === pubMatch[1]);
      if (!item) return send(res, 404, { error: 'غير موجود' });
      if (item.status === 'published') return send(res, 409, { error: 'منشور بالفعل — التكرار ممنوع' });
      const results = {};
      if (item.platform === 'facebook' || item.platform === 'both') results.facebook = await publishFacebook(item);
      if (item.platform === 'youtube' || item.platform === 'both') results.youtube = await publishYouTube(item);
      const ok = Object.values(results).some(r => r.ok);
      if (ok) { item.status = 'published'; item.publishedAt = new Date().toISOString(); item.results = results; }
      db.registry.push({ fingerprint: item.fingerprint, itemId: item.id, at: new Date().toISOString(), action: ok ? 'published' : 'publish-failed', results });
      saveDb(db);
      return send(res, ok ? 200 : 502, { item, results });
    }
    if (url.pathname === '/api/upload' && req.method === 'POST') {
      const name = path.basename(url.searchParams.get('name') || 'file.bin').replace(/[^\w.\-]/g, '_');
      const fileName = `${Date.now()}-${name}`;
      const data = await readBody(req);
      fs.writeFileSync(path.join(UPLOADS, fileName), data);
      return send(res, 201, { filePath: `uploads/${fileName}`, bytes: data.length });
    }
    if (url.pathname === '/api/clip' && req.method === 'POST') {
      const { filePath, start = 0, duration = 30 } = JSON.parse((await readBody(req)).toString() || '{}');
      const input = path.join(ROOT, filePath || '');
      if (!filePath || !fs.existsSync(input)) return send(res, 400, { error: 'ملف الفيديو غير موجود' });
      const outName = `clip-${Date.now()}.mp4`;
      const out = path.join(UPLOADS, outName);
      await new Promise((resolve, reject) => {
        const p = spawn('ffmpeg', ['-y', '-ss', String(start), '-i', input, '-t', String(duration), '-c', 'copy', out]);
        p.on('error', reject);
        p.on('close', code => code === 0 ? resolve() : reject(new Error('ffmpeg failed — تأكد أن ffmpeg مثبت على الاستضافة')));
      });
      return send(res, 201, { filePath: `uploads/${outName}` });
    }

    const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const full = path.join(ROOT, 'public', file);
    if (!full.startsWith(path.join(ROOT, 'public')) || !fs.existsSync(full)) return send(res, 404, 'غير موجود', 'text/plain; charset=utf-8');
    const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript; charset=utf-8' };
    return send(res, 200, fs.readFileSync(full), types[path.extname(full)] || 'application/octet-stream');
  } catch (e) {
    return send(res, 500, { error: e.message });
  }
});

server.listen(PORT, () => console.log(`Content Manager running on http://localhost:${PORT}`));
