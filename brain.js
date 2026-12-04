/**
 * CEREBRO DEL PASTOR (sin IA externa)
 * Lee data/conocimiento.json y data/sermones.json y arma las respuestas
 * con temas, versículos, oraciones, preguntas frecuentes y sermones por partes.
 */
const fs = require('fs');
const path = require('path');

const DATA = fs.existsSync(path.join(__dirname, 'data')) ? path.join(__dirname, 'data') : __dirname;
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ?¿ ]/g, ' ').replace(/\s+/g, ' ').trim();

let K = {};
let SERMONS = [];
const compiled = new Map();

function kwRegex(list) {
  const key = list.join('|');
  if (!compiled.has(key)) {
    const parts = list.map((w) => {
      const n = norm(w.replace(/\*$/, '')).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return w.endsWith('*') ? `\\b${n}` : `\\b${n}\\b`;
    });
    compiled.set(key, new RegExp(parts.join('|')));
  }
  return compiled.get(key);
}
const has = (text, list) => !!list && list.length > 0 && kwRegex(list).test(text);

function load() {
  K = JSON.parse(fs.readFileSync(path.join(DATA, 'conocimiento.json'), 'utf8'));
  SERMONS = JSON.parse(fs.readFileSync(path.join(DATA, 'sermones.json'), 'utf8'));
  compiled.clear();
}
load();

// Escoge al azar evitando repetir lo último usado
const recent = new Map();
function pick(arr) {
  if (!arr || !arr.length) return '';
  const used = recent.get(arr) || [];
  const free = arr.filter((_, i) => !used.includes(i));
  const pool = free.length ? free : arr;
  const item = pool[Math.floor(Math.random() * pool.length)];
  const idx = arr.indexOf(item);
  used.push(idx);
  if (used.length > Math.max(1, Math.floor(arr.length / 2))) used.shift();
  recent.set(arr, used);
  return item;
}

// "Juan 3:16" -> "Juan 3, versículo 16" para que la voz lo lea bien
const speakRef = (r) => String(r).replace(/(\d+):(\d+)-(\d+)/, '$1, versículos $2 al $3').replace(/(\d+):(\d+)/, '$1, versículo $2');
function fill(tpl, v) {
  return tpl.replace(/\{(\w+)\}/g, (_, k) => (v[k] === undefined ? '' : k === 'ref' ? speakRef(v[k]) : v[k]))
    .replace(/\ba el\b/g, 'al').replace(/\bde el\b/g, 'del')
    .replace(/\s+([.,!?])/g, '$1').replace(/\s{2,}/g, ' ').trim();
}

// Nombres de TikTok más fáciles de decir en voz alta
function cleanName(n) {
  let s = String(n || '').replace(/[@_.\-]+/g, ' ').replace(/[^\p{L}\p{N} ]/gu, '').replace(/\d+/g, ' ').replace(/\s+/g, ' ').trim();
  s = s.replace(/\s+/g, ' ').trim();
  if (!s) s = 'hermano';
  const words = s.split(' ').slice(0, 2);
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}
const joinNames = (names) => names.length <= 1 ? (names[0] || '') : names.slice(0, -1).join(', ') + ' y ' + names[names.length - 1];

const FAMILY = /\bmi (mama|mami|madre|papa|papi|padre|hijo|hija|hermano|hermana|esposo|esposa|abuelo|abuela|abuelita|abuelito|tio|tia|novio|novia|bebe|nieto|nieta|primo|prima|suegra|suegro|amigo|amiga)\b/;
const FAMILY_WORD = { mama: 'la mamá', mami: 'la mamá', madre: 'la mamá', papa: 'el papá', papi: 'el papá', padre: 'el papá', bebe: 'el bebé', tio: 'el tío', tia: 'la tía', abuelita: 'la abuelita', abuelito: 'el abuelito' };
function whoFor(text, name) {
  const m = text.match(FAMILY);
  if (!m) return name;
  const w = m[1];
  const art = FAMILY_WORD[w] || ((/a$/.test(w) ? 'la ' : 'el ') + w);
  return `${art} de ${name}`;
}

function findTopic(text) {
  let best = null, score = 0;
  for (const t of K.temas || []) {
    const re = kwRegex(t.palabras);
    const m = text.match(new RegExp(re.source, 'g'));
    const sc = m ? m.reduce((n, w) => n + w.length, 0) : 0; // las frases largas pesan más
    if (sc > score) { best = t; score = sc; }
  }
  return best;
}
function anyVerse() {
  const t = pick(K.temas || []);
  return pick(t.versiculos) || { ref: 'Juan 3:16', texto: 'Dios amó tanto al mundo que dio a su Hijo' };
}

/** Clasifica un comentario: crisis, insulto, peticion, pregunta, alabanza, saludo, comentario */
function classify(raw) {
  const text = norm(raw);
  if (!text) return { cat: 'vacio', priority: -1 };
  if (has(text, K.crisis?.palabras)) return { cat: 'crisis', priority: 5 };
  if (has(text, K.insultos) || /https?|www|\.com/.test(String(raw).toLowerCase())) return { cat: 'insulto', priority: -1 };
  const faq = (K.preguntas || []).find((q) => has(text, q.palabras));
  if (faq) return { cat: 'pregunta', priority: 2, faq: (K.preguntas || []).indexOf(faq) };
  const topic = findTopic(text);
  const asksPrayer = /\b(ora|ore|oren|orar|oracion|oraciones|interced\w*|pido|pidan|peticion|peticiones|clamo|clamen|necesito|ayuda|ayudame)\b/.test(text);
  if (asksPrayer || (topic && topic.id !== 'gratitud')) return { cat: 'peticion', priority: 2, topic: topic?.id };
  if (text.includes('?') || /^(por que|como|cuando|donde|quien|cual|puedo|es verdad|sera que)\b/.test(text)) return { cat: 'pregunta', priority: 2, topic: topic?.id };
  if (topic && topic.id === 'gratitud') return { cat: 'testimonio', priority: 2, topic: 'gratitud' };
  if (/\b(amen|gloria|aleluya|dios es|cristo vive|bendito|bendecido|bendecida|alabado|hermoso|precioso|gracias senor)\b/.test(text)) return { cat: 'alabanza', priority: 1 };
  if (/\b(hola|saludos|buenas|buenos dias|buenas noches|bendiciones|desde|presente|llegue)\b/.test(text)) return { cat: 'saludo', priority: 1 };
  return { cat: 'comentario', priority: 1 };
}

function placeFrom(raw) {
  const m = String(raw).match(/desde\s+([A-Za-zÁÉÍÓÚÑáéíóúñ ]{3,28})/i);
  if (!m) return '';
  return m[1].trim().split(/\s+/).slice(0, 3).join(' ').replace(/\b(pastor|hermano|hermana|amen)\b.*$/i, '').trim();
}

/**
 * Arma la respuesta para un grupo de eventos.
 * items: [{kind:'chat'|'gift'|'follow'|'share'|'joins', nickname, text, cat, topic, faq, gift, count, names}]
 * cfg:   {pastor, church, info, helpline}
 */
function reply(items, cfg = {}) {
  const base = { pastor: cfg.pastor || 'el pastor', iglesia: cfg.church || 'nuestra iglesia', info: cfg.info || 'escríbenos en privado y con gusto te damos toda la información.', ayuda: cfg.helpline || '' };
  const first = items[0];
  const names = items.map((i) => cleanName(i.nickname)).filter(Boolean);
  const nombre = joinNames([...new Set(names)]);

  switch (first.kind) {
    case 'dinamica': {
      const d = (K.dinamicas || []).find((x) => x.id === first.dyn) || (K.dinamicas || [])[0];
      return fill(pick(d.gracias), { ...base, nombre });
    }
    case 'gift': {
      const regalo = first.count > 1 ? `esos ${first.count} regalos` : 'ese regalo';
      // agradece, comparte palabras de Jesús, ora por la persona y a veces reza el Padre Nuestro
      const j = pick(K.palabrasJesus || [{ ref: 'Hechos 20:35', texto: 'más bienaventurado es dar que recibir' }]);
      const v2 = { ...base, nombre, regalo };
      const partes = [fill(pick(K.regalosGracias), v2), `Jesús dijo en ${speakRef(j.ref)}: ${j.texto}.`, fill(pick(K.regalosOracion), v2)];
      if (first.count >= 3 || Math.random() < 0.4) partes.push(fill(pick(K.padreNuestro), v2));
      partes.push(fill(pick(K.regalosCierre), v2));
      return partes.join(' ');
    }
    case 'follow': return fill(pick(K.seguidores), { ...base, nombre });
    case 'share': return fill(pick(K.compartir), { ...base, nombre });
    case 'joins': return fill(pick(K.entradas), { ...base, nombre: joinNames(first.names.map(cleanName).slice(0, 4)) });
    case 'idle': {
      if (K.valores && Math.random() < 0.5) return fill(pick(K.reflexionValor), { ...base, ...pick(K.valores) });
      return fill(pick(K.reflexiones), { ...base, ...anyVerse() });
    }
    case 'engage': return fill(pick(K.interaccion), base);
    case 'apertura': return fill(pick(K.apertura), base);
    case 'gancho': return fill(pick(K.gancho), base);
    case 'ruegoCompartir': return fill(pick(K.compartir), base);
    case 'oracionTodos': return fill(pick(K.oracionTodos), base);
    case 'donate': return fill(pick(K.donacion), base);
    case 'recap': return fill(pick(K.recap), { ...base, sermon: (sermonState() || {}).titulo || 'el amor de Dios' });
    case 'puente': return fill(pick(K.puente), base);
    case 'milestone': return fill(pick(first.what === 'likes' ? K.metaLikes : K.metaVistas), { ...base, n: first.n });
  }

  const text = norm(first.text);
  const name = cleanName(first.nickname);
  const v = { ...base, nombre: name };
  // como un streamer: a veces lee el comentario en voz alta antes de responder
  const raw = String(first.text || '').replace(/[^\p{L}\p{N}\s¿?¡!.,]/gu, '').trim();
  const read = ['peticion', 'pregunta', 'testimonio'].includes(first.cat) && raw.length > 8 && raw.length < 140 && Math.random() < 0.55
    ? fill(pick(K.leerComentario), { nombre: name, texto: raw.replace(/[.!]+$/, '') }) + ' ' : '';
  const out = (s) => read + s;

  switch (first.cat) {
    case 'crisis':
      return fill(pick(K.crisis.respuestas), v);
    case 'peticion': {
      const t = (K.temas || []).find((x) => x.id === first.topic);
      const quien = t && t.orarPorUsuario ? name : whoFor(text, name);
      const intro = fill(pick(K.introPeticion), v);
      if (!t) return out(`${intro} ${fill(pick(K.oracionGeneral), { ...v, quien })}`);
      if (t.sinIntro) return read + [fill(pick(t.oraciones), { ...v, quien }), fill(pick(K.introVersiculo), { ...v, ...pick(t.versiculos) })].join(' ');
      const verse = pick(t.versiculos);
      // a veces con versículo + oración, a veces solo oración, para no sonar repetitivo
      const withVerse = verse && Math.random() < 0.6;
      return read + [intro, withVerse ? fill(pick(K.introVersiculo), { ...v, ...verse }) : '', fill(pick(t.oraciones), { ...v, quien })].filter(Boolean).join(' ');
    }
    case 'testimonio': {
      const t = (K.temas || []).find((x) => x.id === 'gratitud');
      return read + `¡Gloria a Dios, ${name}! ${fill(pick(t.oraciones), { ...v, quien: name })}`;
    }
    case 'pregunta': {
      if (first.faq !== undefined && K.preguntas[first.faq]) {
        const verse = anyVerse();
        return out(fill(pick(K.preguntas[first.faq].respuestas), { ...v, ...verse }));
      }
      const t = (K.temas || []).find((x) => x.id === first.topic);
      if (t) return read + `${name}, ${fill(pick(K.introVersiculo), { ...v, ...pick(t.versiculos) })} Si quieres, escríbeme tu petición y oramos por eso.`;
      return out(fill(pick(K.preguntaGeneral), v));
    }
    case 'alabanza': return fill(pick(K.alabanza), { ...base, nombre });
    case 'saludo': {
      const lugar = items.length === 1 ? placeFrom(first.text) : '';
      return lugar ? fill(pick(K.saludosLugar), { ...v, lugar }) : fill(pick(K.saludos), { ...base, nombre });
    }
    default: return fill(pick(K.comentario), { ...base, nombre });
  }
}

// ---------- Dinámicas: el pastor pide algo (amén, gloria, 1...) y agradece a cada uno ----------
let dyn = null; // { d, until, count }
function startDynamic() {
  const d = pick(K.dinamicas || []);
  if (!d) return null;
  dyn = { d, until: Date.now() + 50000, count: 0 };
  return pick(d.pide);
}
function dynamicId() { return dyn ? dyn.d.id : ''; }
function dynamicMatch(raw) {
  if (!dyn || Date.now() > dyn.until) return false;
  if (new RegExp(dyn.d.re).test(norm(raw))) { dyn.count++; return true; }
  return false;
}
function dynamicExpired() {
  if (!dyn || Date.now() <= dyn.until) return null;
  const { d, count } = dyn; dyn = null;
  return count > 0 ? fill(pick(d.cierre), { n: count }) : pick(K.dinamicaNadie || ['Seguimos con la palabra.']);
}
const dynamicActive = () => !!(dyn && Date.now() <= dyn.until);

// ---------- Trivia bíblica ----------
let trivia = null; // { item, until, solved }
function startTrivia(cfg = {}) {
  const item = pick(K.trivia || []);
  if (!item) return null;
  trivia = { item, until: Date.now() + 40000, solved: false };
  return fill(pick(K.triviaIntro), { pregunta: item.pregunta });
}
/** Revisa si un comentario acierta la trivia activa */
function checkTrivia(raw) {
  if (!trivia || trivia.solved || Date.now() > trivia.until) return false;
  const t = norm(raw);
  if (trivia.item.acepta.some((a) => new RegExp(`\\b${norm(a)}\\b`).test(t))) { trivia.solved = true; return true; }
  return false;
}
function triviaWinner(nickname) { return fill(pick(K.triviaGanador), { nombre: cleanName(nickname), respuesta: trivia.item.respuesta }); }
/** Si pasó el tiempo y nadie acertó, devuelve el texto con la respuesta (una sola vez) */
function triviaExpired() {
  if (!trivia || trivia.solved || Date.now() <= trivia.until) return null;
  const text = fill(pick(K.triviaNadie), { respuesta: trivia.item.respuesta });
  trivia = null;
  return text;
}
const triviaActive = () => !!(trivia && !trivia.solved && Date.now() <= trivia.until);

// ---------- Sermones ----------
let current = { id: null, part: 0 };
function listSermons() { return SERMONS.map((s) => ({ id: s.id, titulo: s.titulo, partes: s.partes.length })); }
function getSermons() { return SERMONS; }
function saveSermons(list) {
  SERMONS = list.filter((s) => s && s.titulo && Array.isArray(s.partes) && s.partes.length)
    .map((s, i) => ({ id: s.id || norm(s.titulo).replace(/\s+/g, '-').slice(0, 40) || 'sermon-' + i, titulo: s.titulo, partes: s.partes.map(String).filter((p) => p.trim()) }));
  fs.writeFileSync(path.join(DATA, 'sermones.json'), JSON.stringify(SERMONS, null, 2));
}
function startSermon(id) {
  const s = SERMONS.find((x) => x.id === id) || pick(SERMONS);
  current = { id: s ? s.id : null, part: 0 };
  return s;
}
/** Devuelve la siguiente parte del sermón actual (o empieza uno nuevo) */
function preachNext() {
  let s = SERMONS.find((x) => x.id === current.id);
  if (!s || current.part >= s.partes.length) {
    const others = SERMONS.filter((x) => x.id !== current.id);
    s = startSermon((pick(others.length ? others : SERMONS) || {}).id);
  }
  if (!s) return null;
  const text = s.partes[current.part];
  const info = { text, sermon: s.titulo, part: current.part + 1, total: s.partes.length };
  current.part++;
  return info;
}
function sermonState() {
  const s = SERMONS.find((x) => x.id === current.id);
  return s ? { id: s.id, titulo: s.titulo, part: current.part, total: s.partes.length } : null;
}

module.exports = { startDynamic, dynamicId, dynamicMatch, dynamicExpired, dynamicActive, load, classify, reply, startTrivia, checkTrivia, triviaWinner, triviaExpired, triviaActive, cleanName, listSermons, getSermons, saveSermons, startSermon, preachNext, sermonState, norm };
