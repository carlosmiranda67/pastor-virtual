/**
 * PASTOR VIRTUAL PARA TIKTOK LIVE
 *  - Escenario:  http://localhost:3000          (lo que se transmite)
 *  - Panel:      http://localhost:3000/panel    (control: puente, avatar, voz, cerebro, sermones)
 * Uso:  npm start        |   npm run demo  (comentarios simulados)
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const os = require('os');
const { WebSocketServer } = require('ws');
const brain = require('./brain');

const ROOT = __dirname;
// funciona con carpetas (public/, data/) o con todos los archivos sueltos en la raíz
const PUB = fs.existsSync(path.join(ROOT, 'public')) ? path.join(ROOT, 'public') : ROOT;
const MEDIA = path.join(PUB, 'media');
const CONFIG_FILE = path.join(fs.existsSync(path.join(ROOT, 'data')) ? path.join(ROOT, 'data') : ROOT, 'config.json');
fs.mkdirSync(MEDIA, { recursive: true });

// ---------- Configuración (se edita desde el panel) ----------
const DEFAULTS = {
  tiktok: { username: 'carlos.miranda0657', tiktoolKey: '', eulerKey: '', ruta: 'euler' },
  pastor: { name: 'Pastor Daniel', church: 'Iglesia Luz Viva', info: 'escríbenos en privado y con gusto te damos la dirección y los horarios.', helpline: '' },
  voice: { name: '', rate: 0.92, pitch: 0.9, hombre: true },
  media: { idle: '', talk: '', bg: '' },
  avatar: { chroma: true, keyColor: '#00ff00', similarity: 0.36, smooth: 0.08, scale: 100, x: 50, y: 0, pulpit: true, mic: true },
  stage: { feed: true, captions: true },
  brain: { mode: 'ambos', gap: 2, idle: 12, engageEvery: 3, trivia: true, donate: true, donateEvery: 6 },
  ai: { enabled: false, key: '', model: 'claude-haiku-5-5' },
};
function merge(a, b) {
  const out = { ...a };
  for (const k of Object.keys(b || {})) out[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? merge(a[k] || {}, b[k]) : b[k];
  return out;
}
let config = DEFAULTS;
try { config = merge(DEFAULTS, JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'))); } catch { /* primera vez */ }
applyEnv();
const saveConfig = () => fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
// Las keys nunca se mandan a las pantallas: solo se indica si existen
function applyEnv() {
  const e = process.env;
  if (e.TIKTOK_USER) config.tiktok.username = e.TIKTOK_USER.trim();
  if (e.TIKTOOL_KEY) config.tiktok.tiktoolKey = e.TIKTOOL_KEY.trim();
  if (e.EULER_KEY || e.EULER_API_KEY) config.tiktok.eulerKey = (e.EULER_API_KEY || e.EULER_KEY).trim();
  if (e.TIKTOK_RUTA) config.tiktok.ruta = e.TIKTOK_RUTA.trim().toLowerCase();
  if (e.AI_KEY) { config.ai.key = e.AI_KEY.trim(); config.ai.enabled = true; }
}
const publicConfig = () => ({ ...config, ai: { ...config.ai, key: config.ai.key ? '••••' : '' }, tiktok: { username: config.tiktok.username, tiktoolKey: config.tiktok.tiktoolKey ? '••••' : '', tiktoolTail: config.tiktok.tiktoolKey ? config.tiktok.tiktoolKey.slice(-4) : '', eulerKey: config.tiktok.eulerKey ? '••••' : '', ruta: config.tiktok.ruta || '' } });

const PORT = Number(process.env.PORT || 3000);
// Clave del panel: obligatoria cuando está publicado en internet (variable PANEL_PASSWORD)
const PANEL_PASSWORD = (process.env.PANEL_CLAVE || process.env.PANEL_PASSWORD || '').trim();
const authOk = (k) => !PANEL_PASSWORD || String(k || '').trim() === PANEL_PASSWORD;
let demo = process.argv.includes('--demo');

// ---------- Servidor web ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.json': 'application/json', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.m4v': 'video/mp4' };
const SLOTS = ['idle', 'talk', 'bg', 'p_normal', 'p_hablando', 'p_ojos', 'p_sonrisa', 'p_biblia', 'p_biblia_hablando', 'p_orando', 'p_orando_hablando'];

function serveFile(req, res, file) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('No encontrado'); }
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const range = req.headers.range;
    if (range && /^video/.test(type)) { // los videos necesitan rangos para repetirse en bucle
      const [s, e] = range.replace('bytes=', '').split('-');
      const start = Number(s), end = e ? Number(e) : st.size - 1;
      res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 });
      return fs.createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': st.size, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store, must-revalidate' });
    fs.createReadStream(file).pipe(res);
  });
}

// ---- Voz masculina neuronal (Edge TTS), con caché; si falla el escenario usa la voz del aparato ----
const ttsCache = new Map();
async function ttsMp3(text, voiceName) {
  const key = voiceName + '|' + text;
  if (ttsCache.has(key)) return ttsCache.get(key);
  const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');
  const t = new MsEdgeTTS();
  await t.setMetadata(voiceName, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const r = await t.toStream(text, { rate: -0.08, pitch: '-4Hz' });
  const buf = await new Promise((ok, no) => { const ch = []; r.audioStream.on('data', (d) => ch.push(d)); r.audioStream.on('end', () => ok(Buffer.concat(ch))); r.audioStream.on('error', no); setTimeout(() => no(new Error('timeout')), 15000); });
  if (!buf.length) throw new Error('vacío');
  ttsCache.set(key, buf); if (ttsCache.size > 300) ttsCache.delete(ttsCache.keys().next().value);
  return buf;
}
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/tts') {
    const text = (url.searchParams.get('t') || '').slice(0, 600);
    const v = /^[a-z]{2}-[A-Z]{2}-\w+Neural$/.test(url.searchParams.get('v') || '') ? url.searchParams.get('v') : 'es-MX-JorgeNeural';
    if (!text) { res.writeHead(400); return res.end(); }
    ttsMp3(text, v).then((b) => { res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': b.length, 'Cache-Control': 'public, max-age=86400' }); res.end(b); })
      .catch((e) => { console.log('TTS falló:', e.message); res.writeHead(503); res.end(); });
    return;
  }
  // Subida de video/foto: POST /api/upload?slot=idle|talk|bg&name=archivo.mp4  (cuerpo = archivo)
  if (req.method === 'POST' && url.pathname === '/api/upload') {
    if (!authOk(req.headers['x-clave'] || '')) { res.writeHead(401); return res.end('Clave incorrecta'); }
    const slot = url.searchParams.get('slot');
    const ext = path.extname(url.searchParams.get('name') || '').toLowerCase();
    if (!SLOTS.includes(slot) || !MIME[ext] || /html|js|json|css|svg/.test(ext)) { res.writeHead(400); return res.end('Archivo no válido'); }
    const name = `${slot}-${Date.now()}${ext}`;
    const out = fs.createWriteStream(path.join(MEDIA, name));
    req.pipe(out);
    out.on('finish', () => {
      const old = config.media[slot];
      config.media[slot] = '/media/' + name;
      saveConfig();
      if (old && old.startsWith('/media/')) fs.unlink(path.join(PUB, old), () => {});
      broadcast('config', { config: publicConfig() });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, url: config.media[slot] }));
    });
    out.on('error', () => { res.writeHead(500); res.end('Error al guardar'); });
    return;
  }
  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';
  if (p === '/panel') p = '/panel.html';
  const file = path.join(PUB, p);
  // solo se sirven las páginas y los archivos subidos; nunca el código ni la configuración
  if (!file.startsWith(PUB) || !(/^\/[\w-]+\.html$/.test(p) || /^\/(manifest\.json|icon-(192|512)\.png)$/.test(p) || p.startsWith('/media/'))) { res.writeHead(404); return res.end('No encontrado'); }
  serveFile(req, res, file);
});

// ---------- WebSocket: escenario y panel ----------
const wss = new WebSocketServer({ server });
const diagLog = [];
function diag(line) {
  const t = new Date().toLocaleTimeString('es-VE', { timeZone: 'America/Caracas', hour12: false });
  const e = `${t}  ${line}`; diagLog.push(e); if (diagLog.length > 120) diagLog.shift();
  const msg = JSON.stringify({ type: 'diag', line: e });
  for (const c of wss.clients) if (c.readyState === 1 && c.role === 'panel') c.send(msg);
}
for (const k of ['log', 'warn', 'error']) { const o = console[k].bind(console); console[k] = (...a) => { o(...a); try { diag(a.map((x) => (x && x.stack) || (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(' ').slice(0, 400)); } catch { /* */ } }; }
const state = { coins: 0, comments: 0, likes: 0, viewers: 0, live: false, status: 'Desconectado', paused: false };
const log = [];

const BUILD = String(Date.now()); // cambia en cada reinicio/despliegue: las pantallas abiertas se recargan solas
function broadcast(type, payload = {}) {
  const msg = JSON.stringify({ type, ...payload });
  for (const c of wss.clients) if (c.readyState === 1) c.send(msg);
}
function toPanels(type, payload = {}) {
  const msg = JSON.stringify({ type, ...payload });
  for (const c of wss.clients) if (c.readyState === 1 && c.role === 'panel') c.send(msg);
}
function setStatus(live, text) { state.live = live; state.status = text; broadcast('status', { live, text }); }

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'hello', build: BUILD, config: publicConfig(), state, demo, sermons: brain.listSermons(), sermon: brain.sermonState(), queue: queueView(), log: log.slice(-40), diag: diagLog.slice(-80) }));
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    // las órdenes del panel solo se aceptan de un panel con la clave correcta
    const PANEL_ONLY = ['setConfig', 'clearMedia', 'connect', 'disconnect', 'demo', 'sim', 'say', 'preach', 'engage', 'dinamica', 'reloadAll', 'apertura', 'donate', 'trivia', 'answer', 'drop', 'skip', 'pause', 'saveSermons', 'getKey', 'extStatus', 'extEvent', 'extDiag'];
    if (PANEL_ONLY.includes(m.type) && ws.role !== 'panel') return;
    switch (m.type) {
      case 'role':
        if (m.role === 'panel' && !authOk(m.clave || '')) { ws.send(JSON.stringify({ type: 'auth', ok: false })); break; }
        ws.role = m.role; if (m.role === 'panel') ws.send(JSON.stringify({ type: 'auth', ok: true })); break;
      case 'spoken': pastorFinishedSpeaking(); break;
      case 'voices': toPanels('voices', { voices: m.voices }); break;
      case 'getVoices': broadcast('sendVoices'); break;
      // ---- órdenes del panel ----
      case 'setConfig': {
        const next = merge(config, m.config || {});
        for (const k of ['tiktoolKey', 'eulerKey']) if (next.tiktok[k] === '••••') next.tiktok[k] = config.tiktok[k];
        if (next.ai.key === '••••') next.ai.key = config.ai.key;
        for (const k of ['tiktoolKey', 'eulerKey']) if (typeof next.tiktok[k] === 'string') next.tiktok[k] = next.tiktok[k].trim();
        const bridgeChanged = JSON.stringify(next.tiktok) !== JSON.stringify(config.tiktok);
        config = next; saveConfig();
        broadcast('config', { config: publicConfig() });
        if (bridgeChanged && bridge) stopBridge();
        break;
      }
      case 'clearMedia': if (SLOTS.includes(m.slot)) { config.media[m.slot] = ''; saveConfig(); broadcast('config', { config: publicConfig() }); } break;
      case 'connect': {
        const t = m.tiktok || {};
        const nt = { ...config.tiktok };
        if (typeof t.username === 'string') nt.username = t.username.trim();
        for (const k of ['tiktoolKey', 'eulerKey']) if (typeof t[k] === 'string' && t[k].trim() && !/^•+$/.test(t[k].trim())) nt[k] = t[k].trim();
        if (t.ruta === 'euler' || t.ruta === '') nt.ruta = t.ruta;
        config.tiktok = nt; saveConfig(); broadcast('config', { config: publicConfig() });
        demo = false; stopDemo(); startBridge(); break;
      }
      case 'disconnect': stopBridge(); stopDemo(); broadcast('bridgeStop'); break;
      case 'getKey': if (config.tiktok.tiktoolKey && config.tiktok.username && !bridge && !demo) ws.send(JSON.stringify({ type: 'bridgeGo', user: config.tiktok.username.replace(/^@/, '').trim(), key: config.tiktok.tiktoolKey })); break;
      case 'extStatus': { if (m.live && !state.live && Date.now() - liveStartAt > 600000) startOpening(); setStatus(!!m.live, String(m.text || '').slice(0, 160)); if (m.live) tick(); break; }
      case 'extEvent': bridgeEvent(String(m.ev || ''), m.data && typeof m.data === 'object' ? m.data : {}); break;
      case 'extDiag': diag(String(m.line || '').slice(0, 300)); break;
      case 'sim': { const n = String(m.nick || 'Hermano Prueba').slice(0, 40), u = n.toLowerCase().replace(/\W/g, '');
        if (m.kind === 'chat') bridgeEvent('chat', { user: { uniqueId: u, nickname: n }, comment: String(m.text || 'Amén, Dios te bendiga').slice(0, 300) });
        else if (m.kind === 'gift') bridgeEvent('gift', { user: { uniqueId: u, nickname: n }, giftName: m.gift || 'Rosa', repeatCount: 1, diamondCount: Number(m.coins) || 1 });
        else if (m.kind === 'like') onLikes(state.likes + 15);
        else if (m.kind === 'follow') bridgeEvent('follow', { user: { uniqueId: u, nickname: n } });
        break; }
      case 'demo': stopBridge(); demo = true; startDemo(); break;
      case 'apertura': startOpening(); tick(); break;
      case 'say': if (m.text && m.text.trim()) { const n=[...wss.clients].filter(c=>c.role==='stage'&&c.readyState===1).length; if(!n) ws.send(JSON.stringify({type:'toast',text:'⚠ No hay escenario abierto. Ábrelo en este u otro aparato y toca Empezar.'})); else ws.send(JSON.stringify({type:'toast',text:'🔊 Enviado a '+n+' escenario(s). Suena donde esté abierto (sube volumen, quita audífonos).'})); speakNow(m.text.trim(), [], 'manual'); } break;
      case 'preach': if (m.id) brain.startSermon(m.id); preachNow(); break;
      case 'dinamica': speakNow(brain.startDynamic() || 'Escribe amén en el chat si crees.', [], 'interaccion'); break;
      case 'engage': speakNow(brain.reply([{ kind: 'engage' }], brainCfg()), [], 'interaccion'); break;
      case 'donate': lastDonateAt = Date.now(); speakNow(brain.reply([{ kind: 'donate' }], brainCfg()), [], 'interaccion'); break;
      case 'trivia': speakNow(brain.startTrivia(), [], 'trivia'); break;
      case 'answer': { const i = queue.findIndex((q) => q.id === m.id); if (i >= 0) { const [it] = queue.splice(i, 1); respond([it]); } break; }
      case 'drop': { const i = queue.findIndex((q) => q.id === m.id); if (i >= 0) queue.splice(i, 1); toPanels('queue', { queue: queueView() }); break; }
      case 'reloadAll': broadcast('reload'); break;
      case 'skip': broadcast('stop'); pastorFinishedSpeaking(); break;
      case 'pause': state.paused = !!m.paused; broadcast('paused', { paused: state.paused }); if (!state.paused) tick(); break;
      case 'saveSermons': brain.saveSermons(m.sermons || []); broadcast('sermons', { sermons: brain.listSermons(), full: brain.getSermons() }); break;
      case 'getSermons': ws.send(JSON.stringify({ type: 'sermons', sermons: brain.listSermons(), full: brain.getSermons() })); break;
    }
  });
});

// ---------- Cola de lo que el pastor va a responder ----------
let nextId = 1;
const queue = [];
const recentJoins = [];
const byPriority = (a, b) => b.priority - a.priority || a.at - b.at;
const queueView = () => queue.slice().sort(byPriority).slice(0, 30).map((q) => ({ id: q.id, kind: q.kind, nickname: q.nickname, text: q.text, cat: q.cat, priority: q.priority }));

function enqueue(item) {
  queue.push({ id: nextId++, at: Date.now(), ...item });
  if (queue.length > 80) { queue.sort(byPriority); queue.length = 50; }
  toPanels('queue', { queue: queueView() });
  tick();
}

// ---------- Eventos del live ----------
let lastActivityAt = Date.now();
function onChat({ user, nickname, avatar, text }) {
  state.comments++; broadcast('comments', { count: state.comments });
  if (brain.checkTrivia(text)) { // primer acierto de la trivia: se celebra de inmediato
    broadcast('chat', { user, nickname, avatar, text, cat: 'trivia' });
    lastActivityAt = Date.now();
    return enqueue({ kind: 'trivia', priority: 4, cat: 'trivia', user, nickname, text, win: brain.triviaWinner(nickname) });
  }
  if (brain.dynamicMatch(text)) { // respuesta a la dinámica: se agradece por nombre
    broadcast('chat', { user, nickname, avatar, text, cat: 'alabanza' });
    lastActivityAt = Date.now();
    return enqueue({ kind: 'dinamica', priority: 1, cat: 'dinamica', dyn: brain.dynamicId(), user, nickname, text });
  }
  const c = brain.classify(text);
  broadcast('chat', { user, nickname, avatar, text, cat: c.cat });
  lastActivityAt = Date.now();
  if (c.priority >= 0) enqueue({ kind: 'chat', user, nickname, text, ...c });
}
function onGift({ user, nickname, avatar, gift, count, coins = 0 }) {
  state.coins += coins; broadcast('coins', { total: state.coins });
  broadcast('gift', { user, nickname, avatar, gift, count, coins });
  enqueue({ kind: 'gift', priority: 3, cat: 'regalo', user, nickname, text: `envió ${count > 1 ? count + ' × ' : ''}${gift}`, gift, count });
}
function onFollow({ user, nickname }) { broadcast('follow', { user, nickname }); enqueue({ kind: 'follow', priority: 3, cat: 'seguidor', user, nickname, text: 'empezó a seguir' }); }
function onShare({ user, nickname }) { broadcast('share', { user, nickname }); enqueue({ kind: 'share', priority: 3, cat: 'compartir', user, nickname, text: 'compartió el live' }); }
function onJoin({ nickname, user }) { recentJoins.push(nickname || user); if (recentJoins.length > 20) recentJoins.shift(); }
const hitMeta = new Set();
function meta(what, n, list) {
  const t = list.filter((x) => n >= x && !hitMeta.has(what + x)).pop();
  if (!t) return;
  list.filter((x) => x <= t).forEach((x) => hitMeta.add(what + x));
  enqueue({ kind: 'milestone', priority: 3, cat: 'meta', what, n: t, nickname: '', text: `meta de ${what}: ${t}` });
}
function onLikes(total) { state.likes = total; broadcast('likes', { total }); meta('likes', total, [100, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000]); }
function onViewers(count) { state.viewers = count; broadcast('viewers', { count }); meta('vistas', count, [10, 25, 50, 100, 200, 500, 1000]); }

// ---------- Decide qué decir ----------
// ---- Apertura del live: los primeros minutos engancha a la gente para que se quede ----
const OPENING = [
  { at: 0, k: 'apertura' }, { at: 30, k: 'dinamica' }, { at: 75, k: 'gancho' }, { at: 120, k: 'trivia' },
  { at: 170, k: 'ruegoCompartir' }, { at: 220, k: 'gancho' }, { at: 270, k: 'dinamica' }, { at: 330, k: 'oracionTodos' },
  { at: 400, k: 'gancho' }, { at: 470, k: 'ruegoCompartir' }];
let liveStartAt = 0, openingIdx = 0;
function startOpening() { liveStartAt = Date.now(); openingIdx = 0; }
function openingStep() {
  if (!liveStartAt || openingIdx >= OPENING.length) return null;
  const st = OPENING[openingIdx];
  if (Date.now() - liveStartAt < st.at * 1000) return null;
  openingIdx++;
  if (st.k === 'dinamica') return brain.startDynamic();
  if (st.k === 'trivia') return brain.triviaActive() ? null : brain.startTrivia();
  return brain.reply([{ kind: st.k }], brainCfg());
}
let lastDonateAt = Date.now(), lastRecapAt = Date.now(), lastKind = '';
let speaking = false, speakingTimer = null, lastReplyAt = 0, repliesSinceEngage = 0, tickTimer = null;
const brainCfg = () => ({ pastor: config.pastor.name, church: config.pastor.church, info: config.pastor.info, helpline: config.pastor.helpline });

function pastorFinishedSpeaking() {
  speaking = false;
  clearTimeout(speakingTimer);
  clearTimeout(tickTimer);
  tickTimer = setTimeout(tick, 300);
}

function speakNow(text, replyTo = [], kind = 'respuesta', extra = {}) {
  if (!text) return;
  speaking = true;
  lastKind = kind;
  lastReplyAt = Date.now();
  lastActivityAt = Date.now();
  broadcast('pastor', { text, replyTo, kind, ...extra });
  const entry = { at: Date.now(), text, kind, to: replyTo.map((r) => r.nickname).join(', ') };
  log.push(entry); if (log.length > 200) log.shift();
  toPanels('log', { entry });
  console.log(`🙏 ${text}`);
  // si ninguna pantalla avisa que terminó de hablar, se sigue tras un tiempo estimado
  clearTimeout(speakingTimer);
  speakingTimer = setTimeout(pastorFinishedSpeaking, Math.min(45000, 3000 + text.split(/\s+/).length * 480));
}

// ---------- IA solo para casos especiales (opcional) ----------
// Entra cuando el cerebro propio no reconoce la pregunta o el comentario es largo y no encaja en ningún tema.
function needsAI(batch) {
  const b = batch[0];
  if (!config.ai.enabled || !config.ai.key || batch.length !== 1 || b.kind !== 'chat') return false;
  if (b.cat === 'pregunta') return b.faq === undefined && !b.topic;
  return b.cat === 'comentario' && String(b.text).split(/\s+/).length >= 6;
}
async function aiReply(b) {
  const system = `Eres ${config.pastor.name}, pastor cristiano de "${config.pastor.church}", en un TikTok LIVE en español. Tu respuesta se lee en voz alta.
Responde a ${brain.cleanName(b.nickname)} por su nombre, con calidez, en 1 a 3 frases (máximo 50 palabras), con un versículo o principio bíblico cuando venga al caso. Sin emojis, listas ni símbolos.
Si te preguntan si eres real, di que eres un pastor virtual. No des consejos médicos, legales ni financieros. No pidas dinero ni prometas milagros. Evita la política. Si alguien está en peligro, pídele buscar ayuda de inmediato.`;
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 9000);
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: ctrl.signal,
      headers: { 'content-type': 'application/json', 'x-api-key': config.ai.key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: config.ai.model || 'claude-haiku-5-5', max_tokens: 200, system, messages: [{ role: 'user', content: `${b.nickname} escribió: "${b.text}"` }] }),
    });
    if (!r.ok) throw new Error(r.status + ' ' + (await r.text()).slice(0, 120));
    const d = await r.json();
    return (d.content || []).map((c) => c.text || '').join(' ').replace(/[*_#]/g, '').trim();
  } finally { clearTimeout(t); }
}

async function respond(batch) {
  repliesSinceEngage++;
  let text = batch[0].kind === 'trivia' ? batch[0].win : '';
  if (needsAI(batch)) {
    speaking = true; // evita que se cruce otra respuesta mientras la IA piensa
    try { text = await aiReply(batch[0]); console.log('✨ (respuesta con IA)'); } catch (e) { console.log('IA no disponible, uso el cerebro propio:', e.message); }
    speaking = false;
  }
  speakNow(text || brain.reply(batch, brainCfg()), batch.filter((b) => b.nickname).map((b) => ({ nickname: b.nickname, text: b.text, kind: b.kind })), 'respuesta');
  toPanels('queue', { queue: queueView() });
}

function preachNow() {
  // entre parte y parte del sermón, a veces una pregunta al público
  if (lastKind === 'sermon' && Math.random() < 0.35) return speakNow(brain.reply([{ kind: 'puente' }], brainCfg()), [], 'interaccion');
  const part = brain.preachNext();
  if (!part) return false;
  speakNow(part.text, [], 'sermon', { sermon: part.sermon, part: part.part, total: part.total });
  toPanels('sermon', { sermon: brain.sermonState() });
  return true;
}

function takeBatch() {
  queue.sort(byPriority);
  const cutoff = Date.now() - 90000; // comentarios normales viejos se descartan para no ir atrasado
  for (let i = queue.length - 1; i >= 0; i--) if (queue[i].priority <= 1 && queue[i].at < cutoff) queue.splice(i, 1);
  if (!queue.length) return null;
  const top = queue[0];
  let batch = [top];
  // regalos y saludos se agrupan; peticiones y preguntas van de una en una
  if (['follow', 'share'].includes(top.kind)) batch = queue.filter((q) => q.kind === top.kind).slice(0, 3);
  else if (['saludo', 'alabanza', 'comentario', 'dinamica'].includes(top.cat)) batch = queue.filter((q) => q.cat === top.cat).slice(0, top.cat === 'dinamica' ? 4 : 3);
  for (const b of batch) queue.splice(queue.indexOf(b), 1);
  return batch;
}

function tick() {
  if (speaking || state.paused || (!state.live && !demoTimer)) return;
  const wait = config.brain.gap * 1000 - (Date.now() - lastReplyAt);
  if (wait > 0) { clearTimeout(tickTimer); tickTimer = setTimeout(tick, wait + 50); return; }
  const mode = config.brain.mode; // 'responder' | 'ambos' | 'predicar'

  // cada pocas respuestas, una invitación a participar
  const expired = brain.triviaExpired();
  if (expired) return speakNow(expired, [], 'interaccion');
  if (!queue.some((q) => q.priority >= 3) && !brain.triviaActive() && !brain.dynamicActive()) {
    const op = openingStep();
    if (op) return speakNow(op, [], 'interaccion');
  }
  const dClose = brain.dynamicExpired();
  if (dClose) return speakNow(dClose, [], 'interaccion');
  // invitación voluntaria a apoyar con regalos, cada cierto número de minutos
  if (config.brain.donate && Date.now() - lastDonateAt > config.brain.donateEvery * 60000 && !queue.some((q) => q.priority >= 2)) {
    lastDonateAt = Date.now();
    return speakNow(brain.reply([{ kind: 'donate' }], brainCfg()), [], 'interaccion');
  }
  // como un streamer: resumen para los que llegan cada 4 minutos
  if (Date.now() - lastRecapAt > 240000 && !queue.some((q) => q.priority >= 2)) { lastRecapAt = Date.now(); return speakNow(brain.reply([{ kind: 'recap' }], brainCfg()), [], 'interaccion'); }
  if (repliesSinceEngage >= config.brain.engageEvery && !queue.some((q) => q.priority >= 3)) {
    repliesSinceEngage = 0;
    // la mitad de las veces, una trivia bíblica; la otra, una invitación a participar
    const r = Math.random();
    const q = config.brain.trivia !== false && !brain.triviaActive() && r < 0.35 ? brain.startTrivia() : null;
    const dq = !q && !brain.triviaActive() && !brain.dynamicActive() && r < 0.75 ? brain.startDynamic() : null;
    if (dq) return speakNow(dq, [], 'interaccion');
    return q ? speakNow(q, [], 'trivia') : speakNow(brain.reply([{ kind: 'engage' }], brainCfg()), [], 'interaccion');
  }
  if (mode === 'predicar') {
    // en prédica solo interrumpe por regalos, seguidores, peticiones y crisis
    if (queue.some((q) => q.priority >= 2)) { const b = takeBatch(); if (b) return respond(b); }
    return preachNow();
  }
  const batch = takeBatch();
  if (batch) return respond(batch);
  if (recentJoins.length >= 3 || (recentJoins.length && Date.now() - lastActivityAt > 12000)) return respond([{ kind: 'joins', names: recentJoins.splice(0) }]);
  if (Date.now() - lastActivityAt > config.brain.idle * 1000) {
    if (mode === 'ambos') return preachNow();
    return speakNow(brain.reply([{ kind: 'idle' }], brainCfg()), [], 'reflexion');
  }
  clearTimeout(tickTimer);
  tickTimer = setTimeout(tick, 1000);
}

// ---------- Puente con TikTok (Tik.Tools con key, o tiktok-live-connector) ----------
function who(d = {}) {
  const u = d.user || d;
  const pic = u.profilePictureUrl || u.avatarThumb?.urlList?.[0] || u.profilePicture?.url?.[0] || u.profilePicture?.urls?.[0] || u.avatarLarger || '';
  return { user: u.uniqueId || u.displayId || '', nickname: u.nickname || u.uniqueId || 'Alguien', avatar: typeof pic === 'string' ? pic : '' };
}

// Tik.Tools a veces marca la sala como alive:false (live pausado) y la librería se rinde; pedimos la sala nosotros y se la fijamos
async function resolveRoomId(user, key) {
  const k = String(key || '').trim();
  const tries = [
    ['x-api-key', 'https://api.tik.tools/webcast/room_id', { 'Content-Type': 'application/json', 'x-api-key': k }],
    ['?apiKey=', 'https://api.tik.tools/webcast/room_id?apiKey=' + encodeURIComponent(k), { 'Content-Type': 'application/json' }],
    ['Bearer', 'https://api.tik.tools/webcast/room_id', { 'Content-Type': 'application/json', Authorization: 'Bearer ' + k }],
  ];
  for (const [name, url, headers] of tries) {
    try {
      const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify({ unique_id: user }) });
      const txt = await r.text();
      let j = {}; try { j = JSON.parse(txt); } catch { /* */ }
      if (j?.status_code === 0 && j.data?.room_id) { diag(`ℹ Sala de @${user}: ${j.data.room_id} (alive=${j.data.alive}${j.data.alive === false ? ' → pausado/terminado; se intenta conectar igual' : ''}) [${name}]`); return String(j.data.room_id); }
      diag(`ℹ room_id [${name}] HTTP ${r.status}: ${txt.replace(/tk_\w+/g, 'KEY').slice(0, 160) || '(vacío)'}`);
    } catch (e) { diag(`ℹ room_id [${name}] error de red: ${e.message}`); }
  }
  return '';
}

// Eventos del live (vienen de la librería del servidor o del navegador del panel). Se evitan duplicados por msgId.
const seenMsgs = new Set();
function bridgeEvent(ev, d) {
  d = d || {};
  if (d.msgId) { if (seenMsgs.has(d.msgId)) return; seenMsgs.add(d.msgId); if (seenMsgs.size > 600) seenMsgs.delete(seenMsgs.values().next().value); }
  switch (ev) {
    case 'chat': onChat({ ...who(d), text: String(d.comment || d.content || '').slice(0, 300) }); break;
    case 'gift': {
      const type = d.giftType ?? d.giftDetails?.giftType;
      if (d.repeatEnd === false || (type === 1 && d.repeatEnd === undefined && d.combo)) return; // en racha: se agradece al terminar
      { const gd = (d.gift && typeof d.gift === 'object' ? d.gift : null) || d.giftDetails || {}; const n = d.repeatCount || 1; const dm = Number(d.diamondCount ?? gd.diamondCount ?? gd.diamond_count ?? d.giftDiamondCount ?? 0) || 0;
      onGift({ ...who(d), gift: d.giftName || gd.giftName || gd.name || (typeof d.gift === 'string' ? d.gift : '') || 'un regalo', count: n, coins: dm * n }); } break;
    }
    case 'like': { const t = d.totalLikes ?? d.totalLikeCount; if (t) onLikes(t); break; }
    case 'member': onJoin(who(d)); break;
    case 'follow': onFollow(who(d)); break;
    case 'share': onShare(who(d)); break;
    case 'social': { const a = `${d.action ?? ''} ${d.displayType ?? d.label ?? ''}`; if (/share/i.test(a)) onShare(who(d)); else if (/follow/i.test(a) || Number(d.action) === 1) onFollow(who(d)); break; }
    case 'roomUser': case 'roomUserSeq': if (d.viewerCount) onViewers(d.viewerCount); break;
  }
}

let bridge = null, reconnectTimer = null;
function stopBridge() {
  clearTimeout(reconnectTimer);
  const b = bridge; bridge = null;
  if (b) { try { b.removeAllListeners?.(); b.disconnect?.(); } catch { /* */ } }
  if (!demoTimer) setStatus(false, 'Desconectado');
}
function retry(fn, ms, why) { clearTimeout(reconnectTimer); console.log(why); reconnectTimer = setTimeout(fn, ms); }

function startBridge() {
  stopBridge();
  const { username, tiktoolKey, eulerKey } = config.tiktok;
  if (!username) return setStatus(false, 'Falta el usuario de TikTok (panel → Puente)');
  const user = username.replace(/^@/, '').trim();
  const ruta = config.tiktok.ruta === 'euler';
  if (tiktoolKey && !ruta) { // Tik.Tools bloquea la IP de Render (Cloudflare 403): la conexión se hace desde el navegador del panel
    setStatus(false, `Esperando al panel para conectar a @${user}…`);
    diag('▶ Tik.Tools se conecta desde el navegador del panel (el servidor de Render recibe 403 de Cloudflare). Mantén el panel abierto.');
    const msg = JSON.stringify({ type: 'bridgeGo', user, key: tiktoolKey });
    for (const c of wss.clients) if (c.readyState === 1 && c.role === 'panel') c.send(msg);
    return;
  }
  let conn, kind, alt = false, intentos = 0;
  const make = (useAlt) => {
    if (tiktoolKey && !useAlt && !ruta) {
      const { TikTokLive } = require('@tiktool/live');
      return [new TikTokLive({ uniqueId: user, apiKey: tiktoolKey, autoReconnect: true }), 'Tik.Tools'];
    }
    const lib = require('tiktok-live-connector');
    const Conn = lib.TikTokLiveConnection || lib.WebcastPushConnection;
    return [new Conn(user, { processInitialData: false, signApiKey: eulerKey || process.env.EULER_API_KEY || undefined }), 'tiktok-live-connector'];
  };
  try { [conn, kind] = make(false); }
  catch { return setStatus(false, 'Falta instalar el puente: ejecuta npm install'); }
  bridge = conn;
  diag(`▶ Puente: usuario=@${user} · ruta=${kind} · key Tik.Tools=${tiktoolKey ? 'sí (…' + tiktoolKey.slice(-4) + ')' : 'NO'} · key Euler=${eulerKey ? 'sí' : 'no'}`);
  const ok = () => { if (bridge !== conn) return; intentos = 0; if (!state.live && Date.now() - liveStartAt > 600000) startOpening(); setStatus(true, `Conectado a @${user} (${kind})`); console.log(`✅ Conectado al live de @${user} por ${kind}`); tick(); };
  const tryConnect = () => {
    if (bridge !== conn) return;
    setStatus(false, `Conectando a @${user}…`); diag(`… Intentando conectar a @${user} por ${kind}`);
    (kind === 'Tik.Tools' ? resolveRoomId(user, tiktoolKey).then((id) => { if (id) conn._presetRoomId = id; }) : Promise.resolve())
      .then(() => conn.connect()).then(() => ok())
      .catch((err) => {
        if (bridge !== conn) return;
        const msg = String(err?.message || err || ''); diag(`✖ Error [${kind}]: ${msg} ${err?.code ? '(código ' + err.code + ')' : ''} ${err?.status ? '(HTTP ' + err.status + ')' : ''}`);
        const bad = /401|403|api.?key|unauthori|forbidden|invalid.*key|expired/i.test(msg);
        setStatus(false, bad ? '❌ La key de Tik.Tools no la acepta (revisa que esté completa o vencida)' : `Esperando que @${user} inicie el live… (${msg.slice(0, 80) || 'sin detalle'})`);
        if (tiktoolKey && eulerKey && !bad) { // si una ruta dice "no está en vivo", prueba la otra (directa) en el siguiente intento
          try { const [c2, k2] = make(!alt); const old = conn; try { old.removeAllListeners?.(); old.disconnect?.(); } catch { /* */ } alt = !alt; conn = c2; kind = k2; bridge = conn; attach(conn); console.log('Probando ruta alterna:', kind); } catch (e2) { console.log('Ruta alterna no disponible:', e2.message); }
        }
        if (kind === 'tiktok-live-connector') {
          if (++intentos >= 5) { setStatus(false, `❌ @${user} no está en vivo o no se pudo conectar (5 intentos). Inicia el live y pulsa Conectar.`); diag('⛔ 5 intentos fallidos. Se detiene.'); return; }
          return retry(tryConnect, 10000, `⏳ Intento ${intentos}/5 falló (${err?.message || err}). Reintento en 10 s.`);
        }
        retry(tryConnect, 12000, `⏳ No se pudo conectar (${err?.message || err}). Reintento en 12 s.`); });
  };

  const attach = (c) => {
  c.on('connected', ok);
  for (const n of ['chat', 'gift', 'like', 'member', 'follow', 'share', 'social', 'roomUser', 'roomUserSeq']) c.on(n, (d) => bridgeEvent(n, d));
  const ended = () => { if (bridge !== c) return; setStatus(false, 'El live terminó'); retry(tryConnect, 20000, '🔴 El live terminó. Esperando el próximo…'); };
  c.on('streamEnd', ended);
  c.on('control', (d) => Number(d.action) === 3 && ended());
  c.on('disconnected', () => { if (bridge === c && state.live) { setStatus(false, 'Reconectando…'); intentos = 0; retry(tryConnect, kind === 'tiktok-live-connector' ? 10000 : 5000, 'Se perdió la conexión. Reintentando…'); } });
  c.on('error', (e) => console.log('Aviso del puente:', e?.message || e));
  };
  attach(conn);
  tryConnect();
}

// ---------- Modo demo ----------
let demoTimer = null, demoLikes = null;
function stopDemo() { clearInterval(demoTimer); clearInterval(demoLikes); demoTimer = demoLikes = null; }
function startDemo() {
  startOpening();
  stopDemo();
  const people = ['María José', 'Carlos_77', 'luz.divina', 'Pedro Antonio', 'Ana Gabriela', 'jose.r', 'Yelitza', 'Hermano Luis', 'Daniela 💕', 'Rafa'];
  const comments = ['Bendiciones pastor desde Caracas', 'Amén 🙏', 'Pastor ore por mi mamá que está enferma', 'Hola a todos!', '¿Cómo puedo acercarme más a Dios?', 'Gloria a Dios', 'Saludos desde Colombia', 'Oren por mi trabajo por favor', 'Qué hermoso mensaje', '¿Pastor usted es real?', 'Dios es fiel', 'Necesito paz en mi familia', 'Tengo mucha ansiedad', 'Gracias a Dios conseguí el trabajo'];
  const gifts = ['Rosa', 'Corazón', 'TikTok', 'Dona', 'León'];
  const r = (a) => a[Math.floor(Math.random() * a.length)];
  demoTimer = setInterval(() => {
    const p = r(people), x = Math.random();
    if (brain.triviaActive() && x < 0.3) onChat({ user: p, nickname: p, text: r(['¿Noé?', 'David', 'es Pedro', 'Moisés', 'Belén', 'Jonás', 'doce']) });
    else if (x < 0.6) onChat({ user: p, nickname: p, text: r(comments) });
    else if (x < 0.7) onGift({ user: p, nickname: p, gift: r(gifts), count: 1 + Math.floor(Math.random() * 5) });
    else if (x < 0.76) onFollow({ user: p, nickname: p });
    else if (x < 0.8) onShare({ user: p, nickname: p });
    else onJoin({ user: p, nickname: p });
  }, 3200);
  let likes = 0;
  demoLikes = setInterval(() => { likes += Math.floor(Math.random() * 40); onLikes(likes); onViewers(20 + Math.floor(Math.random() * 30)); }, 3000);
  setStatus(true, 'Modo demo (comentarios simulados)');
  tick();
}

// ---------- Arranque ----------
server.listen(PORT, '0.0.0.0', () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
  console.log('\n==============================================');
  console.log(`  ${config.pastor.name} · ${config.pastor.church}`);
  console.log('==============================================');
  console.log(`  Escenario:  http://localhost:${PORT}`);
  console.log(`  Panel:      http://localhost:${PORT}/panel`);
  for (const ip of ips) console.log(`  En el teléfono (mismo wifi):  http://${ip}:${PORT}   ·   panel: http://${ip}:${PORT}/panel`);
  console.log('==============================================\n');
  if (demo) startDemo();
  else if (config.tiktok.username) startBridge();
  else setStatus(false, 'Abre el panel para conectar tu live');
});
