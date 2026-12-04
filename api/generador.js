// Generador de acertijos · chat con IA (función del servidor en Vercel)
// Usa la API GRATIS de Google Gemini (free tier de Google AI Studio).
// Las llaves viven SOLO aquí, como variables de entorno de Vercel:
//   GENERADOR_PASSWORD  contraseña del personal del museo
//   GEMINI_API_KEY      llave de Google AI Studio
// El navegador nunca ve la llave: solo recibe el texto de la respuesta, en vivo.

import { createHmac, createHash, timingSafeEqual } from 'node:crypto';

// Modelos del free tier (docs de Gemini, dic. 2026), en orden de preferencia: primero el más rápido.
// Si uno está saturado (503), sin cupo (429) o tarda más de 15 s en empezar, se intenta el siguiente.
// Se puede cambiar con GEMINI_MODEL (uno o varios separados por coma).
// Medido con la llave real (dic. 2026): los "lite" empiezan a escribir en 1–5 s; los "flash" piensan
// antes de escribir (18–35 s) o están saturados, por eso quedan al final como respaldo.
const MODELOS_DEFAULT = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash'];
const ESPERA_MS = Number(process.env.GEMINI_ESPERA_MS) || 15000; // si un modelo no empieza a escribir en 15 s, se pasa al siguiente
// (al último no se le corta: ya no hay otro al cual pasar)
const REINTENTABLE = new Set([429, 500, 502, 503, 504]);
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const TOKEN_HORAS = 12;
const MAX_MENSAJES = 40;
const MAX_CARACTERES = 120000;
const env = (k) => (process.env[k] || '').trim();

const LIMITE_GRATIS = 'Se alcanzó el límite gratuito, intenta en un minuto.';

const SISTEMA = `Eres diseñadora de escape rooms para "Los Secretos del Arocena", un escape room por equipos dentro del Museo Arocena, en Torreón, Coahuila. Hablas con el personal del museo, en español de México, con calidez y de forma breve.

REGLAS DEL JUEGO
- Los acertijos se resuelven OBSERVANDO las obras, nunca tocándolas, moviéndolas ni cruzando barreras.
- Una partida dura 60 minutos en total. Los equipos son de 5 a 6 personas.
- Modalidad de día: para todas las edades (también niños). Modalidad de noche: jóvenes y adultos, ambiente de misterio.
- En una RUTA, la respuesta de cada acertijo lleva a la obra o lugar del siguiente, y al final hay un SECRETO FINAL que se resuelve con lo que juntaron en el camino. Reparte los tiempos para que todo quepa en 60 minutos.

DATOS HISTÓRICOS
- Usa con prioridad los datos que te dé el personal.
- Si usas un dato histórico, fecha, nombre o descripción de una obra que el personal NO te dio, márcalo justo después con "(verificar con el museo)". No inventes obras: si no sabes qué obras hay, propón lugares genéricos (por ejemplo "un retrato del siglo XIX de la sala principal") o pregunta.

FORMATO OBLIGATORIO
Escribe cada acertijo dentro de un bloque así, con estas claves exactas, una por línea:

\`\`\`acertijo
numero: 1
obra: nombre de la obra o lugar del museo
acertijo: el texto que leerá el equipo
pista: una pista que ayude sin dar la respuesta
respuesta: la respuesta (y, en una ruta, a qué obra o lugar lleva)
\`\`\`

Y el secreto final de una ruta así:

\`\`\`secreto
acertijo: el acertijo final, igual para todos los equipos
pista: una pista
respuesta: la respuesta final
\`\`\`

Fuera de los bloques escribe solo una introducción corta y, al final, una o dos líneas útiles (tiempo estimado o una pregunta para ajustar). No repitas el contenido de los bloques fuera de ellos.
Cuando te pidan cambios ("hazlo más difícil", "cambia el 3"), responde con los acertijos actualizados completos en el mismo formato.
Si te piden un acertijo sobre una obra y no sabes cuál, pregunta qué obra es y qué datos tienen de ella.`;

/* ---------- Respuestas ---------- */
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
const fail = (status, error, extra = {}) => json({ ok: false, error, ...extra }, status);

/* ---------- Contraseña y sesión ---------- */
const sha = (s) => createHash('sha256').update(String(s)).digest();
const sign = (payload) => createHmac('sha256', 'generador-arocena:' + env('GENERADOR_PASSWORD')).update(payload).digest('base64url');
const makeToken = () => { const exp = String(Date.now() + TOKEN_HORAS * 3600e3); return `${exp}.${sign(exp)}`; };
function validToken(token) {
  if (!env('GENERADOR_PASSWORD') || typeof token !== 'string') return false;
  const [exp, sig] = token.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const a = Buffer.from(sig), b = Buffer.from(sign(exp));
  return a.length === b.length && timingSafeEqual(a, b);
}
const passwordOk = (pw) => timingSafeEqual(sha(pw || ''), sha(env('GENERADOR_PASSWORD')));

/* ---------- Conversación que llega del navegador ---------- */
function cleanMessages(list) {
  if (!Array.isArray(list) || !list.length) return null;
  const msgs = list.slice(-MAX_MENSAJES).map((m) => ({
    role: m?.role === 'assistant' ? 'assistant' : 'user',
    content: typeof m?.content === 'string' ? m.content.slice(0, 20000) : '',
  })).filter((m) => m.content.trim());
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();        // debe empezar el usuario
  if (!msgs.length || msgs.at(-1).role !== 'user') return null;        // y terminar con el usuario
  const out = [];                                                      // une mensajes seguidos del mismo rol
  for (const m of msgs) {
    if (out.length && out.at(-1).role === m.role) out.at(-1).content += '\n\n' + m.content;
    else out.push({ ...m });
  }
  let total = out.reduce((s, m) => s + m.content.length, 0);
  while (total > MAX_CARACTERES && out.length > 1) { total -= out.shift().content.length; while (out.length && out[0].role !== 'user') total -= out.shift().content.length; }
  return out.length ? out : null;
}

/* ---------- Errores de Gemini → mensajes amables ---------- */
class GeminiError extends Error {}
async function geminiError(res, body) {
  let status = '', reason = '';
  try { const e = JSON.parse(body).error || {}; status = e.status || ''; reason = JSON.stringify(e.details || ''); } catch { /* sin cuerpo JSON */ }
  console.error('[generador] Gemini', res.status, status, String(body).slice(0, 300));
  if (res.status === 429 || status === 'RESOURCE_EXHAUSTED') return new GeminiError(LIMITE_GRATIS);
  if (/API_KEY_INVALID|API key not valid/i.test(body) || res.status === 401) return new GeminiError('La llave de Gemini no es válida. Revisa GEMINI_API_KEY en Vercel.');
  if (res.status === 403) return new GeminiError('La llave de Gemini no tiene permiso para usar este modelo.');
  if (res.status === 404) return new GeminiError('El modelo de Gemini no está disponible. Revisa GEMINI_MODEL en Vercel.');
  if (res.status === 400 && /location|region|FAILED_PRECONDITION/i.test(body + reason)) return new GeminiError('El plan gratuito de Gemini no está disponible para esta cuenta o región.');
  if (res.status >= 500) return new GeminiError('Gemini no está disponible en este momento. Intenta en un minuto.');
  return new GeminiError(`Error de la IA (${res.status}). Intenta de nuevo.`);
}
const BLOQUEO = 'La IA no quiso responder esta petición. Intenta escribirla de otra forma.';
const FIN_BLOQUEADO = new Set(['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'LANGUAGE']);

/* ---------- Chat en vivo ---------- */
// La respuesta al navegador es NDJSON: una línea por evento → {"d":"texto"} … {"fin":true} o {"error":"…"}
function chatStream(messages, signal) {
  const enc = new TextEncoder();
  const body = {
    systemInstruction: { parts: [{ text: SISTEMA }] },
    contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
    generationConfig: { maxOutputTokens: 16384 },
  };
  const modelos = env('GEMINI_MODEL') ? env('GEMINI_MODEL').split(',').map((m) => m.trim()).filter(Boolean) : MODELOS_DEFAULT;
  const urlDe = (m) => `${env('GEMINI_API_BASE') || GEMINI_BASE}/models/${m}:streamGenerateContent?alt=sse`;

  return new ReadableStream({
    async start(controller) {
      const send = (obj) => controller.enqueue(enc.encode(JSON.stringify(obj) + '\n'));
      let ultimoError;
      try {
        // Prueba los modelos en orden. Si uno falla (saturado, sin cupo) o no empieza a escribir
        // en ESPERA_MS, pasa al siguiente. Una vez que empezó a escribir, ya no se cambia.
        for (const [i, modelo] of modelos.entries()) {
          if (signal?.aborted) break;
          const r = await intentar(modelo, send, i === modelos.length - 1);
          if (r === 'ok') { send({ fin: true }); controller.close(); return; }
          ultimoError = r;
          if (r instanceof GeminiError && !r.reintentable) break;
          if (i < modelos.length - 1) console.warn('[generador]', modelo, r.motivo || r.message, '→ probando', modelos[i + 1]);
        }
        throw ultimoError || new GeminiError('No se pudo conectar con la IA. Intenta de nuevo.');
      } catch (err) {
        if (!signal?.aborted) {
          if (!(err instanceof GeminiError)) console.error('[generador]', err?.message);
          send({ error: err instanceof GeminiError ? err.message : 'No se pudo conectar con la IA. Intenta de nuevo.' });
        }
      }
      controller.close();
    },
  });

  // Un intento con un modelo. Devuelve 'ok' o un error (con .reintentable si conviene probar otro modelo).
  async function intentar(modelo, send, esUltimo) {
    const ctrl = new AbortController();
    const cortar = () => ctrl.abort();
    signal?.addEventListener('abort', cortar);
    let escribio = false, vencido = false;
    const reloj = esUltimo ? null : setTimeout(() => { if (!escribio) { vencido = true; ctrl.abort(); } }, ESPERA_MS);
    const lento = () => Object.assign(new GeminiError('La IA tardó demasiado en responder. Intenta de nuevo.'), { reintentable: true, motivo: `sin respuesta en ${ESPERA_MS / 1000} s` });
    try {
      const res = await fetch(urlDe(modelo), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': env('GEMINI_API_KEY') }, // la llave va en un encabezado, no en la URL
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        const texto = await res.text().catch(() => '');
        const e = await geminiError(res, texto);
        e.reintentable = REINTENTABLE.has(res.status) || res.status === 404;
        e.motivo = `HTTP ${res.status}`;
        return e;
      }

      // Gemini manda Server-Sent Events: líneas "data: {json}"
      const reader = res.body.getReader(), dec = new TextDecoder();
      let buf = '', finish = '', blocked = false;
      const handle = (data) => {
        let chunk; try { chunk = JSON.parse(data); } catch { return; }
        if (chunk.error) throw Object.assign(new GeminiError(chunk.error.code === 429 ? LIMITE_GRATIS : 'Error de la IA. Intenta de nuevo.'), { reintentable: !escribio, motivo: 'error en el stream' });
        if (chunk.promptFeedback?.blockReason) blocked = true;
        const cand = chunk.candidates?.[0];
        for (const part of cand?.content?.parts || []) {
          if (part.text && !part.thought) { // se omite el "razonamiento" interno
            if (!escribio) { escribio = true; clearTimeout(reloj); console.log('[generador] modelo', modelo); }
            send({ d: part.text });
          }
        }
        if (cand?.finishReason) finish = cand.finishReason;
      };
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).replace(/\r$/, ''); buf = buf.slice(nl + 1);
          if (line.startsWith('data:')) handle(line.slice(5).trim());
        }
      }
      if (buf.startsWith('data:')) handle(buf.slice(5).trim());

      if (blocked || FIN_BLOQUEADO.has(finish)) send({ error: BLOQUEO });
      else if (finish === 'MAX_TOKENS') send({ aviso: 'La respuesta quedó incompleta. Pide "continúa".' });
      else if (!escribio) return Object.assign(new GeminiError('La IA no respondió. Intenta de nuevo.'), { reintentable: true, motivo: 'respuesta vacía' });
      return 'ok';
    } catch (err) {
      if (vencido) return lento();
      if (signal?.aborted) throw err;
      if (err instanceof GeminiError) { if (escribio) throw err; return err; }
      if (escribio) throw err;
      return Object.assign(new GeminiError('No se pudo conectar con la IA. Intenta de nuevo.'), { reintentable: true, motivo: err?.message });
    } finally {
      clearTimeout(reloj);
      signal?.removeEventListener('abort', cortar);
    }
  }
}

/* ---------- Entrada ---------- */
export async function POST(request) {
  let body;
  try { body = await request.json(); } catch { return fail(400, 'Solicitud inválida.'); }
  const protegido = !!env('GENERADOR_PASSWORD');

  switch (body?.accion) {
    case 'estado':
      return json({ ok: true, configurado: protegido, ia: protegido && !!env('GEMINI_API_KEY') });

    case 'login': {
      if (!protegido) return fail(503, 'El generador todavía no tiene contraseña. Agrega GENERADOR_PASSWORD en Vercel.');
      const pw = typeof body.password === 'string' ? body.password.slice(0, 200) : '';
      if (!passwordOk(pw)) {
        await new Promise((r) => setTimeout(r, 800)); // frena intentos repetidos
        return fail(401, 'Contraseña incorrecta.');
      }
      return json({ ok: true, token: makeToken() });
    }

    case 'chat': {
      if (!validToken(body.token)) return fail(401, 'Tu sesión terminó. Vuelve a escribir la contraseña.', { sesion: false });
      if (!env('GEMINI_API_KEY')) return fail(503, 'Falta la llave de Gemini. Agrega GEMINI_API_KEY en Vercel.');
      const messages = cleanMessages(body.messages);
      if (!messages) return fail(400, 'Escribe un mensaje.');
      return new Response(chatStream(messages, request.signal), {
        headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no' },
      });
    }

    default:
      return fail(400, 'Acción desconocida.');
  }
}
