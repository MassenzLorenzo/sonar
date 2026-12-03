// Client LLM unico (SDK ufficiale Anthropic), configurato solo da variabili d'ambiente.
// LLM_BASE_URL punta al gateway dell'evento (es. https://<sito>/ai/anthropic).
import Anthropic from '@anthropic-ai/sdk';

const DEFAULT_TIMEOUT = 30_000;
let client = null;
let fallbacksSupported = true; // il gateway potrebbe non accettare il parametro beta: lo disattiviamo al primo rifiuto

export const models = {
  get fast() { return process.env.MODEL_FAST || process.env.MODEL_SMART || ''; },
  get smart() { return process.env.MODEL_SMART || process.env.MODEL_FAST || ''; },
  get vision() { return process.env.MODEL_VISION || process.env.MODEL_SMART || ''; },
};

export class LLMError extends Error {}

export function isConfigured() {
  return Boolean(process.env.LLM_API_KEY && process.env.LLM_BASE_URL && models.smart);
}

function getClient() {
  if (!process.env.LLM_API_KEY) throw new LLMError('Manca la chiave LLM_API_KEY nel file .env.');
  if (!process.env.LLM_BASE_URL) throw new LLMError('Manca LLM_BASE_URL nel file .env.');
  if (!client) {
    client = new Anthropic({
      apiKey: process.env.LLM_API_KEY,
      baseURL: process.env.LLM_BASE_URL.replace(/\/$/, ''),
      timeout: DEFAULT_TIMEOUT,
      maxRetries: 1,
    });
  }
  return client;
}

/**
 * Chiamata al modello. `messages` usa il formato Anthropic (content stringa o blocchi testo/immagine).
 * `effort` controlla quanto il modello ragiona: "low" per i compiti brevi, "medium" per scrivere codice.
 * Le istruzioni sulla lunghezza vanno nel prompt: max_tokens include anche il ragionamento interno.
 */
export async function chat({ model, system, messages, maxTokens = 4000, effort = 'low', timeoutMs = DEFAULT_TIMEOUT, stream = false }) {
  if (!model) throw new LLMError('Nessun modello configurato: imposta MODEL_FAST, MODEL_SMART e MODEL_VISION nel file .env.');
  const c = getClient();
  const body = {
    model,
    max_tokens: maxTokens,
    system,
    messages,
    output_config: { effort },
  };

  let response;
  try {
    response = await send(c, body, timeoutMs, stream);
  } catch (err) {
    throw toFriendly(err, model);
  }

  if (response.stop_reason === 'refusal') {
    throw new LLMError('Il modello ha rifiutato questa richiesta. Prova a riformularla.');
  }
  const text = response.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('')
    .trim();
  if (response.stop_reason === 'max_tokens') {
    // Una risposta tagliata a metà non va mai usata (codice incompleto): meglio dirlo chiaramente.
    console.error(`[llm] ${model}: risposta troncata a ${maxTokens} token`);
    const e = new LLMError('La risposta del modello era troppo lunga ed è stata interrotta. Prova a chiedere la modifica in passi più piccoli.');
    e.partialText = text;
    throw e;
  }
  return text;
}

async function send(c, body, timeoutMs, stream) {
  // Le risposte lunghe (codice) arrivano in streaming: evita i timeout HTTP sulle richieste grandi.
  const create = (api, params) => (stream
    ? api.stream(params, { timeout: timeoutMs }).finalMessage()
    : api.create(params, { timeout: timeoutMs }));
  // Opus 5.5 e Sonnet 5.5: in caso di rifiuto per policy il server riprova su un modello di riserva.
  const wantsFallback = fallbacksSupported && /^claude-(opus|sonnet)-5-5/.test(body.model);
  if (!wantsFallback) return create(c.messages, body);
  try {
    return await create(c.beta.messages, { ...body, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
  } catch (err) {
    if (err instanceof Anthropic.BadRequestError && /fallback|beta/i.test(err.message)) {
      fallbacksSupported = false;
      console.log('[llm] il gateway non accetta i fallback lato server: li disattivo.');
      return create(c.messages, body);
    }
    throw err;
  }
}

/** Errori del gateway tradotti in una frase da pronunciare. */
function toFriendly(err, model) {
  if (err instanceof LLMError) return err;
  const msg = String(err?.message || '');
  let text;
  if (err instanceof Anthropic.APIConnectionTimeoutError) text = 'Il modello non ha risposto entro il tempo limite. Riprova.';
  else if (err instanceof Anthropic.APIConnectionError) text = 'Non riesco a raggiungere il gateway. Controlla la connessione e LLM_BASE_URL.';
  else if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    text = /budget|quota|credit/i.test(msg) ? 'Il budget del gateway è esaurito.' : 'Il gateway ha rifiutato la chiave. Controlla LLM_API_KEY.';
  } else if (err instanceof Anthropic.RateLimitError) {
    text = /budget|quota|credit/i.test(msg) ? 'Il budget del gateway è esaurito.' : 'Troppe richieste al gateway. Aspetta qualche secondo e riprova.';
  } else if (err instanceof Anthropic.NotFoundError) text = `Il modello ${model} non è disponibile sul gateway, oppure LLM_BASE_URL è sbagliato.`;
  else if (err instanceof Anthropic.APIError && err.status === 402) text = 'Il budget del gateway è esaurito.';
  else if (err instanceof Anthropic.BadRequestError) text = 'Il gateway ha rifiutato la richiesta.';
  else if (err instanceof Anthropic.APIError) text = `Errore del gateway${err.status ? ` ${err.status}` : ''}. Riprova.`;
  else text = 'Errore imprevisto nella chiamata al modello.';
  console.error(`[llm] ${model}: ${msg.slice(0, 300)}`);
  const e = new LLMError(text);
  e.cause = err;
  return e;
}

/** Estrae un oggetto JSON da una risposta che potrebbe contenere testo o blocchi ``` attorno. */
export function parseJSON(text) {
  const cleaned = String(text).replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try { return JSON.parse(cleaned.slice(start, end + 1)); } catch { /* sotto */ }
    }
    throw new LLMError('Il modello ha risposto in un formato che non riesco a leggere.');
  }
}
