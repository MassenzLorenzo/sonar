import 'dotenv/config';
import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { handleCommand, errorReply, fixTranscript } from './commands.js';
import { state, bus, ROOT, DEMO_DIR, DEMO_URL } from './core.js';
import { startSentinel, stopSentinel } from './sentinel.js';
import { runTests } from './verifier.js';
import { closeBrowser } from './eyes.js';
import { models, isConfigured } from './llm.js';

if (!existsSync(DEMO_DIR)) {
  console.error('Manca demo-app/. Esegui prima: npm run reset-demo');
  process.exit(1);
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;
app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(ROOT, 'public')));
// Three.js servito in locale: la demo non dipende dal wifi della sala.
app.use('/vendor/three', express.static(path.join(ROOT, 'node_modules', 'three')));
app.use('/vendor/fonts', express.static(path.join(ROOT, 'node_modules', '@fontsource', 'space-grotesk')));

app.get('/api/status', (_req, res) => {
  res.json({ configured: isConfigured(), model: models.smart, dnd: state.dnd, queue: state.queue.length, demoUrl: DEMO_URL, tests: state.lastTests });
});

app.post('/api/command', async (req, res) => {
  const text = String(req.body?.text || '').slice(0, 1000);
  if (state.busy) return res.json({ kind: 'info', speech: 'Sto ancora lavorando alla richiesta precedente.' });
  state.busy = true;
  const started = Date.now();
  try {
    const out = await handleCommand(text);
    console.log(`[comando] "${text}" → ${out.kind} in ${Date.now() - started} ms`);
    res.json(out);
  } catch (err) {
    console.error(`[comando] "${text}" → errore`, err);
    res.json(errorReply(err));
  } finally {
    state.busy = false;
  }
});

// Correzione della trascrizione vocale (termini tecnici storpiati).
app.post('/api/fix', async (req, res) => {
  const text = String(req.body?.text || '').slice(0, 1000);
  const out = await fixTranscript(text);
  if (out.changed) console.log(`[voce] "${text}" → "${out.text}"`);
  res.json(out);
});

// Server-Sent Events: avvisi della sentinella e cambi di stato.
app.get('/api/events', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.flushHeaders();
  const send = (e) => res.write(`data: ${JSON.stringify(e)}\n\n`);
  const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
  bus.on('event', send);
  req.on('close', () => { clearInterval(ping); bus.off('event', send); });
});

const server = app.listen(PORT, async () => {
  console.log(`Sonar pronto su http://localhost:${PORT}  (demo su ${DEMO_URL})`);
  if (!isConfigured()) console.log('Attenzione: LLM non configurato. Compila LLM_API_KEY, LLM_BASE_URL e i MODEL_* nel file .env.');
  startSentinel();
  const t = await runTests();
  console.log(`Test iniziali: ${t.pass} passano, ${t.fail} falliscono, ${t.skipped} saltati.`);
});

function shutdown() {
  stopSentinel();
  closeBrowser();
  server.close();
  setTimeout(() => process.exit(0), 300);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
