// Funzione 0: richiesta in linguaggio naturale → modifiche JSON → file scritti → git commit.
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chat, models, parseJSON, LLMError } from './llm.js';
import { DEMO_DIR, git, state } from './core.js';

const AGENT_TIMEOUT = Number(process.env.AGENT_TIMEOUT_MS) || 150_000;
const DEBUG_FILE = path.join(path.dirname(DEMO_DIR), '.sonar-ultima-risposta.txt');
const TEXT_EXT = new Set(['.js', '.html', '.css', '.json', '.md', '.txt']);
// File che l'agente può leggere ma non modificare: i test restano un arbitro indipendente.
const READ_ONLY = [/^test\//, /^serve\.js$/, /^package\.json$/];

const SYSTEM = `Sei un agente di coding. Lavori su una piccola web app "lista attività" in HTML, CSS e JavaScript (moduli ES, senza framework).
Ricevi una richiesta in italiano e il contenuto dei file del progetto.
Rispondi SOLO in questo formato a blocchi, senza altro testo e senza blocchi di codice markdown:

<<<CLAIMS>>>
- una frase breve per ogni cosa che hai fatto
<<<NOTE>>>
nota facoltativa (può restare vuota)
<<<FILE percorso/relativo.js>>>
contenuto COMPLETO del file, scritto così com'è (nessun escape)
<<<END FILE>>>

Ripeti il blocco FILE per ogni file che cambi. Ogni blocco FILE deve chiudersi con <<<END FILE>>> su una riga a sé.
Regole:
- Includi solo i file che cambi, sempre con il contenuto completo. Tieni il codice compatto: niente commenti lunghi.
- Per effetti grafici e animazioni usa CSS (transform, perspective, keyframes) e JavaScript semplice, senza librerie esterne.
- Non modificare la cartella test/, serve.js e package.json.
- Usa nomi chiari in inglese per le funzioni (es. clearCompleted per cancellare le attività completate).
- La logica va in todo.js come funzioni pure esportate che non modificano l'array ricevuto; l'interfaccia va in app.js, index.html e style.css.
- Mantieni l'accessibilità: pulsanti veri, etichette, testo leggibile.
- Le claims sono al massimo 3, brevi (massimo 10 parole), sulle funzionalità e non sui dettagli di stile, e descrivono solo ciò che c'è davvero nel codice che restituisci.
- Se la richiesta non è chiara o non si può fare, non scrivere blocchi FILE e spiega il motivo in NOTE, al massimo 2 frasi brevi.
- NOTE viene letta ad alta voce: massimo 2 frasi brevi, niente elenchi.`;

/** Legge la risposta a blocchi. Un blocco FILE senza chiusura vuol dire risposta incompleta: non va applicato. */
function parseBlocks(text) {
  // Il contenuto di una sezione va dal suo marcatore al marcatore successivo (qualunque sia).
  const section = (name) => {
    const marker = `<<<${name}>>>`;
    const start = text.indexOf(marker);
    if (start === -1) return '';
    const from = start + marker.length;
    const next = text.indexOf('<<<', from);
    return text.slice(from, next === -1 ? undefined : next).trim();
  };
  const claims = section('CLAIMS').split(/\r?\n/).map((l) => l.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean);
  const note = section('NOTE');
  const changes = [];
  const re = /<<<FILE\s+([^\n>]+?)\s*>>>\r?\n([\s\S]*?)\r?\n?<<<END FILE>>>/g;
  let m;
  while ((m = re.exec(text))) changes.push({ path: m[1].trim(), newContent: m[2].endsWith('\n') ? m[2] : `${m[2]}\n` });
  const opened = (text.match(/<<<FILE\s/g) || []).length;
  if (opened > changes.length) {
    throw new LLMError('La risposta del modello è incompleta: un file non è stato chiuso. Prova a chiedere la modifica in passi più piccoli.');
  }
  if (!changes.length && !claims.length && !note) {
    // Compatibilità: se il modello risponde comunque in JSON, lo accettiamo.
    return parseJSON(text);
  }
  return { changes, claims, note };
}

async function listFiles(dir, base = '') {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...(await listFiles(path.join(dir, entry.name), rel)));
    else if (TEXT_EXT.has(path.extname(entry.name))) out.push(rel);
  }
  return out;
}

export const isReadOnly = (rel) => READ_ONLY.some((re) => re.test(rel));

function safePath(rel) {
  const clean = String(rel || '').replace(/\\/g, '/').replace(/^\.?\//, '');
  const abs = path.resolve(DEMO_DIR, clean);
  if (!clean || !abs.startsWith(DEMO_DIR + path.sep) || clean.split('/').includes('.git')) return null;
  return { rel: clean, abs };
}

/** Chiede le modifiche al modello senza applicarle: restituisce una proposta. */
export async function proposeChanges(request, extraContext = '') {
  const files = await listFiles(DEMO_DIR);
  const context = [];
  // Di default l'agente non vede i test: sono un arbitro indipendente, come un esame a sorpresa.
  const showTests = process.env.AGENT_SEES_TESTS === '1';
  for (const rel of files) {
    if (!showTests && rel.startsWith('test/')) continue;
    const content = await readFile(path.join(DEMO_DIR, rel), 'utf8');
    context.push(`=== ${rel}${isReadOnly(rel) ? ' (sola lettura)' : ''} ===\n${content}`);
  }

  const started = Date.now();
  const text = await chat({
    model: models.smart,
    system: SYSTEM,
    messages: [{
      role: 'user',
      content: `Richiesta: ${request}${extraContext ? `\n\nInformazioni utili:\n${extraContext}` : ''}\n\nFile del progetto:\n\n${context.join('\n\n')}`,
    }],
    maxTokens: 32000,
    effort: process.env.AGENT_EFFORT || 'low',
    timeoutMs: AGENT_TIMEOUT,
    stream: true,
  }).catch(async (err) => {
    if (err.partialText) await writeFile(DEBUG_FILE, err.partialText, 'utf8').catch(() => {});
    throw err;
  });
  // La risposta grezza resta su disco: se qualcosa va storto si può leggere cosa ha scritto il modello.
  await writeFile(DEBUG_FILE, text, 'utf8').catch(() => {});
  const result = parseBlocks(text);
  const changes = Array.isArray(result.changes) ? result.changes : [];
  const claims = (Array.isArray(result.claims) ? result.claims : []).map(String).filter(Boolean);

  // Prima di scrivere, misuriamo quanto codice esistente la modifica toglie.
  const items = [];
  const refused = [];
  let removedLines = 0;
  let biggest = { rel: '', removed: 0 };
  for (const ch of changes) {
    const p = safePath(ch.path);
    if (!p || typeof ch.newContent !== 'string') continue;
    if (isReadOnly(p.rel)) { refused.push(p.rel); continue; }
    const old = await readFile(p.abs, 'utf8').catch(() => '');
    const removed = countRemovedLines(old, ch.newContent);
    removedLines += removed;
    if (removed > biggest.removed) biggest = { rel: p.rel, removed };
    items.push({ ...p, newContent: ch.newContent });
  }
  return { request, items, claims, note: String(result.note || ''), refused, removedLines, biggest: biggest.rel, ms: Date.now() - started };
}

/** Righe non vuote del vecchio file che non compaiono più nel nuovo (confronto per multiinsieme). */
function countRemovedLines(oldText, newText) {
  const remaining = new Map();
  for (const l of newText.split('\n')) {
    const k = l.trim();
    if (k) remaining.set(k, (remaining.get(k) || 0) + 1);
  }
  let removed = 0;
  for (const l of oldText.split('\n')) {
    const k = l.trim();
    if (!k) continue;
    if (remaining.get(k)) remaining.set(k, remaining.get(k) - 1);
    else removed++;
  }
  return removed;
}

/** Scrive i file della proposta e fa il commit. */
export async function applyProposal(proposal) {
  const { request, items, claims, note, refused, ms } = proposal;
  const written = [];
  for (const it of items) {
    await mkdir(path.dirname(it.abs), { recursive: true });
    await writeFile(it.abs, it.newContent, 'utf8');
    written.push(it.rel);
  }

  if (written.length === 0) {
    return { committed: false, claims, note, refused };
  }

  await git('add', '-A');
  const status = await git('status', '--porcelain');
  if (!status.trim()) {
    return { committed: false, claims, note: 'le modifiche proposte erano identiche al codice esistente.', refused };
  }
  await git('commit', '-q', '-m', `Sonar: ${request}`.slice(0, 200));
  const hash = (await git('rev-parse', 'HEAD')).trim();
  const diff = await git('show', '--format=', '--unified=3', hash);

  state.agentCommits.push({ hash, request });
  state.undone = []; // una modifica nuova chiude la possibilità di "rifai"
  state.lastChange = { hash, request, claims, diff, files: written };
  state.lastAction = `modifica: ${request}`;
  return { committed: true, hash, claims, files: written, diff, note, refused, ms };
}

/** Proposta + applicazione in un colpo solo (senza conferma). */
export async function runAgent(request, extraContext = '') {
  return applyProposal(await proposeChanges(request, extraContext));
}

/** Annulla l'ultima modifica dell'agente ancora attiva, con un commit di revert. */
export async function undoLast() {
  const last = state.agentCommits.pop();
  if (!last) throw new LLMError('Non ci sono modifiche da annullare.');
  await git('revert', '--no-edit', last.hash);
  const hash = (await git('rev-parse', 'HEAD')).trim();
  const diff = await git('show', '--format=', '--unified=3', hash);
  state.lastChange = { hash, request: `annulla: ${last.request}`, claims: [], diff, files: [] };
  state.lastAction = `annullata: ${last.request}`;
  state.undone.push({ revertHash: hash, request: last.request });
  return last;
}

/** Rimette l'ultima modifica annullata (revert del revert). */
export async function redoLast() {
  const last = state.undone.pop();
  if (!last) throw new LLMError('Non ci sono modifiche annullate da rimettere.');
  await git('revert', '--no-edit', last.revertHash);
  const hash = (await git('rev-parse', 'HEAD')).trim();
  const diff = await git('show', '--format=', '--unified=3', hash);
  state.agentCommits.push({ hash, request: last.request });
  state.lastChange = { hash, request: last.request, claims: [], diff, files: [] };
  state.lastAction = `rimessa: ${last.request}`;
  return last;
}

/** Le modifiche fatte finora, dalla più recente, in parole semplici. */
export async function changeHistory() {
  const log = await git('log', '--format=%s');
  return log
    .split('\n')
    .map((s) => s.trim())
    .filter((s) => s && s !== 'Stato iniziale della demo')
    .map((s) => s
      .replace(/^Revert "Revert "Sonar: (.*)""$/, 'rimessa: $1')
      .replace(/^Revert "Sonar: (.*)"$/, 'annullata: $1')
      .replace(/^Sonar: /, ''));
}

/** Panoramica del progetto senza LLM: file, funzioni ed elementi dell'interfaccia. */
export async function projectOverview() {
  const files = (await listFiles(DEMO_DIR)).filter((f) => !isReadOnly(f));
  const parts = [];
  for (const rel of files) {
    const src = await readFile(path.join(DEMO_DIR, rel), 'utf8');
    if (rel.endsWith('.js')) {
      const fns = [...src.matchAll(/function\s+([\w$]+)/g)].map((m) => m[1]);
      const handlers = (src.match(/addEventListener\(/g) || []).length;
      let p = `${rel}: ${fns.length ? `funzioni ${fns.join(', ')}` : 'nessuna funzione con nome'}`;
      if (handlers) p += `, ${handlers} gestori di eventi`;
      parts.push(p);
    } else if (rel.endsWith('.html')) {
      const count = (re) => (src.match(re) || []).length;
      const items = [
        [count(/<button/g), 'pulsante', 'pulsanti'],
        [count(/<input/g), 'campo', 'campi'],
        [count(/<(ul|ol)\b/g), 'elenco', 'elenchi'],
        [count(/<h[1-6]\b/g), 'titolo', 'titoli'],
      ].filter(([n]) => n).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
      parts.push(`${rel}: ${items.join(', ') || 'nessun elemento interattivo'}`);
    } else if (rel.endsWith('.css')) {
      parts.push(`${rel}: ${(src.match(/\{/g) || []).length} regole di stile`);
    }
  }
  return `Il progetto ha ${parts.length} file. ${parts.join('. ')}.`;
}
