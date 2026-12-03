// Generador de acertijos · página privada /generador
// Habla solo con /api/generador (el servidor guarda la llave de Claude y la de Supabase).
// Sin contraseña o sin llave de Claude, funciona en MODO DEMO.
import { FICHAS_DEMO, rutaDemo, sueltoDemo } from './generador-demo.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TIPO = { acertijo: 'Acertijo', codigo: 'Código', observacion: 'Observación de detalles', misterio: 'Misterio' };
const MODALIDAD = { dia: 'Día · todas las edades', noche: 'Noche · jóvenes y adultos' };
const DIFICULTAD = { facil: 'Fácil', media: 'Media', dificil: 'Difícil' };
const EQUIPOS = 5;
const LIMITE = 60;

const S = {
  estado: { protegido: false, ia: false, bd: false },
  token: null,
  fichas: [],
  pick: [],        // ids elegidos para la ruta, en orden
  ruta: null,      // ruta abierta en el editor
  alternativas: {}, // índice de acertijo -> propuestas
};

/* ---------- Utilidades ---------- */
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3200);
}
function showError(el, msg) { el.textContent = msg || ''; el.hidden = !msg; }
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } };
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + Math.random().toString(16).slice(2));

async function api(accion, data = {}) {
  let res;
  try {
    res = await fetch('/api/generador', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ accion, token: S.token, ...data }),
    });
  } catch { throw new Error('Sin conexión con el servidor.'); }
  const out = await res.json().catch(() => ({ ok: false, error: 'Respuesta inválida del servidor.' }));
  if (out.sesion === false) { logout(); throw new Error(out.error); }
  if (!out.ok) throw Object.assign(new Error(out.error || 'Error'), { demo: out.demo });
  return out;
}

/* ---------- Almacenamiento: Supabase (por el servidor) o este navegador ---------- */
const local = {
  async fichas() {
    let f = lsGet('gen-fichas', null);
    if (!f) { f = FICHAS_DEMO.map((x) => ({ ...x })); lsSet('gen-fichas', f); } // arranca con las fichas de ejemplo
    return f;
  },
  async guardarFicha(ficha) {
    const list = await this.fichas();
    if (ficha.id) { const i = list.findIndex((x) => x.id === ficha.id); if (i >= 0) list[i] = { ...list[i], ...ficha }; }
    else list.push({ ...ficha, id: newId() });
    lsSet('gen-fichas', list);
  },
  async borrarFicha(id) { lsSet('gen-fichas', (await this.fichas()).filter((x) => x.id !== id)); },
  async rutas() { return lsGet('gen-rutas', []); },
  async guardarRuta(ruta) {
    const list = lsGet('gen-rutas', []);
    const now = new Date().toISOString();
    const r = { ...ruta, id: ruta.id || newId(), updated_at: now, created_at: ruta.created_at || now };
    const i = list.findIndex((x) => x.id === r.id);
    if (i >= 0) list[i] = r; else list.unshift(r);
    lsSet('gen-rutas', list);
    return r;
  },
};
const remote = {
  async fichas() { return (await api('fichas_listar')).fichas; },
  async guardarFicha(ficha) { await api('ficha_guardar', { ficha }); },
  async borrarFicha(id) { await api('ficha_borrar', { id }); },
  async rutas(f) { return (await api('rutas_listar', f)).rutas; },
  async guardarRuta(ruta) { return (await api('ruta_guardar', { ruta })).ruta; },
};
const store = () => (S.estado.bd ? remote : local);

/* ---------- Arranque, contraseña y modo ---------- */
async function init() {
  try { S.estado = await api('estado'); } catch { S.estado = { protegido: false, ia: false, bd: false }; }
  S.token = sessionStorage.getItem('gen-token');
  if (S.estado.protegido && !S.token) return showLogin();
  startApp();
}

function showLogin() {
  $('#app').hidden = true; $('#login').hidden = false; $('#logout').hidden = true;
  $('#login-form [name=password]').focus();
}
function logout() {
  sessionStorage.removeItem('gen-token'); S.token = null;
  if (S.estado.protegido) showLogin();
}
$('#logout').addEventListener('click', logout);

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('button', e.target); btn.disabled = true;
  showError($('#login-error'), '');
  try {
    const { token } = await api('login', { password: e.target.password.value });
    S.token = token; sessionStorage.setItem('gen-token', token);
    e.target.reset(); startApp();
  } catch (err) { showError($('#login-error'), err.message); }
  btn.disabled = false;
});

function startApp() {
  $('#login').hidden = true; $('#app').hidden = false;
  $('#logout').hidden = !S.estado.protegido;
  const badge = $('#mode-badge'), notice = $('#mode-notice');
  const msgs = [];
  if (!S.estado.protegido) msgs.push('<strong>Modo demo.</strong> El generador todavía no tiene contraseña: las fichas y rutas se guardan solo en este navegador y la ruta generada es un ejemplo.');
  else {
    if (!S.estado.ia) msgs.push('<strong>Modo demo de IA.</strong> Falta la llave de la API de Claude: al generar verás la ruta de ejemplo.');
    if (!S.estado.bd) msgs.push('<strong>Sin base de datos.</strong> Falta la llave secreta de Supabase: las fichas y rutas se guardan solo en este navegador.');
  }
  notice.innerHTML = msgs.map((m) => `<p>${m}</p>`).join('');
  notice.hidden = !msgs.length;
  badge.textContent = S.estado.ia ? 'IA activa' : 'Modo demo';
  badge.classList.toggle('badge--on', S.estado.ia);
  badge.hidden = false;
  loadFichas();
  openTab(location.hash.slice(1) || 'fichas');
}

/* ---------- Pestañas ---------- */
function openTab(id) {
  if (!$(`[data-gpanel="${id}"]`)) id = 'fichas';
  $$('[data-gtab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.gtab === id)));
  $$('[data-gpanel]').forEach((p) => { p.hidden = p.dataset.gpanel !== id; });
  history.replaceState(null, '', '#' + id);
  if (id === 'rutas') loadRutas();
}
$$('[data-gtab]').forEach((b) => b.addEventListener('click', () => openTab(b.dataset.gtab)));

/* ---------- 1. Fichas ---------- */
async function loadFichas() {
  try { S.fichas = await store().fichas(); }
  catch (err) { S.fichas = []; toast(err.message); }
  S.pick = S.pick.filter((id) => fichaById(id));
  renderFichas(); renderPick(); renderSueltoSelect();
}
const fichaById = (id) => S.fichas.find((f) => f.id === id) || FICHAS_DEMO.find((f) => f.id === id);

function renderFichas() {
  $('#fichas-count').textContent = S.fichas.length ? `(${S.fichas.length})` : '';
  $('#fichas-list').innerHTML = S.fichas.length ? S.fichas.map((f) => `
    <article class="item">
      <div class="item__main">
        <h3>${esc(f.nombre)} ${f.ejemplo ? '<span class="tag">Ejemplo</span>' : ''}</h3>
        <p class="meta">${esc([f.autor, f.anio, f.sala].filter(Boolean).join(' · ') || 'Sin autor, año ni sala')}</p>
        <p class="meta">${f.tipo === 'temporal' ? 'Exposición temporal' : 'Colección permanente'}${f.temporada ? ' · ' + esc(f.temporada) : ''}</p>
      </div>
      <div class="item__actions">
        <button type="button" class="link" data-edit="${esc(f.id)}">Editar</button>
        <button type="button" class="link link--danger" data-del="${esc(f.id)}">Borrar</button>
      </div>
    </article>`).join('') : '<p class="empty">Todavía no hay fichas. Llena la primera con el formulario.</p>';
}

const fichaForm = $('#ficha-form');
fichaForm.datos.addEventListener('input', () => { $('#datos-count').textContent = fichaForm.datos.value.length; });
function resetFichaForm() {
  fichaForm.reset(); fichaForm.id.value = '';
  $('#ficha-title').textContent = 'Ficha de la obra';
  $('#ficha-cancel').hidden = true; $('#datos-count').textContent = '0';
  showError($('#ficha-error'), '');
}
$('#ficha-cancel').addEventListener('click', resetFichaForm);

$('#fichas-list').addEventListener('click', async (e) => {
  const edit = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
  if (edit) {
    const f = fichaById(edit.dataset.edit);
    for (const k of ['id', 'nombre', 'autor', 'anio', 'sala', 'tipo', 'temporada', 'datos']) fichaForm[k].value = f[k] || '';
    $('#datos-count').textContent = fichaForm.datos.value.length;
    $('#ficha-title').textContent = 'Editar ficha'; $('#ficha-cancel').hidden = false;
    fichaForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
    fichaForm.nombre.focus({ preventScroll: true });
  }
  if (del) {
    const f = fichaById(del.dataset.del);
    if (!confirm(`¿Borrar la ficha "${f.nombre}"? Las rutas ya guardadas no cambian.`)) return;
    try { await store().borrarFicha(f.id); toast('Ficha borrada'); loadFichas(); } catch (err) { toast(err.message); }
  }
});

fichaForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(fichaForm));
  for (const k in data) data[k] = String(data[k]).trim();
  if (!data.nombre || !data.datos) return showError($('#ficha-error'), 'Escribe el nombre de la obra y sus datos históricos.');
  if (!data.id) delete data.id;
  const btn = $('[type=submit]', fichaForm); btn.disabled = true;
  try {
    const prev = data.id && fichaById(data.id);
    if (prev?.ejemplo) data.ejemplo = true;
    await store().guardarFicha(data);
    toast(data.id ? 'Ficha actualizada' : 'Ficha guardada');
    resetFichaForm(); loadFichas();
  } catch (err) { showError($('#ficha-error'), err.message); }
  btn.disabled = false;
});

/* ---------- 2. Elegir obras y generar ruta ---------- */
function renderPick() {
  const list = $('#pick-list');
  list.innerHTML = S.fichas.length ? S.fichas.map((f) => {
    const n = S.pick.indexOf(f.id);
    return `<label class="pick__item ${n >= 0 ? 'is-on' : ''}">
      <input type="checkbox" value="${esc(f.id)}" ${n >= 0 ? 'checked' : ''}>
      <span class="pick__n" aria-hidden="true">${n >= 0 ? n + 1 : ''}</span>
      <span class="pick__t">${esc(f.nombre)}<small>${esc(f.sala || 'Sala no indicada')}</small></span>
    </label>`;
  }).join('') : '<p class="empty">Primero guarda fichas en la pestaña “Fichas de obras”.</p>';
  const n = S.pick.length;
  $('#pick-status').textContent = n
    ? `Orden de la ruta: ${S.pick.map((id, i) => `${i + 1}. ${fichaById(id).nombre}`).join(' → ')} → 1.  (${n} de 5–6 obras)`
    : 'Toca las obras en el orden en que quieres la ruta.';
}
$('#pick-list').addEventListener('change', (e) => {
  const id = e.target.value;
  if (e.target.checked) {
    if (S.pick.length >= 6) { e.target.checked = false; return toast('Máximo 6 obras'); }
    S.pick.push(id);
  } else S.pick = S.pick.filter((x) => x !== id);
  renderPick();
});

function setBusy(btn, busy, text) {
  btn.disabled = busy;
  if (busy) { btn.dataset.label = btn.textContent; btn.innerHTML = `<span class="spin" aria-hidden="true"></span>${text}`; }
  else if (btn.dataset.label) btn.textContent = btn.dataset.label;
}

$('#ruta-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, err = $('#ruta-error');
  const opts = { modalidad: f.modalidad.value, dificultad: f.dificultad.value, temporada: f.temporada.value.trim() };
  showError(err, '');
  if (S.estado.ia && (S.pick.length < 5 || S.pick.length > 6)) return showError(err, 'Elige de 5 a 6 obras.');
  if (S.ruta && !confirm('Ya tienes una ruta abierta. Si generas otra, se reemplaza lo que no hayas guardado. ¿Continuar?')) return;
  const btn = $('#ruta-submit');
  setBusy(btn, true, S.estado.ia ? 'Generando… (puede tardar 1–2 min)' : 'Generando…');
  try {
    let ruta;
    if (S.estado.ia) {
      const fichas = S.pick.map(fichaById);
      ruta = (await api('generar_ruta', { fichas, ...opts })).ruta;
      ruta = { ...ruta, ...opts, obras: fichas.map((x) => ({ id: x.id, nombre: x.nombre })), es_demo: false };
    } else {
      ruta = rutaDemo(opts);
    }
    openRuta({ ...ruta, estado: 'borrador', id: null });
    toast(S.estado.ia ? 'Ruta generada. Revísala antes de aprobarla.' : 'Modo demo: ruta de ejemplo');
  } catch (ex) { showError(err, ex.message); }
  setBusy(btn, false);
});

/* ---------- Editor de la ruta ---------- */
const ordenEquipos = (n) => Array.from({ length: EQUIPOS }, (_, t) => ({
  equipo: t + 1,
  orden: Array.from({ length: n }, (_, j) => ((t + j) % n) + 1),
}));
const minutosTotales = (r) => r.acertijos.reduce((s, a) => s + (Number(a.minutos) || 0), 0) + (Number(r.secreto_final?.minutos) || 0);

function openRuta(ruta) {
  S.ruta = structuredClone(ruta);
  S.alternativas = {};
  renderEditor();
  openTab('ruta');
  $('#editor').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function fieldRow(label, path, value, { area = false, rows = 3 } = {}) {
  return `<label class="field"><span>${label}</span>${area
    ? `<textarea data-path="${path}" rows="${rows}">${esc(value)}</textarea>`
    : `<input data-path="${path}" value="${esc(value)}">`}</label>`;
}

function renderEditor() {
  const r = S.ruta, box = $('#editor');
  if (!r) { box.innerHTML = ''; return; }
  const n = r.acertijos.length;
  const total = minutosTotales(r);
  box.innerHTML = `
  <div class="gen-card editor">
    <div class="editor__head">
      <div>
        <p class="eyebrow">${r.estado === 'aprobada' ? 'Ruta aprobada' : 'Borrador'}${r.es_demo ? ' · ejemplo' : ''}</p>
        <input class="title-input" data-path="titulo" value="${esc(r.titulo)}" aria-label="Título de la ruta">
        <p class="meta">${MODALIDAD[r.modalidad]} · ${DIFICULTAD[r.dificultad]}${r.temporada ? ' · ' + esc(r.temporada) : ''} · ${n} acertijos</p>
      </div>
      <p class="time ${total > LIMITE ? 'time--over' : ''}" id="time-total"><strong>${total}</strong> / ${LIMITE} min</p>
    </div>
    ${r.advertencias?.length ? `<div class="notice notice--warn">${r.advertencias.map((w) => `<p>${esc(w)}</p>`).join('')}</div>` : ''}

    <h3 class="h-sub">Cadena de acertijos</h3>
    <ol class="chain">${r.acertijos.map((a, i) => `
      <li class="puzzle">
        <div class="puzzle__head">
          <span class="puzzle__n">${i + 1}</span>
          <div>
            <p class="puzzle__obra">En: <strong>${esc(a.obra)}</strong></p>
            <p class="puzzle__next">La respuesta lleva a → ${esc(a.lleva_a)} (acertijo ${((i + 1) % n) + 1})</p>
          </div>
        </div>
        ${a.falta_informacion ? `<p class="notice notice--warn small">Falta información: ${esc(a.falta_informacion)}</p>` : ''}
        <div class="row3">
          <label class="field"><span>Tipo de reto</span><select data-path="acertijos.${i}.tipo">${Object.entries(TIPO).map(([v, t]) => `<option value="${v}" ${a.tipo === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          <label class="field"><span>Minutos</span><input type="number" min="1" max="30" data-path="acertijos.${i}.minutos" value="${esc(a.minutos)}"></label>
          ${fieldRow('Pieza del secreto final', `acertijos.${i}.pieza`, a.pieza)}
        </div>
        ${fieldRow('Acertijo', `acertijos.${i}.texto`, a.texto, { area: true, rows: 4 })}
        ${fieldRow('Respuesta', `acertijos.${i}.respuesta`, a.respuesta)}
        <div class="row3">
          ${[0, 1, 2].map((j) => fieldRow(`Pista ${j + 1}${j === 0 ? ' (poca ayuda)' : j === 2 ? ' (mucha ayuda)' : ''}`, `acertijos.${i}.pistas.${j}`, a.pistas?.[j], { area: true, rows: 2 })).join('')}
        </div>
        ${fieldRow('Dato de la ficha que usa', `acertijos.${i}.dato_usado`, a.dato_usado, { area: true, rows: 2 })}
        <div class="actions">
          <button type="button" class="btn btn--ghost btn--sm" data-alt="${i}">Proponer 3 alternativas</button>
        </div>
        <div class="alts" id="alts-${i}">${renderAlts(i)}</div>
      </li>`).join('')}
    </ol>

    <h3 class="h-sub">Secreto final <span class="muted small">(igual para todos los equipos)</span></h3>
    <div class="puzzle puzzle--final">
      <p class="meta">Piezas: ${r.acertijos.map((a) => esc(a.pieza || '—')).join(' · ')}</p>
      ${fieldRow('Cómo se juntan las piezas', 'secreto_final.instrucciones', r.secreto_final.instrucciones, { area: true, rows: 2 })}
      ${fieldRow('Acertijo final', 'secreto_final.acertijo', r.secreto_final.acertijo, { area: true, rows: 3 })}
      <div class="row2">
        ${fieldRow('Respuesta final', 'secreto_final.respuesta', r.secreto_final.respuesta)}
        <label class="field"><span>Minutos</span><input type="number" min="1" max="30" data-path="secreto_final.minutos" value="${esc(r.secreto_final.minutos)}"></label>
      </div>
    </div>

    <h3 class="h-sub">Orden por equipo <span class="muted small">(circular, para que no coincidan en la misma obra)</span></h3>
    <div class="table-wrap">
      <table class="teams">
        <thead><tr><th>Equipo</th>${r.acertijos.map((_, j) => `<th>Parada ${j + 1}</th>`).join('')}<th>Final</th></tr></thead>
        <tbody>${ordenEquipos(n).map((t) => `<tr><th>Equipo ${t.equipo}</th>${t.orden.map((k) => `<td><strong>A${k}</strong><small>${esc(r.acertijos[k - 1].obra)}</small></td>`).join('')}<td><strong>Secreto</strong><small>Todas las piezas</small></td></tr>`).join('')}</tbody>
      </table>
    </div>

    <p class="form-error" id="save-error" role="alert" hidden></p>
    <div class="actions actions--end">
      <button type="button" class="btn btn--ghost" id="save-draft">Guardar borrador</button>
      <button type="button" class="btn btn--gold" id="approve">Aprobar ruta</button>
    </div>
  </div>`;
}

function renderAlts(i) {
  const alts = S.alternativas[i];
  if (!alts) return '';
  if (alts.loading) return '<p class="muted"><span class="spin" aria-hidden="true"></span>Generando 3 alternativas…</p>';
  if (alts.error) return `<p class="form-error">${esc(alts.error)}</p>`;
  return `${alts.advertencias?.length ? `<p class="muted small">${alts.advertencias.map(esc).join(' ')}</p>` : ''}
    <div class="props">${alts.propuestas.map((p, k) => propCard(p, `data-use="${i}:${k}"`, 'Usar esta')).join('')}</div>`;
}

function propCard(p, attr, label) {
  return `<article class="prop">
    <p class="tag">${TIPO[p.tipo] || esc(p.tipo)} · ${esc(p.minutos)} min</p>
    <p>${esc(p.texto)}</p>
    <p class="small"><strong>Respuesta:</strong> ${esc(p.respuesta)}</p>
    <ol class="small hints">${(p.pistas || []).map((h) => `<li>${esc(h)}</li>`).join('')}</ol>
    <p class="small muted"><strong>Dato usado:</strong> ${esc(p.dato_usado)}</p>
    ${p.falta_informacion ? `<p class="small warn">Falta información: ${esc(p.falta_informacion)}</p>` : ''}
    ${attr ? `<button type="button" class="btn btn--ghost btn--sm" ${attr}>${label}</button>` : ''}
  </article>`;
}

function setPath(obj, path, value) {
  const keys = path.split('.');
  let o = obj;
  for (let i = 0; i < keys.length - 1; i++) o = o[keys[i]];
  o[keys.at(-1)] = value;
}

const editor = $('#editor');
editor.addEventListener('input', (e) => {
  const path = e.target.dataset.path;
  if (!path || !S.ruta) return;
  const isNum = e.target.type === 'number';
  setPath(S.ruta, path, isNum ? Number(e.target.value) : e.target.value);
  if (isNum) {
    const total = minutosTotales(S.ruta), t = $('#time-total');
    t.innerHTML = `<strong>${total}</strong> / ${LIMITE} min`;
    t.classList.toggle('time--over', total > LIMITE);
  }
});
editor.addEventListener('change', (e) => {
  if (e.target.dataset.path?.endsWith('.pieza')) renderKeepScroll();
});
function renderKeepScroll() { const y = scrollY; renderEditor(); scrollTo(0, y); }

editor.addEventListener('click', async (e) => {
  const alt = e.target.closest('[data-alt]'), use = e.target.closest('[data-use]');
  if (alt) {
    const i = Number(alt.dataset.alt), r = S.ruta, a = r.acertijos[i];
    const ficha = fichaById(a.obra_id), siguiente = fichaById(a.lleva_a_id);
    if (!ficha) return toast('La ficha de esta obra ya no existe.');
    S.alternativas[i] = { loading: true }; $(`#alts-${i}`).innerHTML = renderAlts(i);
    try {
      S.alternativas[i] = await proponer(ficha, siguiente, r);
    } catch (ex) { S.alternativas[i] = { error: ex.message }; }
    $(`#alts-${i}`).innerHTML = renderAlts(i);
  }
  if (use) {
    const [i, k] = use.dataset.use.split(':').map(Number);
    reemplazar(i, S.alternativas[i].propuestas[k]);
    delete S.alternativas[i];
    renderKeepScroll(); toast(`Acertijo ${i + 1} reemplazado`);
  }
  if (e.target.id === 'save-draft') guardarRuta('borrador');
  if (e.target.id === 'approve') guardarRuta('aprobada');
});

async function proponer(ficha, siguiente, opts) {
  const data = { modalidad: opts.modalidad, dificultad: opts.dificultad, temporada: opts.temporada || '' };
  if (!S.estado.ia) return sueltoDemo(ficha, siguiente);
  return api('generar_suelto', { ficha, siguiente, ...data });
}
function reemplazar(i, p) {
  const a = S.ruta.acertijos[i];
  Object.assign(a, {
    tipo: p.tipo, texto: p.texto, respuesta: p.respuesta, pistas: [...p.pistas],
    dato_usado: p.dato_usado, minutos: p.minutos, falta_informacion: p.falta_informacion || '',
  });
}

async function guardarRuta(estado) {
  const r = S.ruta, err = $('#save-error');
  showError(err, '');
  if (estado === 'aprobada') {
    const vacios = [];
    r.acertijos.forEach((a, i) => {
      if (!a.texto?.trim() || !a.respuesta?.trim() || a.pistas.some((p) => !p?.trim()) || !a.pieza?.trim()) vacios.push(i + 1);
    });
    if (vacios.length) return showError(err, `Completa el acertijo, la respuesta, las 3 pistas y la pieza de: ${vacios.map((n) => 'acertijo ' + n).join(', ')}.`);
    if (!r.secreto_final.acertijo?.trim() || !r.secreto_final.respuesta?.trim()) return showError(err, 'Completa el acertijo y la respuesta del secreto final.');
    if (minutosTotales(r) > LIMITE) return showError(err, `La ruta suma ${minutosTotales(r)} minutos: ajusta los tiempos para que quepa en ${LIMITE}.`);
    if (r.acertijos.some((a) => a.falta_informacion) && !confirm('Hay acertijos marcados con "falta información". ¿Aprobar de todos modos?')) return;
  }
  const ruta = { ...r, estado, orden_equipos: ordenEquipos(r.acertijos.length), minutos_totales: minutosTotales(r) };
  const btns = $$('#save-draft, #approve'); btns.forEach((b) => { b.disabled = true; });
  try {
    const saved = await store().guardarRuta(ruta);
    S.ruta = { ...S.ruta, id: saved.id, estado, created_at: saved.created_at };
    renderKeepScroll();
    toast(estado === 'aprobada' ? 'Ruta aprobada y guardada' : 'Borrador guardado');
  } catch (ex) { showError(err, ex.message); }
  btns.forEach((b) => { b.disabled = false; });
}

/* ---------- 3. Acertijo suelto ---------- */
function renderSueltoSelect() {
  const sel = $('#suelto-ficha'), prev = sel.value;
  sel.innerHTML = S.fichas.map((f) => `<option value="${esc(f.id)}">${esc(f.nombre)}</option>`).join('') || '<option value="">No hay fichas</option>';
  if (prev && S.fichas.some((f) => f.id === prev)) sel.value = prev;
}
let sueltoOut = null;
$('#suelto-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, err = $('#suelto-error');
  const ficha = fichaById(f.ficha.value);
  showError(err, '');
  if (!ficha) return showError(err, 'Elige una obra.');
  const btn = $('[type=submit]', f); setBusy(btn, true, 'Generando…');
  try {
    sueltoOut = { ficha, ...(await proponer(ficha, null, { modalidad: f.modalidad.value, dificultad: f.dificultad.value, temporada: f.temporada.value.trim() })) };
    renderSuelto();
  } catch (ex) { showError(err, ex.message); }
  setBusy(btn, false);
});
function renderSuelto() {
  const o = sueltoOut;
  const idx = S.ruta ? S.ruta.acertijos.findIndex((a) => a.obra_id === o.ficha.id) : -1;
  $('#suelto-out').innerHTML = `
    ${o.advertencias?.length ? `<div class="notice notice--warn">${o.advertencias.map((w) => `<p>${esc(w)}</p>`).join('')}</div>` : ''}
    ${idx >= 0 ? '' : '<p class="muted small">Para usar una propuesta en una ruta, abre la ruta que tenga esta obra y usa “Proponer 3 alternativas” en su acertijo (así la respuesta lleva a la obra siguiente).</p>'}
    <div class="props">${o.propuestas.map((p, k) => propCard(p, idx >= 0 ? `data-suse="${k}"` : '', `Usar en la ruta abierta (acertijo ${idx + 1})`)).join('')}</div>`;
}
$('#suelto-out').addEventListener('click', (e) => {
  const b = e.target.closest('[data-suse]');
  if (!b) return;
  const idx = S.ruta.acertijos.findIndex((a) => a.obra_id === sueltoOut.ficha.id);
  if (!confirm(`Esta propuesta no se escribió para llevar a "${S.ruta.acertijos[idx].lleva_a}". Revisa que la respuesta lleve a esa obra. ¿Reemplazar el acertijo ${idx + 1}?`)) return;
  reemplazar(idx, sueltoOut.propuestas[Number(b.dataset.suse)]);
  renderEditor(); openTab('ruta');
  toast(`Acertijo ${idx + 1} reemplazado`);
});

/* ---------- 4. Rutas guardadas ---------- */
let rutasCache = [];
async function loadRutas() {
  const list = $('#rutas-list');
  list.innerHTML = '<p class="muted"><span class="spin" aria-hidden="true"></span>Cargando…</p>';
  try { rutasCache = await store().rutas({}); }
  catch (err) { list.innerHTML = `<p class="form-error">${esc(err.message)}</p>`; return; }
  const temporadas = [...new Set(rutasCache.map((r) => r.temporada).filter(Boolean))].sort();
  const sel = $('#f-temporada'), prev = sel.value;
  sel.innerHTML = '<option value="">Todas</option>' + temporadas.map((t) => `<option>${esc(t)}</option>`).join('');
  sel.value = temporadas.includes(prev) ? prev : '';
  renderRutas();
}
function renderRutas() {
  const est = $('#f-estado').value, mod = $('#f-modalidad').value, tem = $('#f-temporada').value;
  const rows = rutasCache.filter((r) => (!est || r.estado === est) && (!mod || r.modalidad === mod) && (!tem || r.temporada === tem));
  $('#rutas-list').innerHTML = rows.length ? rows.map((r) => `
    <article class="item">
      <div class="item__main">
        <h3>${esc(r.titulo)} <span class="tag ${r.estado === 'aprobada' ? 'tag--ok' : ''}">${r.estado === 'aprobada' ? 'Aprobada' : 'Borrador'}</span>${r.es_demo ? ' <span class="tag">Ejemplo</span>' : ''}</h3>
        <p class="meta">${MODALIDAD[r.modalidad] || ''} · ${DIFICULTAD[r.dificultad] || ''}${r.temporada ? ' · ' + esc(r.temporada) : ''} · ${r.acertijos.length} acertijos · ${r.minutos_totales ?? minutosTotales(r)} min</p>
        <p class="meta">${esc(r.acertijos.map((a) => a.obra).join(' → '))}</p>
        <p class="meta">Actualizada: ${new Date(r.updated_at).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })}</p>
      </div>
      <div class="item__actions"><button type="button" class="btn btn--ghost btn--sm" data-open="${esc(r.id)}">Abrir</button></div>
    </article>`).join('') : `<p class="empty">No hay rutas ${est === 'aprobada' ? 'aprobadas' : est === 'borrador' ? 'en borrador' : ''} con estos filtros.</p>`;
}
['#f-estado', '#f-modalidad', '#f-temporada'].forEach((s) => $(s).addEventListener('change', renderRutas));
$('#rutas-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-open]');
  if (!b) return;
  if (S.ruta && !S.ruta.id && !confirm('Tienes una ruta sin guardar. ¿Abrir otra de todos modos?')) return;
  openRuta(rutasCache.find((r) => r.id === b.dataset.open));
});

init();
