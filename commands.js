// Router dei comandi: testo (dalla voce o dalla tastiera) → azione → risposta breve, esito prima di tutto.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { proposeChanges, applyProposal, undoLast, redoLast, changeHistory, projectOverview } from './agent.js';
import { summarize, codeLines } from './narrator.js';
import { verify, runTests, testsSentence } from './verifier.js';
import { describe, hasContext, auditA11y, readLikeScreenReader } from './eyes.js';
import { chat, models, isConfigured, LLMError } from './llm.js';
import { state, bus, DEMO_DIR, plain } from './core.js';

// kind: info | ok | partial | error → decide il suono e la regione aria-live sul browser.
const reply = (kind, speech, extra = {}) => ({ kind, speech, ...extra });

const HELP = 'Comandi: aggiungi, modifica o correggi qualcosa. Cosa hai cambiato. Più dettagli. Leggi il codice, poi avanti. Verifica. Correggi l\'errore. Com\'è la pagina. Leggi la pagina come uno screen reader. Controlla l\'accessibilità. Panoramica del progetto. Storia delle modifiche. Annulla e rifai. Risposte brevi o dettagliate. Novità. Non disturbare. Stato. Parla più veloce o più lento. Disattiva la voce. Ripeti. Stop.';

const AGENT_VERBS = /^(aggiungi|aggiungere|modifica|modificare|correggi|correggere|cambia|cambiare|rimuovi|togli|elimina|crea|sposta|metti|fai|rendi|implementa|sistema|scrivi|aggiorna|inserisci|colora|usa|trasforma|rinomina|migliora|cancella|ingrandisci|riduci|voglio|vorrei|puoi)\b/;
const PAGE_WORDS = /pagina|pulsante|bottone|colore|schermo|layout|vedo|visibil|dov|sopra|sotto|titolo|campo|testo|contrasto|grande|piccol/;
// Niente \b dopo lettere accentate: in JavaScript \b considera "è" un carattere non di parola.
const QUESTION = /^(dove\b|dov'|come\b|cosa\b|che\b|qual|quant[ie]\b|c'è|ci sono\b|perché|di che\b|si vede\b|è )|\?$/;

function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[’`´]/g, "'")
    .replace(/[.!,;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function setCode(diff) {
  state.code = { lines: codeLines(diff), cursor: 0 };
}

export async function handleCommand(input) {
  const t = normalize(input);
  if (!t) return reply('info', 'Non ho sentito niente.');
  const has = (...ws) => ws.some((w) => t.includes(w));

  if (/^(aiuto|comandi|cosa posso dire)/.test(t)) return reply('info', HELP);

  // --- Una modifica grande aspetta conferma: qui si decide prima di tutto il resto.
  if (state.pending) {
    if (/^(conferma|confermo|sì|si|applica|procedi|ok|va bene)(?=\s|$)/.test(t)) {
      const p = state.pending;
      state.pending = null;
      return finishAgent(await applyProposal(p));
    }
    if (/^(scarta|no|lascia perdere|annulla)(?=\s|$)/.test(t)) {
      const p = state.pending;
      state.pending = null;
      state.lastAction = `scartata: ${p.request}`;
      return reply('info', 'Modifica scartata. Il codice non è cambiato.');
    }
  } else if (/^(conferma|confermo|scarta)$/.test(t)) {
    return reply('info', 'Non c\'è nessuna modifica in attesa di conferma.');
  }

  // --- Quanto parla Sonar.
  if (has('risposte brevi', 'modalità breve', 'modalita breve', 'sii breve', 'più conciso')) {
    state.brief = true;
    return reply('info', 'Risposte brevi: dirò solo l\'esito. Per il riassunto di\' cosa hai cambiato.');
  }
  if (has('risposte dettagliate', 'modalità dettagliata', 'modalita dettagliata', 'risposte complete')) {
    state.brief = false;
    return reply('info', 'Risposte dettagliate: dopo ogni modifica ti dico anche cosa è cambiato.');
  }

  // --- La pagina come la legge uno screen reader (albero di accessibilità reale).
  if (has('screen reader', 'lettore di schermo', 'albero di accessibilità', 'leggi la pagina', 'leggimi la pagina')) {
    state.lastAction = 'lettura della pagina come uno screen reader';
    return reply('info', await readLikeScreenReader());
  }

  if (has('disattiva non disturbare', 'togli non disturbare', 'esci da non disturbare', 'fine non disturbare')) {
    state.dnd = false;
    const n = state.queue.length;
    return reply('info', `Non disturbare disattivato.${n ? ` Hai ${n} avvisi in coda: di' novità.` : ''}`, { dnd: false });
  }
  if (has('non disturbare')) {
    state.dnd = true;
    return reply('info', 'Non disturbare attivo. Ti avviso solo per gli errori gravi.', { dnd: true });
  }
  if (has('novità', 'novita', 'ci sono avvisi')) {
    const items = state.queue.splice(0);
    bus.emit('event', { type: 'queued', count: 0 });
    if (!items.length) return reply('info', 'Nessuna novità.');
    return reply('info', `${items.length} avvisi. ${items.map((e, i) => `${i + 1}: ${e.text}`).join(' ')}`);
  }

  if (has('cosa hai cambiato', 'che cosa hai cambiato', 'cosa è cambiato', "cos'è cambiato", 'cosa hai fatto', 'riassunto')) {
    if (!state.lastChange) return reply('info', 'Non ho ancora fatto modifiche.');
    return reply('info', await summarize(state.lastChange.diff, 0));
  }
  if (has('più dettagli', 'piu dettagli', 'dettagli')) {
    if (!state.lastChange) return reply('info', 'Non ho ancora fatto modifiche.');
    return reply('info', `${await summarize(state.lastChange.diff, 1)} Per sentire il codice di' leggi il codice.`);
  }
  if (has('leggi il codice', 'leggimi il codice', 'leggi codice')) {
    if (!state.lastChange) return reply('info', 'Non ho ancora fatto modifiche.');
    setCode(state.lastChange.diff);
    if (!state.code.lines.length) return reply('info', 'L\'ultima modifica non ha righe nuove.');
    const first = state.code.lines[0];
    return reply('info', `${first.text} Di' avanti, o premi N, per la riga successiva.`, { code: first.raw });
  }
  if (/^(avanti|prossima|successiva|continua|next)\b/.test(t)) {
    const c = state.code;
    if (!c.lines.length) return reply('info', 'Prima di\' leggi il codice.');
    if (c.cursor >= c.lines.length - 1) return reply('info', 'Fine del codice nuovo.');
    c.cursor++;
    const l = c.lines[c.cursor];
    return reply('info', l.text, { code: l.raw, line: `${c.cursor} di ${c.lines.length - 1}` });
  }
  if (/^(indietro|precedente)\b/.test(t)) {
    const c = state.code;
    if (!c.lines.length) return reply('info', 'Prima di\' leggi il codice.');
    c.cursor = Math.max(0, c.cursor - 1);
    const l = c.lines[c.cursor];
    return reply('info', l.text, { code: l.raw });
  }

  // --- Accessibilità: controllo oggettivo con axe-core, e correzione affidata all'agente.
  if (/^(correggi|sistema|risolvi|ripara|migliora)\b/.test(t) && has('accessibil')) {
    return fixAccessibility();
  }
  if (has('accessibil', 'wcag')) {
    return checkAccessibility();
  }

  // --- "Correggi l'errore": l'agente riceve il motivo del fallimento e sistema il codice.
  if (/^(correggi|sistema|risolvi|ripara)\b/.test(t) && /(errore|errori|test|problema|problemi)\b/.test(t)) {
    const failing = state.lastTests?.fail > 0 || state.lastPageErrors.length > 0;
    if (failing) return fixErrors();
    if (/^(correggi|sistema|risolvi|ripara) (l'errore|gli errori|il test|i test|il problema|i problemi)$/.test(t)) {
      return reply('ok', `Non ci sono errori da correggere: ${testsSentence(state.lastTests)}`);
    }
  }

  // --- Orientamento nel progetto e nella cronologia.
  if (has('panoramica', "com'è fatto il progetto", 'struttura del progetto', 'quali file', 'elenca le funzioni', 'quali funzioni', 'elenca i file')) {
    state.lastAction = 'panoramica del progetto';
    return reply('info', await projectOverview());
  }
  if (has('storia', 'cronologia delle modifiche', 'modifiche fatte', 'elenco delle modifiche', 'quali modifiche')) {
    const items = await changeHistory();
    if (!items.length) return reply('info', 'Nessuna modifica finora: il progetto è nello stato iniziale.');
    const shown = items.slice(0, 6);
    return reply('info', `${items.length === 1 ? '1 modifica' : `${items.length} modifiche`}, dalla più recente. ${shown.map((s, i) => `${i + 1}: ${s}.`).join(' ')}`);
  }
  if (/^(rifai|ripristina|rimetti la modifica|ripristina la modifica)$/.test(t) || /^rifai\b/.test(t)) {
    const last = await redoLast();
    setCode(state.lastChange.diff);
    const tests = await runTests();
    return reply(tests.fail ? 'error' : 'ok', `Rimessa: ${last.request}. ${testsSentence(tests)}`);
  }

  if (/^verific/.test(t)) {
    const v = await verify(state.lastChange);
    state.lastAction = 'verifica';
    return reply(kindOf(v.verdict), v.text, { verdict: v.verdict });
  }

  if (has("com'è la pagina", 'come è la pagina', 'descrivi la pagina', "com'è fatta la pagina", 'guarda la pagina', 'descrivi la ui', "com'è l'interfaccia")) {
    state.lastAction = 'descrizione della pagina';
    return reply('info', `${await describe()} Questa descrizione è una stima del modello.`);
  }

  if (/^annulla\b/.test(t)) {
    const last = await undoLast();
    setCode(state.lastChange.diff);
    const tests = await runTests();
    return reply(tests.fail ? 'error' : 'ok', `Annullato: ${last.request}. ${testsSentence(tests)}`);
  }

  if (/^(stato|status)\b/.test(t)) {
    const parts = [
      isConfigured() ? `Modello: ${models.smart}.` : 'Modello non configurato.',
      `Ultima azione: ${state.lastAction}.`,
      `Test: ${testsSentence(state.lastTests)}`,
      state.dnd ? `Non disturbare attivo, ${state.queue.length} avvisi in coda.` : '',
    ];
    return reply('info', parts.filter(Boolean).join(' '));
  }

  // Domande: sulla pagina vanno agli "occhi", sul codice a un modello che risponde senza modificare nulla.
  if (QUESTION.test(t) && !AGENT_VERBS.test(t)) {
    if (PAGE_WORDS.test(t) || hasContext()) return reply('info', await describe(input));
    return reply('info', await answerAboutCode(input));
  }

  if (AGENT_VERBS.test(t) || t.split(' ').length >= 4) return agentRequest(input);

  return reply('info', `Non ho capito "${input}". Di' aiuto per sentire i comandi.`);
}

function kindOf(verdict) {
  return verdict === 'verificato' ? 'ok' : verdict === 'parziale' ? 'partial' : 'error';
}

async function fixErrors() {
  const t = state.lastTests;
  const lines = [];
  if (t?.failures?.length) lines.push('Test falliti:', ...t.failures.map((f) => `- ${f.name}: ${f.error}`));
  if (state.lastPageErrors.length) lines.push('Errori della pagina:', ...state.lastPageErrors.map((e) => `- ${e}`));
  if (state.lastChange?.request) lines.push(`Ultima modifica richiesta dall'utente: ${state.lastChange.request}`);
  lines.push('Correggi il codice perché questi controlli tornino a passare. Se la richiesta precedente è in conflitto con il comportamento atteso, ripristina il comportamento atteso e dillo nelle claims.');
  return agentRequest('correggi gli errori trovati dalla verifica', lines.join('\n'));
}

async function checkAccessibility() {
  state.lastAction = 'controllo di accessibilità';
  const issues = await auditA11y();
  state.lastA11y = issues;
  if (!issues.length) {
    return reply('ok', 'Accessibilità: nessun problema trovato dal controllo automatico sulle regole WCAG A e AA. Il controllo automatico non copre tutto: serve anche una prova con lo screen reader.');
  }
  const total = issues.reduce((n, i) => n + i.count, 0);
  const grave = issues.some((i) => i.impact === 'critical' || i.impact === 'serious');
  let text;
  try {
    text = plain(await chat({
      model: models.fast,
      system: 'Riassumi i risultati di un controllo di accessibilità (axe-core, WCAG) per uno sviluppatore cieco che ascolta. Al massimo 3 frasi brevi in italiano: quanti problemi, i più gravi, su quali elementi e come risolverli. Niente codice, niente markdown.',
      messages: [{ role: 'user', content: JSON.stringify(issues) }],
    }));
  } catch {
    text = `Trovati ${total} problemi in ${issues.length} regole: ${issues.map((i) => i.help).join('; ')}.`;
  }
  return reply(grave ? 'error' : 'partial', `${text} Per farli sistemare all'agente di' correggi l'accessibilità.`);
}

async function fixAccessibility() {
  const issues = await auditA11y();
  if (!issues.length) return reply('ok', 'Non ci sono problemi di accessibilità da correggere secondo il controllo automatico.');
  const context = ['Problemi di accessibilità trovati da axe-core (WCAG A e AA):', ...issues.map((i) => `- ${i.id} (${i.impact}): ${i.help}. Elemento: ${i.target} ${i.html}`)].join('\n');
  const res = await agentRequest('correggi i problemi di accessibilità della pagina', context);
  // Dopo la correzione rifacciamo il controllo: il risultato si misura, non si dichiara.
  if (res.kind !== 'error' && !res.pending) {
    const after = await auditA11y().catch(() => null);
    if (after) res.speech += after.length ? ` Restano ${after.length} problemi di accessibilità.` : ' Controllo di accessibilità: ora nessun problema automatico.';
  }
  return res;
}

// Sopra questa soglia di righe tolte, Sonar chiede conferma prima di applicare la modifica.
const CONFIRM_LINES = Number(process.env.CONFIRM_LINES) || 12;

async function agentRequest(request, extraContext = '') {
  const proposal = await proposeChanges(request, extraContext);
  if (proposal.items.length && proposal.removedLines >= CONFIRM_LINES) {
    state.pending = proposal;
    state.lastAction = `in attesa di conferma: ${request}`;
    return reply('partial', `Prima di applicare: questa modifica toglie ${proposal.removedLines} righe di codice esistente, soprattutto in ${proposal.biggest}. Di' conferma per applicarla, oppure scarta.`, { pending: true });
  }
  return finishAgent(await applyProposal(proposal));
}

async function finishAgent(res) {
  if (!res.committed) {
    const why = res.note || 'il modello non ha proposto modifiche.';
    return reply('partial', `Nessuna modifica fatta: ${why}${res.refused.length ? ` Ha provato a cambiare file protetti: ${res.refused.join(', ')}.` : ''}`);
  }
  setCode(res.diff);
  const t0 = Date.now();
  // In modalità breve niente riassunto: solo l'esito (il riassunto resta disponibile con "cosa hai cambiato").
  const [summary, v] = await Promise.all([state.brief ? '' : summarize(res.diff, 0), verify(state.lastChange)]);
  console.log(`[tempi] agente ${res.ms} ms, riassunto + verifica ${Date.now() - t0} ms`);
  const refused = res.refused.length ? ` Ho bloccato le modifiche ai file protetti: ${res.refused.join(', ')}.` : '';
  const head = v.verdict === 'verificato' ? 'Fatto.' : v.verdict === 'parziale' ? 'Fatto in parte.' : 'Modifica applicata, ma qualcosa non va.';
  return reply(kindOf(v.verdict), [head, summary, v.text].filter(Boolean).join(' ') + refused, { verdict: v.verdict, files: res.files });
}

async function answerAboutCode(question) {
  const files = ['todo.js', 'app.js', 'index.html'];
  const ctx = [];
  for (const f of files) ctx.push(`=== ${f} ===\n${await readFile(path.join(DEMO_DIR, f), 'utf8').catch(() => '')}`);
  const text = await chat({
    model: models.fast,
    system: 'Rispondi a domande sul codice di un progetto per uno sviluppatore cieco: massimo 3 frasi brevi in italiano, niente markdown, niente codice letto simbolo per simbolo. Non proporre modifiche se non richieste.',
    messages: [{ role: 'user', content: `Domanda: ${question}\n\n${ctx.join('\n\n')}` }],

  });
  return plain(text);
}

const FIX_SYSTEM = `Correggi gli errori di trascrizione vocale in un comando dato in italiano a un assistente di programmazione.
Il riconoscimento vocale è impostato sull'italiano, quindi le parole inglesi del gergo tecnico vengono spesso trascritte come parole italiane dal suono simile (es. "churros" → "feature", "bagno" → "bug", "botton" → "button", "comitato" → "commit", "lei out" → "layout", "front and" → "frontend").
Usa anche i nomi del progetto che ricevi (funzioni, id, file) per correggere i nomi storpiati.
Restituisci SOLO la frase corretta, senza virgolette né commenti. Se è già corretta, restituiscila identica. Non cambiare il significato e non aggiungere nulla.`;

async function projectNames() {
  const names = new Set(['index.html', 'app.js', 'todo.js', 'style.css']);
  for (const f of ['todo.js', 'app.js', 'index.html']) {
    const src = await readFile(path.join(DEMO_DIR, f), 'utf8').catch(() => '');
    for (const m of src.matchAll(/function\s+([\w$]+)|(?:const|let)\s+([\w$]+)\s*=|id="([\w-]+)"/g)) names.add(m[1] || m[2] || m[3]);
  }
  return [...names].slice(0, 60);
}

/** Corregge i termini tecnici storpiati dal riconoscimento vocale. I comandi brevi passano senza modifiche. */
export async function fixTranscript(raw) {
  const text = String(raw || '').trim();
  if (!text || text.split(/\s+/).length <= 3 || !isConfigured()) return { text, changed: false };
  try {
    const out = await chat({
      model: models.fast,
      system: FIX_SYSTEM,
      messages: [{ role: 'user', content: `Nomi nel progetto: ${(await projectNames()).join(', ')}\n\nTrascrizione: ${text}` }],
      timeoutMs: 10_000,
    });
    const fixed = plain(out).replace(/^["«“]|["»”]$/g, '').trim();
    if (!fixed || fixed.length > text.length * 2 + 40) return { text, changed: false };
    return { text: fixed, changed: normalize(fixed) !== normalize(text) };
  } catch {
    return { text, changed: false }; // meglio la trascrizione originale che bloccarsi
  }
}

export function errorReply(err) {
  const msg = err instanceof LLMError ? err.message : `Errore interno: ${String(err?.message || err).split('\n')[0]}`;
  return reply('error', msg);
}
