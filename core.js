// Stato condiviso, bus degli eventi (SSE) e funzioni di supporto per git e processi.
import { EventEmitter } from 'node:events';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.dirname(fileURLToPath(import.meta.url));
export const DEMO_DIR = path.join(ROOT, 'demo-app');
export const DEMO_PORT = Number(process.env.DEMO_PORT) || 5173;
export const DEMO_URL = `http://localhost:${DEMO_PORT}`;

export const state = {
  lastAction: 'nessuna',
  lastTests: null, // { pass, fail, skipped, total, failures }
  lastChange: null, // { hash, request, claims, diff, files }
  agentCommits: [], // pila delle modifiche dell'agente ancora attive (per "annulla")
  undone: [], // modifiche annullate che si possono rimettere (per "rifai")
  lastPageErrors: [], // errori della pagina trovati dall'ultima verifica (per "correggi l'errore")
  code: { lines: [], cursor: 0 },
  dnd: false,
  queue: [], // avvisi non critici messi da parte in modalità "non disturbare"
  busy: false,
};

export const bus = new EventEmitter();

/** Avviso della sentinella: i critici vengono sempre detti, gli altri vanno in coda se "non disturbare" è attivo. */
export function alert(level, text) {
  const event = { type: 'alert', level, text, at: new Date().toISOString() };
  if (level !== 'critical' && state.dnd) {
    state.queue.push(event);
    bus.emit('event', { type: 'queued', count: state.queue.length });
    return;
  }
  bus.emit('event', event);
}

export function run(cmd, args, { cwd = DEMO_DIR, timeout = 60_000 } = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, { cwd, timeout, maxBuffer: 10 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

export async function git(...args) {
  const r = await run('git', args);
  if (r.code !== 0) throw new Error(`git ${args[0]}: ${r.stderr.trim() || r.stdout.trim()}`);
  return r.stdout;
}

/** Testo per il parlato: niente markdown, niente simboli inutili. */
export function plain(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/[*_#`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
