# Sonar

Sonar è l’assistente di programmazione per persone non vedenti. Si usa a voce: l’AI scrive il codice, e Sonar racconta e verifica quello che ha fatto, senza bisogno di guardare lo schermo.

## Avvio

```bash
npm install
npx playwright install chromium
# crea un file .env come quello qui sotto
npm run models              # elenca i modelli abilitati sul gateway
npm run demo                # ricrea demo-app/ pulita e avvia Sonar su http://localhost:3000
                            # (npm start avvia senza ripartire da zero; demo su http://localhost:5173)
```

File `.env` (non va mai pubblicato: è già nel `.gitignore`):

```env
LLM_BASE_URL=https://<indirizzo-del-gateway>/ai/anthropic
LLM_API_KEY=<la-tua-chiave>
MODEL_FAST=claude-haiku-5-5
MODEL_SMART=claude-opus-5-5
MODEL_VISION=claude-opus-5-5
# Facoltativi: AGENT_EFFORT=low, AGENT_SEES_TESTS=1, AGENT_TIMEOUT_MS=150000, CONFIRM_LINES=12, PORT=3000, DEMO_PORT=5173
```

Apri http://localhost:3000 in Chrome. Per parlare tieni premuto **Spazio**: Sonar si usa solo a voce.

## Cosa fa

| Funzione | File | Descrizione |
|---|---|---|
| Agente a voce | `agent.js` | Dalla richiesta alle modifiche in JSON, poi ai file scritti e a un `git commit`. L'agente non vede i test e non può modificarli: restano un arbitro indipendente. |
| Diff spiegati | `narrator.js` | Riassunto in 2 o 3 frasi, poi "più dettagli" e infine "leggi il codice" (una riga alla volta, con i simboli pronunciati). |
| Verifica | `verifier.js` | Lancia `node --test`, controlla gli errori della pagina con Playwright e confronta le claims dell'agente con il diff reale. Il verdetto è Verificato, Parziale o Rotto. |
| Sentinella | `sentinel.js` | Avvia il dev server della demo, ascolta stdout e stderr e riassume gli errori in una frase. Ha la modalità "non disturbare". |
| Occhi sulla UI | `eyes.js` | Fa uno screenshot con Playwright e lo manda a un modello vision, che descrive il layout e i problemi visivi. Risponde anche alle domande successive. |

Il server è in `server.js`, il router dei comandi in `commands.js` e la UI in `public/`.

## Scorciatoie

`Spazio` (tenuto premuto) per parlare, `Esc` per fermare la voce, `R` per ripetere, `N` per la riga di codice successiva.

## AI responsabile

- Usa solo dati sintetici: Sonar lavora sul codice della demo. Le richieste restano solo in locale, nei messaggi di commit della demo. Il riconoscimento vocale di Chrome invia l'audio a Google, e i comandi e il codice vanno ai modelli Claude tramite il gateway dell'evento.
- L'umano resta in controllo: ogni modifica è un commit che si annulla a voce, e l'agente non può modificare i test.
- Trasparenza: il verdetto dice sempre cosa è stato verificato e cosa no. I test e gli errori della pagina decidono in modo deterministico; l'LLM confronta solo le claims.
- La descrizione visiva è una stima del modello, non una certificazione di accessibilità.

## Strumenti usati

Node.js, Express, Web Speech API (riconoscimento e sintesi vocale di Chrome), Web Audio API, Playwright (Chromium), axe-core (controlli di accessibilità WCAG), Three.js con il modello 3D "RobotExpressive" di Tomás Laulhé (CC0), font Space Grotesk (SIL OFL), git, SDK ufficiale Anthropic (`@anthropic-ai/sdk`) puntato al gateway dell'evento. Modelli: Claude Opus 5.5 (agente di coding e descrizione della pagina), Claude Haiku 5.5 (riassunti, verifica, sentinella). Sviluppato con Claude Code.

## Frasi della demo (provate con il modello vero)

1. "Aggiungi un pulsante per cancellare tutte le attività completate" → Verificato, 5 test su 5.
2. "Com'è la pagina?" e poi "Il nuovo pulsante dov'è?"
3. "Modifica la funzione addTodo in modo che salvi il testo delle attività in maiuscolo" → 1 test fallisce, con la causa.
4. "Correggi l'errore" → l'agente sistema il codice, 5 test su 5. In alternativa "Annulla".
5. "Controlla l'accessibilità" → axe-core trova il contrasto basso sui pulsanti "Elimina", lasciato apposta. Poi "Correggi l'accessibilità" → l'agente lo risolve e Sonar ricontrolla.

Altri comandi: "Leggi la pagina come uno screen reader", "Panoramica del progetto", "Storia delle modifiche", "Rifai", "Risposte brevi" e "Risposte dettagliate", "Parla più veloce" e "Parla più lento", "Disattiva la voce" e "Attiva la voce".

Se l'agente vuole togliere 12 righe o più di codice esistente (soglia regolabile con `CONFIRM_LINES` nel `.env`), Sonar non applica nulla e chiede "conferma" o "scarta".
