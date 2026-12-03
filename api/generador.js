// Generador de acertijos · chat con IA (función del servidor en Vercel)
// Las llaves viven SOLO aquí, como variables de entorno de Vercel:
//   GENERADOR_PASSWORD  contraseña del personal del museo
//   ANTHROPIC_API_KEY   llave de la API de Claude
// El navegador nunca ve la llave: solo recibe el texto de la respuesta, en vivo.

import Anthropic from '@anthropic-ai/sdk';
import { createHmac, createHash, timingSafeEqual } from 'node:crypto';

const MODEL = 'claude-opus-5-5';
const TOKEN_HORAS = 12;
const MAX_MENSAJES = 40;
const MAX_CARACTERES = 120000;
const env = (k) => (process.env[k] || '').trim();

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
  // Une mensajes seguidos del mismo rol (por si se cortó una respuesta)
  const out = [];
  for (const m of msgs) {
    if (out.length && out.at(-1).role === m.role) out.at(-1).content += '\n\n' + m.content;
    else out.push({ ...m });
  }
  let total = out.reduce((s, m) => s + m.content.length, 0);
  while (total > MAX_CARACTERES && out.length > 1) { total -= out.shift().content.length; while (out.length && out[0].role !== 'user') total -= out.shift().content.length; }
  return out.length ? out : null;
}

function errorText(err) {
  if (err instanceof Anthropic.AuthenticationError) return 'La llave de la API de Claude no es válida. Revisa ANTHROPIC_API_KEY en Vercel.';
  if (err instanceof Anthropic.PermissionDeniedError) return 'La llave de la API de Claude no tiene permiso para usar este modelo.';
  if (err instanceof Anthropic.RateLimitError) return 'La IA está ocupada en este momento. Espera un minuto e intenta de nuevo.';
  if (err instanceof Anthropic.APIConnectionError) return 'No se pudo conectar con la IA. Intenta de nuevo.';
  if (err instanceof Anthropic.APIError) return `Error de la IA (${err.status ?? '—'}). Intenta de nuevo.`;
  return 'Error del servidor. Intenta de nuevo.';
}

/* ---------- Chat en vivo ---------- */
// La respuesta es NDJSON: una línea por evento → {"d":"texto"} … {"fin":true} o {"error":"…"}
function chatStream(messages, signal) {
  const client = new Anthropic({ apiKey: env('ANTHROPIC_API_KEY') });
  const params = {
    model: MODEL,
    max_tokens: 32000,
    thinking: { type: 'adaptive' },
    output_config: { effort: 'medium' },
    system: SISTEMA,
    messages,
  };
  const enc = new TextEncoder();

  return new ReadableStream({
    async start(controller) {
      const send = (obj) => controller.enqueue(enc.encode(JSON.stringify(obj) + '\n'));
      const run = async (withFallback) => {
        // Con respaldo: si el modelo declina por política, la API reintenta con otro modelo
        const stream = withFallback
          ? client.beta.messages.stream({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }, { signal })
          : client.messages.stream(params, { signal });
        let sent = false;
        try {
          for await (const ev of stream) {
            if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') { sent = true; send({ d: ev.delta.text }); }
          }
          const msg = await stream.finalMessage();
          if (msg.stop_reason === 'refusal') send({ error: 'La IA no quiso responder esta petición. Intenta escribirla de otra forma.' });
          else if (msg.stop_reason === 'max_tokens') send({ aviso: 'La respuesta quedó incompleta. Pide "continúa".' });
        } catch (err) {
          if (withFallback && !sent && err instanceof Anthropic.BadRequestError) return run(false); // cuenta sin respaldo
          throw err;
        }
      };
      try {
        await run(true);
        send({ fin: true });
      } catch (err) {
        if (!signal?.aborted) { console.error('[generador]', err?.status, err?.message); send({ error: errorText(err) }); }
      }
      controller.close();
    },
  });
}

/* ---------- Entrada ---------- */
export async function POST(request) {
  let body;
  try { body = await request.json(); } catch { return fail(400, 'Solicitud inválida.'); }
  const protegido = !!env('GENERADOR_PASSWORD');

  switch (body?.accion) {
    case 'estado':
      return json({ ok: true, configurado: protegido, ia: protegido && !!env('ANTHROPIC_API_KEY') });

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
      if (!env('ANTHROPIC_API_KEY')) return fail(503, 'Falta la llave de la API de Claude. Agrega ANTHROPIC_API_KEY en Vercel.');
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
