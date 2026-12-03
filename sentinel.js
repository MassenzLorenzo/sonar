// Funzione 3: avvia il dev server della demo, ascolta stdout/stderr e avvisa quando compare un errore.
import { spawn } from 'node:child_process';
import { chat, models } from './llm.js';
import { DEMO_DIR, DEMO_PORT, alert, plain } from './core.js';

const ERROR_RE = /error|errore|exception|uncaught|cannot|failed|EADDRINUSE|ENOENT|SyntaxError|TypeError/i;
let child = null;
let stopping = false;
let restarts = 0;
let buffer = [];
let flushTimer = null;

export function startSentinel() {
  stopping = false;
  child = spawn(process.execPath, ['serve.js'], {
    cwd: DEMO_DIR,
    env: { ...process.env, PORT: String(DEMO_PORT) },
    windowsHide: true,
  });
  const onData = (stream) => (data) => {
    for (const line of String(data).split(/\r?\n/).filter(Boolean)) {
      console.log(`[demo ${stream}] ${line}`);
      if (stream === 'stderr' || ERROR_RE.test(line)) collect(line);
    }
  };
  child.stdout.on('data', onData('stdout'));
  child.stderr.on('data', onData('stderr'));
  child.on('exit', (code) => {
    child = null;
    if (stopping) return;
    alert('critical', `Il server della demo si è fermato con codice ${code}.${restarts < 3 ? ' Lo riavvio.' : ''}`);
    if (restarts++ < 3) setTimeout(startSentinel, 1000);
  });
}

export function stopSentinel() {
  stopping = true;
  child?.kill();
}

/** Raggruppa le righe d'errore che arrivano insieme e le riassume in una frase. */
function collect(line) {
  buffer.push(line);
  clearTimeout(flushTimer);
  flushTimer = setTimeout(flush, 1200);
}

async function flush() {
  const lines = buffer.splice(0);
  if (!lines.length) return;
  const raw = lines.join('\n').slice(0, 4000);
  const critical = !/^Errore 404/.test(lines[0]) || lines.some((l) => /\.(js|css)\b/.test(l));
  let text;
  try {
    text = plain(await chat({
      model: models.fast,
      system: 'Riassumi questo errore del terminale in UNA frase breve in italiano, con la causa probabile, per uno sviluppatore cieco. Niente codice, niente markdown.',
      messages: [{ role: 'user', content: raw }],

    }));
  } catch {
    text = `Errore nel terminale della demo: ${lines[0].slice(0, 160)}`;
  }
  alert(critical ? 'critical' : 'info', text);
}
