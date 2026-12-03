// Funzione 1: il diff spiegato per significato, a livelli. Mai + e - letti ad alta voce.
import { chat, models } from './llm.js';
import { plain } from './core.js';

/** Divide il diff per file: { file, added: [righe], removed: [righe] }. */
export function parseDiff(diff) {
  const files = [];
  let cur = null;
  for (const line of String(diff).split('\n')) {
    if (line.startsWith('diff --git')) {
      const m = line.match(/ b\/(.+)$/);
      cur = { file: m ? m[1] : '?', added: [], removed: [] };
      files.push(cur);
    } else if (!cur || line.startsWith('+++') || line.startsWith('---')) {
      continue;
    } else if (line.startsWith('+')) cur.added.push(line.slice(1));
    else if (line.startsWith('-')) cur.removed.push(line.slice(1));
  }
  return files;
}

const LEVEL_PROMPTS = {
  0: `Riassumi questa modifica al codice per uno sviluppatore cieco che la ascolta con la sintesi vocale.
Al massimo 2 frasi brevi, meno di 40 parole in tutto, in italiano. Inizia con "Ho modificato N file." e poi di' cosa fa ora l'app di nuovo, nominando le funzioni o i pulsanti principali.
Niente markdown, niente simboli, non leggere il codice riga per riga.`,
  1: `Descrivi questa modifica al codice per uno sviluppatore cieco, a livello di funzioni ed elementi dell'interfaccia.
Una frase breve per ogni funzione o elemento aggiunto, cambiato o rimosso, con il nome del file. Massimo 6 frasi, in italiano.
Niente markdown, niente simboli + o -.`,
};

export async function summarize(diff, level = 0) {
  if (!diff || !diff.trim()) return 'Non ci sono modifiche da descrivere.';
  try {
    const text = await chat({
      model: models.fast,
      system: LEVEL_PROMPTS[level] || LEVEL_PROMPTS[0],
      messages: [{ role: 'user', content: diff.slice(0, 24_000) }],

    });
    return plain(text);
  } catch {
    return fallbackSummary(diff);
  }
}

/** Riassunto senza LLM, se il gateway non risponde: meglio poco ma vero. */
export function fallbackSummary(diff) {
  const files = parseDiff(diff);
  const fnRe = /function\s+([\w$]+)|(?:const|let)\s+([\w$]+)\s*=\s*(?:async\s*)?\(/;
  const names = new Set();
  for (const f of files) for (const l of f.added) { const m = l.match(fnRe); if (m) names.add(m[1] || m[2]); }
  let text = `Ho modificato ${files.length} file: ${files.map((f) => f.file).join(', ')}.`;
  if (names.size) text += ` Funzioni nuove o cambiate: ${[...names].join(', ')}.`;
  return `${text} Riassunto semplificato, il modello non era disponibile.`;
}

/** Righe nuove da leggere una alla volta: prima il nome del file, poi il codice. */
export function codeLines(diff) {
  const out = [];
  for (const f of parseDiff(diff)) {
    const lines = f.added.map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    out.push({ file: f.file, text: `File ${f.file}, ${lines.length} righe nuove.`, raw: '' });
    for (const l of lines) out.push({ file: f.file, text: speakCode(l), raw: l });
  }
  return out;
}

const SYMBOLS = [
  ['===', ' uguale stretto '], ['!==', ' diverso stretto '], ['=>', ' freccia '], ['&&', ' e '], ['||', ' oppure '],
  ['...', ' tre punti '], ['<=', ' minore o uguale '], ['>=', ' maggiore o uguale '], ['!=', ' diverso '], ['==', ' uguale uguale '],
  ['(', ' apri tonda '], [')', ' chiudi tonda '], ['{', ' apri graffa '], ['}', ' chiudi graffa '],
  ['[', ' apri quadra '], [']', ' chiudi quadra '], ['=', ' uguale '], ['!', ' non '], [';', ' '], ['`', ' backtick '],
];

/** Rende una riga di codice pronunciabile dalla sintesi vocale. */
export function speakCode(line) {
  let s = line;
  for (const [sym, word] of SYMBOLS) s = s.split(sym).join(word);
  return s.replace(/\s+/g, ' ').trim();
}
