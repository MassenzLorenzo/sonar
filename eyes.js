// Funzione 4: screenshot della demo con Playwright + descrizione con un modello vision.
import { chat, models, LLMError } from './llm.js';
import { createRequire } from 'node:module';
import { DEMO_URL, git, plain, state } from './core.js';

const require = createRequire(import.meta.url);

let browserPromise = null;
let conversation = null; // { hash, messages } per le domande di follow-up sulla stessa schermata

async function getBrowser() {
  if (!browserPromise) {
    browserPromise = import('playwright')
      .then(({ chromium }) => chromium.launch({ headless: true }))
      .catch((err) => {
        browserPromise = null;
        throw new LLMError(`Playwright non è pronto: ${err.message.split('\n')[0]}`);
      });
  }
  return browserPromise;
}

async function withPage(fn) {
  const browser = await getBrowser();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    return await fn(page);
  } finally {
    await page.close().catch(() => {});
  }
}

/** Carica la demo e raccoglie gli errori JavaScript e le risorse mancanti. */
export async function pageErrors() {
  return withPage(async (page) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(`Errore JavaScript: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`Console: ${m.text()}`); });
    page.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('favicon.ico')) errors.push(`Risorsa mancante: ${new URL(r.url()).pathname}`); });
    await page.goto(DEMO_URL, { waitUntil: 'networkidle', timeout: 15_000 });
    await page.waitForTimeout(300);
    return [...new Set(errors)].filter((e) => !/favicon/.test(e));
  });
}

async function screenshot() {
  return withPage(async (page) => {
    await page.goto(DEMO_URL, { waitUntil: 'networkidle', timeout: 15_000 });
    const buf = await page.screenshot({ fullPage: true });
    return buf.toString('base64');
  });
}

const SYSTEM = `Descrivi interfacce web a uno sviluppatore cieco che ascolta con la sintesi vocale. Rispondi in italiano, frasi brevi, niente markdown né elenchi puntati.
Quando descrivi la pagina: il layout in massimo 3 frasi brevi (cosa c'è, dove, in che ordine dall'alto in basso), poi una sola frase sui problemi visivi importanti (elementi sovrapposti, testo illeggibile, contrasto basso, elementi fuori schermo) oppure "Nessun problema visivo evidente". Meno di 70 parole in tutto.
Alle domande successive rispondi in 1 o 2 frasi.
È una stima a partire da un'immagine: non inventare dettagli che non vedi.`;

/** "Com'è la pagina?" oppure una domanda di follow-up ("Il nuovo pulsante dov'è?"). */
export async function describe(question) {
  const hash = (await git('rev-parse', 'HEAD').catch(() => '')).trim();
  const followUp = question && conversation && conversation.hash === hash;

  // Il modello vision deve sapere cosa è cambiato per rispondere a "il nuovo pulsante dov'è?".
  const last = state.lastChange?.request;
  if (question && last && !/^annulla/.test(last)) question = `${question} (Contesto: l'ultima modifica richiesta era "${last}".)`;

  if (!followUp) {
    const img = await screenshot();
    conversation = {
      hash,
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/png', data: img } },
          { type: 'text', text: question ? `Domanda sulla pagina: ${question}` : 'Com\'è fatta questa pagina?' },
        ],
      }],
    };
  } else {
    conversation.messages.push({ role: 'user', content: question });
  }

  const answer = plain(await chat({ model: models.vision, system: SYSTEM, messages: conversation.messages }));
  conversation.messages.push({ role: 'assistant', content: answer });
  return answer;
}

/**
 * Controllo di accessibilità oggettivo con axe-core (regole WCAG 2 A e AA) sulla pagina demo.
 * Restituisce le violazioni trovate: { id, impact, help, count, target }.
 */
export async function auditA11y() {
  const axePath = require.resolve('axe-core/axe.min.js');
  return withPage(async (page) => {
    await page.goto(DEMO_URL, { waitUntil: 'networkidle', timeout: 15_000 });
    await page.addScriptTag({ path: axePath });
    return page.evaluate(async () => {
      const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } });
      return r.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        help: v.help,
        count: v.nodes.length,
        target: v.nodes[0]?.target?.join(' ') || '',
        html: (v.nodes[0]?.html || '').slice(0, 160),
      }));
    });
  });
}

const ROLE_NAMES = {
  heading: 'titolo', textbox: 'campo di testo', searchbox: 'campo di ricerca', button: 'pulsante',
  checkbox: 'casella di controllo', radio: 'pulsante di opzione', link: 'link', img: 'immagine',
  combobox: 'menu a tendina', slider: 'cursore', switch: 'interruttore', tab: 'scheda', dialog: 'finestra di dialogo',
};
const SKIP_ROLES = new Set(['main', 'banner', 'contentinfo', 'navigation', 'region', 'group', 'generic', 'form', 'listitem', 'document']);

/**
 * Legge la pagina demo nell'ordine e con i nomi dell'albero di accessibilità, come farebbe uno screen reader.
 * Non è una stima: è ciò che il browser espone davvero alle tecnologie assistive.
 */
export async function readLikeScreenReader() {
  const snapshot = await withPage(async (page) => {
    await page.goto(DEMO_URL, { waitUntil: 'networkidle', timeout: 15_000 });
    return page.locator('body').ariaSnapshot();
  });
  const lines = snapshot.split('\n');
  const out = [];
  lines.forEach((line, i) => {
    const m = line.match(/^(\s*)- (\w+)(?: "((?:[^"\\]|\\.)*)")?(?: \[([^\]]*)\])?:?\s*(.*)$/);
    if (!m) return;
    const [, indent, role, name = '', attrs = '', value = ''] = m;
    if (SKIP_ROLES.has(role)) return;
    if (role === 'text' || role === 'paragraph') {
      const v = value.replace(/^"|"$/g, '');
      // Il testo di un'etichetta già letta insieme al suo controllo non va ripetuto.
      const next = lines[i + 1] || '';
      if (v && !out.some((p) => p.includes(v)) && !next.includes(`"${v}"`)) out.push(v);
      return;
    }
    if (role === 'list') {
      // Conta gli elementi diretti dell'elenco.
      const depth = indent.length;
      let n = 0;
      for (let j = i + 1; j < lines.length; j++) {
        const d = lines[j].match(/^(\s*)-/)?.[1].length ?? 0;
        if (d <= depth) break;
        if (d === depth + 2 && /- listitem/.test(lines[j])) n++;
      }
      out.push(`elenco con ${n} ${n === 1 ? 'elemento' : 'elementi'}`);
      return;
    }
    let label = ROLE_NAMES[role] || role;
    if (role === 'heading') label += ` di livello ${attrs.match(/level=(\d)/)?.[1] || '?'}`;
    const text = name || value;
    let phrase = text ? `${label} ${text}` : `${label} senza nome`;
    if (role === 'checkbox') phrase += /checked(?!=false)/.test(attrs) ? ', selezionata' : ', non selezionata';
    if (/disabled/.test(attrs)) phrase += ', non disponibile';
    out.push(phrase);
  });
  if (!out.length) return 'La pagina non espone nessun contenuto alle tecnologie assistive.';
  const unnamed = out.filter((p) => p.endsWith('senza nome')).length;
  const warning = unnamed ? ` Attenzione: ${unnamed} ${unnamed === 1 ? 'elemento non ha' : 'elementi non hanno'} un nome, e uno screen reader non saprebbe dire a cosa servono.` : '';
  return `Ecco la pagina come la legge uno screen reader. ${out.join('. ')}.${warning}`;
}

export function hasContext() {
  return conversation !== null;
}

export async function closeBrowser() {
  if (browserPromise) (await browserPromise.catch(() => null))?.close();
}
