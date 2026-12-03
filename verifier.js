// Funzione 2: esegue i test, controlla la pagina e confronta le claims dell'agente con il diff reale.
import { chat, models, parseJSON } from './llm.js';
import { run, state, plain, DEMO_DIR } from './core.js';
import { pageErrors } from './eyes.js';

export async function runTests() {
  const r = await run(process.execPath, ['--test', '--test-reporter=tap'], { cwd: DEMO_DIR, timeout: 60_000 });
  const out = r.stdout + '\n' + r.stderr;
  const num = (k) => Number((out.match(new RegExp(`^# ${k} (\\d+)`, 'm')) || [])[1] || 0);
  const result = { pass: num('pass'), fail: num('fail'), skipped: num('skipped'), failures: [] };
  result.total = result.pass + result.fail;

  // Nomi dei test falliti e messaggio d'errore (dal blocco YAML del TAP).
  const lines = out.split(/\r?\n/);
  lines.forEach((line, i) => {
    const m = line.match(/^not ok \d+ - (.+?)(?: #.*)?$/);
    if (!m) return;
    let error = '';
    for (let j = i + 1; j < Math.min(i + 40, lines.length); j++) {
      const e = lines[j].match(/^\s+error: ?(.*)$/);
      if (e) {
        error = e[1] && !/^[|>]-?$/.test(e[1]) ? e[1] : (lines[j + 1] || '').trim();
        break;
      }
      if (/^(not )?ok \d+/.test(lines[j])) break;
    }
    result.failures.push({ name: m[1], error: error.replace(/^'|'$/g, '') });
  });
  if (result.total === 0 && r.code !== 0) {
    result.failures.push({ name: 'esecuzione dei test', error: out.split('\n').find((l) => /Error/.test(l)) || 'i test non partono' });
    result.fail = 1;
    result.total = 1;
  }
  state.lastTests = result;
  return result;
}

export function testsSentence(t) {
  if (!t) return 'I test non sono ancora stati eseguiti.';
  if (t.fail === 0) return `${t.pass} test su ${t.total} passano.`;
  return t.fail === 1 ? `1 test su ${t.total} fallisce.` : `${t.fail} test su ${t.total} falliscono.`;
}

/**
 * Verdetto: "verificato", "parziale" o "rotto".
 * I test e gli errori della pagina decidono in modo deterministico; l'LLM serve solo a confrontare
 * le claims con il diff e a spiegare la causa in una frase.
 */
export async function verify(change) {
  const [tests, errors] = await Promise.all([runTests(), pageErrors().catch(() => null)]);
  state.lastPageErrors = errors || [];
  const claims = change?.claims || [];
  const diff = change?.diff || '';

  let missing = [];
  let cause = '';
  if (claims.length || tests.fail > 0 || errors?.length) {
    try {
      const text = await chat({
        model: models.fast,
        system: `Sei un revisore di codice. Rispondi SOLO con JSON: {"missing":["..."],"cause":"..."}.
"missing": le affermazioni dell'agente su una FUNZIONALITÀ che nel diff manca del tutto (per esempio dice di aver aggiunto una conferma, ma nel codice la conferma non c'è).
Ignora i dettagli di stile, colori, testi e formulazioni imprecise: se la funzionalità c'è, l'affermazione è vera.
Scrivi ogni elemento come participio passato, massimo 8 parole, che completi la frase "l'agente dice di aver ..." (es. "aggiunto la conferma prima di cancellare"). Lista vuota se sono tutte vere.
"cause": se ci sono test falliti o errori della pagina, la causa probabile in una frase semplice di massimo 20 parole; altrimenti "".`,
        messages: [{
          role: 'user',
          content: `Affermazioni dell'agente:\n${claims.map((c) => `- ${c}`).join('\n') || '(nessuna)'}\n\nTest: ${testsSentence(tests)}\n${tests.failures.map((f) => `Fallito: ${f.name}: ${f.error}`).join('\n')}\n\nErrori della pagina: ${errors?.join(' | ') || 'nessuno'}\n\nDiff:\n${diff.slice(0, 20_000)}`,
        }],

      });
      const j = parseJSON(text);
      missing = (Array.isArray(j.missing) ? j.missing : []).map(String).filter(Boolean);
      cause = plain(j.cause || '');
    } catch {
      cause = tests.failures[0] ? `${tests.failures[0].name}: ${tests.failures[0].error}` : '';
      if (claims.length) cause += ' Non ho potuto confrontare le affermazioni dell\'agente con il codice.';
    }
  }

  const testText = testsSentence(tests);
  if (tests.fail > 0) {
    return { verdict: 'rotto', tests, errors, missing, text: `Attenzione: ${testText}${cause ? ` Causa probabile: ${cause}` : ''}` };
  }
  if (errors?.length) {
    return { verdict: 'rotto', tests, errors, missing, text: `Attenzione: i test passano ma la pagina ha un errore. ${cause || errors[0]}` };
  }
  if (missing.length) {
    return { verdict: 'parziale', tests, errors, missing, text: `Parziale: l'agente dice di aver ${missing.join(' e di aver ')}, ma nel codice non c'è. ${testText}` };
  }
  const pageNote = errors === null ? ' Non ho potuto controllare la pagina.' : '';
  return { verdict: 'verificato', tests, errors, missing, text: `Verificato: ${testText}${pageNote}` };
}
