// Generador de acertijos · chat con IA
// El navegador solo habla con /api/generador; la llave de Gemini vive en el servidor.

const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const S = {
  token: sessionStorage.getItem('gen-token'),
  msgs: load(),           // [{ role: 'user' | 'assistant', content, error? }]
  busy: false,
  abort: null,
  shown: new Set(),       // respuestas que ya se destaparon ("Ver respuesta")
};

function load() { try { return JSON.parse(sessionStorage.getItem('gen-chat')) || []; } catch { return []; } }
function save() { try { sessionStorage.setItem('gen-chat', JSON.stringify(S.msgs)); } catch { /* sin almacenamiento */ } }
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2400);
}

async function api(accion, data = {}) {
  const res = await fetch('/api/generador', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ accion, token: S.token, ...data }),
  });
  return res;
}

/* ---------- Contraseña ---------- */
async function init() {
  let estado = { configurado: false };
  try { estado = await (await api('estado')).json(); } catch { /* sin servidor */ }
  if (!estado.configurado) {
    showLogin();
    showErr('El generador todavía no está configurado: falta la contraseña (GENERADOR_PASSWORD) en Vercel.');
    $('#login-form button').disabled = true;
    return;
  }
  if (S.token) showChat(); else showLogin();
}
const showErr = (m) => { const e = $('#login-error'); e.textContent = m || ''; e.hidden = !m; };
function showLogin() {
  $('#chat').hidden = true; $('#bar-actions').hidden = true; $('#login').hidden = false;
  $('#pw').focus();
}
function showChat() {
  $('#login').hidden = true; $('#chat').hidden = false; $('#bar-actions').hidden = false;
  render(); scrollDown(true);
  if (matchMedia('(pointer: fine)').matches) $('#input').focus();
}
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('button', e.target); btn.disabled = true; showErr('');
  try {
    const out = await (await api('login', { password: $('#pw').value })).json();
    if (!out.ok) throw new Error(out.error);
    S.token = out.token; sessionStorage.setItem('gen-token', out.token);
    e.target.reset(); showChat();
  } catch (err) { showErr(err.message || 'No se pudo entrar.'); }
  btn.disabled = false;
});
function logout() {
  S.abort?.abort();
  S.token = null; sessionStorage.removeItem('gen-token');
  showLogin();
}
$('#logout').addEventListener('click', logout);

/* ---------- Leer la respuesta de la IA: texto + tarjetas ---------- */
const KEYS = { numero: 'numero', número: 'numero', obra: 'obra', lugar: 'obra', acertijo: 'acertijo', pista: 'pista', respuesta: 'respuesta' };

function parseBlock(body) {
  const f = {}; let last = null;
  for (const line of body.split('\n')) {
    const m = line.match(/^\s*([a-zA-ZáéíóúÁÉÍÓÚñ]+)\s*:\s*(.*)$/);
    const key = m && KEYS[m[1].toLowerCase()];
    if (key) { f[key] = m[2].trim(); last = key; }
    else if (last && line.trim()) f[last] += '\n' + line.trim();
  }
  return f;
}
// Parte el texto en pedazos: { text } o { card, kind, done }
function parse(content) {
  const parts = [];
  const re = /```(acertijo|secreto)[^\n]*\n([\s\S]*?)(```|$)/g;
  let i = 0, m;
  while ((m = re.exec(content))) {
    if (m.index > i) parts.push({ text: content.slice(i, m.index) });
    parts.push({ kind: m[1], card: parseBlock(m[2]), done: m[3] === '```' });
    i = re.lastIndex;
    if (!m[0]) break;
  }
  let rest = content.slice(i);
  rest = rest.replace(/```[a-z]*\s*$/, ''); // un bloque que apenas empieza a escribirse
  if (rest) parts.push({ text: rest });
  return parts;
}

// Markdown mínimo: títulos, listas, negritas, cursivas y el aviso "verificar con el museo"
function inline(s) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/\(?verificar con el museo\)?/gi, '<span class="verify">verificar con el museo</span>');
}
function markdown(text) {
  const out = []; let list = null;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    let m;
    if (!line.trim()) { close(); continue; }
    if ((m = line.match(/^#{1,4}\s+(.*)/))) { close(); out.push(`<h3>${inline(m[1])}</h3>`); continue; }
    if ((m = line.match(/^\s*[-*•]\s+(.*)/))) { if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(m[1])}</li>`); continue; }
    if ((m = line.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== 'ol') { close(); out.push('<ol>'); list = 'ol'; } out.push(`<li>${inline(m[1])}</li>`); continue; }
    close(); out.push(`<p>${inline(line)}</p>`);
  }
  close();
  return out.join('');
}

function cardHTML(p, key) {
  const c = p.card, secreto = p.kind === 'secreto';
  const open = S.shown.has(key);
  const label = secreto ? 'Secreto final' : `Acertijo ${esc(c.numero || '')}`;
  return `<article class="card-q ${secreto ? 'card-q--final' : ''} ${p.done ? '' : 'is-writing'}" data-key="${key}">
    <header class="card-q__head">
      <span class="card-q__n">${secreto ? '★' : esc(c.numero || '·')}</span>
      <div>
        <p class="card-q__label">${label}</p>
        ${c.obra ? `<p class="card-q__obra">${inline(c.obra)}</p>` : ''}
      </div>
    </header>
    ${c.acertijo ? `<p class="card-q__text">${inline(c.acertijo)}</p>` : '<p class="card-q__text muted">Escribiendo…</p>'}
    ${c.pista ? `<p class="card-q__hint"><span>Pista</span>${inline(c.pista)}</p>` : ''}
    ${p.done ? `
    <div class="card-q__answer" ${open ? '' : 'hidden'}><span>Respuesta</span>${inline(c.respuesta || '—')}</div>
    <div class="card-q__actions">
      <button type="button" class="btn btn--ghost btn--sm" data-reveal="${key}" aria-expanded="${open}">${open ? 'Ocultar respuesta' : 'Ver respuesta'}</button>
      <button type="button" class="link" data-copy-card="${key}">Copiar</button>
    </div>` : ''}
  </article>`;
}

function messageHTML(m, i) {
  if (m.role === 'user') return `<div class="msg msg--user"><div class="bubble">${esc(m.content).replace(/\n/g, '<br>')}</div></div>`;
  const parts = parse(m.content || '');
  let n = 0;
  const body = parts.map((p) => (p.text !== undefined ? markdown(p.text) : cardHTML(p, `${i}-${n++}`))).join('');
  const typing = m.streaming
    ? `<p class="typing${m.content ? ' typing--mini' : ''}" role="status"><span></span><span></span><span></span><em>${m.content ? 'Escribiendo…' : 'La IA está creando tus acertijos…'}</em></p>`
    : '';
  return `<div class="msg msg--ai">
    <div class="ai">${body}${typing}
      ${m.error ? `<p class="msg-error">${esc(m.error)}</p>` : ''}
      ${!m.streaming && m.content ? `<div class="ai__actions"><button type="button" class="link" data-copy-msg="${i}">Copiar todo</button></div>` : ''}
    </div>
  </div>`;
}

function render() {
  $('#welcome').hidden = S.msgs.length > 0;
  const box = $('#messages');
  box.querySelectorAll('.msg').forEach((el) => el.remove());
  box.insertAdjacentHTML('beforeend', S.msgs.map(messageHTML).join(''));
  $('#send').hidden = S.busy; $('#stop').hidden = !S.busy;
  document.querySelectorAll('[data-quick]').forEach((b) => { b.disabled = S.busy; });
}
function renderLast() {
  const box = $('#messages'), last = box.querySelector('.msg:last-child');
  const i = S.msgs.length - 1;
  if (last) last.outerHTML = messageHTML(S.msgs[i], i); else render();
}
const nearBottom = () => innerHeight + scrollY >= document.documentElement.scrollHeight - 160;
function scrollDown(force) { if (force || nearBottom()) scrollTo({ top: document.documentElement.scrollHeight }); }

/* ---------- Copiar ---------- */
const plain = (s) => String(s || '').replace(/\*\*/g, '');
function cardText(p) {
  const c = p.card;
  return [p.kind === 'secreto' ? 'SECRETO FINAL' : `ACERTIJO ${c.numero || ''}`.trim(),
    c.obra && `Obra o lugar: ${plain(c.obra)}`, c.acertijo && `Acertijo: ${plain(c.acertijo)}`,
    c.pista && `Pista: ${plain(c.pista)}`, c.respuesta && `Respuesta: ${plain(c.respuesta)}`].filter(Boolean).join('\n');
}
function msgText(content) {
  return parse(content).map((p) => (p.text !== undefined ? plain(p.text).trim() : cardText(p))).filter(Boolean).join('\n\n');
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.append(t); t.select(); document.execCommand('copy'); t.remove();
  }
  toast('Copiado');
}
function cardByKey(key) {
  const [i, n] = key.split('-').map(Number);
  return parse(S.msgs[i].content).filter((p) => p.text === undefined)[n];
}

$('#messages').addEventListener('click', (e) => {
  const rev = e.target.closest('[data-reveal]'), cc = e.target.closest('[data-copy-card]'), cm = e.target.closest('[data-copy-msg]');
  if (rev) {
    const key = rev.dataset.reveal, open = !S.shown.has(key);
    if (open) S.shown.add(key); else S.shown.delete(key);
    const card = rev.closest('.card-q');
    $('.card-q__answer', card).hidden = !open;
    rev.textContent = open ? 'Ocultar respuesta' : 'Ver respuesta';
    rev.setAttribute('aria-expanded', String(open));
  }
  if (cc) copy(cardText(cardByKey(cc.dataset.copyCard)));
  if (cm) copy(msgText(S.msgs[Number(cm.dataset.copyMsg)].content));
});

/* ---------- Enviar y recibir en vivo ---------- */
async function send(text) {
  text = text.trim();
  if (!text || S.busy) return;
  S.msgs.push({ role: 'user', content: text });
  const history = S.msgs.filter((m) => !(m.role === 'assistant' && (m.error && !m.content))).map(({ role, content }) => ({ role, content }));
  const ai = { role: 'assistant', content: '', streaming: true };
  S.msgs.push(ai);
  S.busy = true; S.abort = new AbortController();
  render(); scrollDown(true);

  let frame = 0;
  const paint = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; const b = nearBottom(); renderLast(); if (b) scrollDown(true); }); };

  try {
    const res = await fetch('/api/generador', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ accion: 'chat', token: S.token, messages: history }),
      signal: S.abort.signal,
    });
    if (!res.ok || !(res.headers.get('content-type') || '').includes('ndjson')) {
      const out = await res.json().catch(() => ({}));
      if (out.sesion === false) { S.msgs.splice(-2, 2); save(); S.busy = false; logout(); showErr(out.error); return; }
      throw new Error(out.error || 'No se pudo generar la respuesta.');
    }
    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl); buf = buf.slice(nl + 1);
        if (!line.trim()) continue;
        const ev = JSON.parse(line);
        if (ev.d) { ai.content += ev.d; paint(); }
        if (ev.error) ai.error = ev.error;
        if (ev.aviso) ai.error = ev.aviso;
      }
    }
  } catch (err) {
    if (err.name === 'AbortError') { if (!ai.content) ai.error = 'Detuviste la respuesta.'; }
    else ai.error = err.message || 'Se perdió la conexión. Intenta de nuevo.';
  }
  cancelAnimationFrame(frame);
  ai.streaming = false;
  S.busy = false; S.abort = null;
  save(); render(); scrollDown();
}

const input = $('#input');
const autosize = () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 180) + 'px'; };
input.addEventListener('input', autosize);
input.addEventListener('keydown', (e) => {
  // En computadora Enter envía (Shift+Enter = nueva línea); en celular Enter hace salto de línea
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) {
    e.preventDefault(); $('#composer').requestSubmit();
  }
});
$('#composer').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = input.value;
  if (!text.trim() || S.busy) return;
  input.value = ''; autosize();
  send(text);
});
$('#stop').addEventListener('click', () => S.abort?.abort());
document.querySelectorAll('[data-quick]').forEach((b) => b.addEventListener('click', () => send(b.dataset.quick)));

$('#new-chat').addEventListener('click', () => {
  if (S.msgs.length && !confirm('¿Empezar un chat nuevo? Se borrará esta conversación.')) return;
  S.abort?.abort();
  S.msgs = []; S.shown.clear(); S.busy = false; save();
  render(); scrollTo({ top: 0 }); input.focus();
});

init();
