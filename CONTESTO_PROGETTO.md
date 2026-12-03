# Sonar: contesto del progetto per l'agente di sviluppo

> Documento da dare all'agente di vibe coding. Contiene cosa costruire, perché, con quali vincoli e in che ordine.
> Il nome "Sonar" è provvisorio: percepire il codice attraverso il suono.

---

## 1. Contesto dell'hackathon (vincoli non negoziabili)

- **Evento:** AI Sprint, Beautiful Minds (Museo MAXXI, Roma), **3 dicembre 2026**.
- **Sfida scelta:** Lavoro. Tema: "Un'intelligenza artificiale che fa bene a tutti".
- **Tempo:** sviluppo fino alle **12:45**, poi un pitch di **3 minuti con demo dal vivo**. Il tempo è pochissimo: serve un MVP che funziona davvero, non tante feature a metà.
- **Criteri della giuria:** Impatto 30%, **Qualità del prototipo 30%** (quanto è concreto e funzionante), Innovazione e uso dell'AI 20%, Presentazione 20%.
- **Regole:**
  - solo dati sintetici o pubblici, **nessun dato personale reale**;
  - tutti gli strumenti e modelli usati vanno dichiarati nel pitch;
  - attenzione a privacy e uso responsabile dell'AI.
- **Accesso ai modelli:** gli organizzatori forniscono una chiave di gruppo `hk_…` per un gateway compatibile con le API ufficiali:
  - OpenAI-compatibile: `<URL_SITO>/ai/openai/v1`
  - Anthropic: `<URL_SITO>/ai/anthropic`
  - Gemini: `<URL_SITO>/ai/gemini`

  Il gateway ha un budget, un limite di richieste al minuto e solo alcuni modelli abilitati. **Tutto va configurato da variabili d'ambiente**, mai hardcoded. Usare un modello piccolo e veloce dove basta.

---

## 2. Il problema

Gli sviluppatori ciechi o ipovedenti lavorano con screen reader (NVDA, JAWS, VoiceOver). Gli assistenti AI di coding li aiutano, ma **gli agenti AI sono progettati per chi vede**. Lo studio di Microsoft Research su 16 sviluppatori ciechi che usano Copilot (arXiv 2506.13270, 2025) documenta questi problemi:

- i **diff riga per riga** (righe aggiunte, rimosse e invariate mescolate) sono illeggibili con lo screen reader e fanno perdere il punto;
- le **risposte lunghe** degli agenti si possono solo scorrere in modo lineare;
- il focus salta tra chat, editor e terminale, e gli **errori del terminale passano inosservati**;
- gli agenti dichiarano di aver finito anche quando il lavoro è **parziale**, e l'output a volte è inventato;
- i messaggi di stato sono ambigui o rumorosi;
- non si può verificare **com'è fatta visivamente** la UI generata.

**Aggancio alla sfida Lavoro:** con la Legge 68/99 le aziende sopra i 15 dipendenti devono assumere persone con disabilità. Lo sviluppo software, con gli strumenti giusti, può essere un lavoro pienamente accessibile.

## 3. Cosa esiste già (e perché noi siamo diversi)

- **LipCoder** (ricerca, ago. 2026): programmazione vocale con suoni per ipovedenti. È un editor vocale.
- **GitHub Copilot Voice**, **Talon**, **Serenade**, **Cursorless**: controllo vocale dell'editor, pensati soprattutto per disabilità motorie.
- **Screen reader + Copilot**: funziona, ma con tutti i problemi elencati sopra.

**Il nostro posizionamento:** non facciamo un altro editor vocale. Sonar è **lo strato accessibile sopra un agente AI di coding**, un "copilota del copilota". Traduce quello che fa l'agente in informazioni comprensibili senza vista, e lo controlla.

---

## 4. Il prodotto: cosa fa Sonar

Una web app (pagina unica, da usare in Chrome) controllata **a voce e da tastiera**, che lavora su un piccolo progetto demo locale.

### Funzione 0: agente di coding a voce (la base)
- L'utente tiene premuto un tasto (es. `Spazio` o `Ctrl`) e parla in italiano: *"Aggiungi un pulsante per cancellare tutte le attività completate"*.
- Un LLM riceve la richiesta più i file del progetto demo, e restituisce le modifiche in **JSON strutturato** (`[{path, newContent}]` più un campo `claims`: cosa dice di aver fatto).
- Il backend applica le modifiche e fa un `git commit` nel progetto demo, così ogni modifica ha un diff ed è annullabile.

### Funzione 1: diff spiegati per significato
- Dal `git diff` dell'ultima modifica, un LLM produce un **riassunto parlato breve**: *"Ho modificato 2 file. In app.js ho aggiunto la funzione clearCompleted, che rimuove le attività completate. In index.html ho aggiunto un pulsante 'Cancella completate'."*
- Massimo 2 o 3 frasi, poi livelli di dettaglio su richiesta: *"più dettagli"* porta al livello funzione, *"leggi il codice"* legge il codice nuovo, una riga alla volta.
- Mai leggere i diff grezzi con + e -.

### Funzione 2: verifica dell'agente
- Dopo ogni modifica Sonar **esegue i test** del progetto demo (`npm test`) e confronta le `claims` dell'agente con il diff reale e con l'esito dei test.
- Il verdetto è parlato e ha un suono distinto:
  - ✅ **Verificato:** "fatto e i test passano";
  - ⚠️ **Parziale:** "l'agente dice di aver aggiunto anche la conferma, ma nel codice non c'è";
  - ❌ **Rotto:** "2 test falliscono", con il motivo in una frase.

### Funzione 3: sentinella del terminale
- Il backend avvia il dev server e i test del progetto demo e **ascolta stdout e stderr**.
- Quando compare un errore, un LLM lo riassume in **una frase** con la causa probabile, e Sonar la pronuncia con un suono d'allarme.
- **Modalità "non disturbare":** gli avvisi non critici vengono messi in coda e letti su richiesta (*"novità?"*). In silenzio tutto il resto: niente annunci di progresso inutili.

### Funzione 4: occhi sulla UI
- Comando *"Com'è la pagina?"*: il backend fa uno **screenshot** dell'app demo con Playwright e lo manda a un **modello vision**, che risponde con:
  - una descrizione del layout in 3 o 4 frasi (cosa c'è, dove, in che ordine);
  - eventuali problemi visivi (elementi sovrapposti, testo illeggibile, contrasto basso, pulsante fuori schermo).
- Domande di follow-up: *"Il nuovo pulsante dov'è?"*.

### Comandi vocali (italiano)
| Comando | Azione |
|---|---|
| "Aggiungi / modifica / correggi …" | richiesta all'agente di coding |
| "Cosa hai cambiato?" | riassunto dell'ultimo diff |
| "Più dettagli" / "Leggi il codice" | livello di dettaglio successivo |
| "Verifica" | rilancia i test e la verifica delle claims |
| "Com'è la pagina?" | descrizione visiva della UI |
| "Novità?" | legge gli avvisi in coda |
| "Non disturbare" / "Disattiva non disturbare" | modalità silenziosa |
| "Annulla" | `git revert` dell'ultima modifica |
| "Stato" | modello in uso, ultima azione, stato dei test |
| "Ripeti" / "Stop" | ripete l'ultimo messaggio / interrompe la voce |

---

## 5. Architettura consigliata (semplice, da completare in 2 ore)

```
[Browser - Chrome]                       [Backend Node.js + Express]              [Progetto demo]
 - Web Speech API (STT it-IT)  ──HTTP──▶  /api/command  → router dei comandi        demo-app/
 - speechSynthesis (TTS it-IT) ◀──SSE───  /api/events   → avvisi della sentinella     index.html, app.js
 - earcon (Web Audio API)                 LLM client (base URL + chiave da .env)      test (node --test)
 - UI accessibile (ARIA live)             git (simple-git o child_process)            repo git locale
                                          Playwright (screenshot)
                                          child_process (dev server + test)
```

- **Stack:** Node.js 20+, Express, nessun framework frontend (HTML, CSS e JS semplici), nessun database.
- **Voce:** Web Speech API del browser (`SpeechRecognition` con `lang = 'it-IT'`, `speechSynthesis`). È gratis e già nel browser. Prevedere **sempre un campo di testo alternativo** se il microfono non funziona in sala.
- **LLM:** un solo modulo `llm.js` con le variabili `LLM_BASE_URL`, `LLM_API_KEY`, `MODEL_FAST`, `MODEL_SMART`, `MODEL_VISION`. Va bene l'SDK OpenAI con `baseURL` personalizzato, puntato al gateway.
- **Progetto demo:** una mini app "lista attività" (HTML e JS) con 4 o 5 test (`node --test`), già dentro un repository git. Lasciare apposta una piccola funzionalità mancante e un test che fallisce se implementata male, così la demo è controllabile.
- **Eventi in tempo reale:** Server-Sent Events da backend a browser per gli avvisi della sentinella e per gli stati.
- **Suoni (earcon):** 4 suoni brevi e diversi, generati con Web Audio API: ascolto avviato, lavoro in corso, successo, errore.

### Struttura delle cartelle
```
sonar/
  server.js          # Express, routing dei comandi, SSE
  llm.js             # client LLM configurabile
  agent.js           # Funzione 0: richiesta → modifiche JSON → applica → commit
  narrator.js        # Funzione 1: diff → riassunto a livelli
  verifier.js        # Funzione 2: test + confronto con le claims
  sentinel.js        # Funzione 3: processi figli + rilevamento errori
  eyes.js            # Funzione 4: screenshot Playwright + vision
  public/
    index.html       # UI accessibile
    app.js           # voce, scorciatoie, earcon, SSE
  demo-app/          # progetto su cui lavora l'agente (repo git separato)
  .env.example
  README.md
```

---

## 6. Requisiti di accessibilità della UI di Sonar (devono essere veri)

- Tutto utilizzabile **solo da tastiera**, con scorciatoie documentate (es. `Spazio` per parlare, `Esc` per fermare la voce, `R` per ripetere).
- Messaggi in una regione **`aria-live="polite"`** (`assertive` solo per gli errori), così Sonar funziona anche con NVDA o VoiceOver attivi.
- Etichette su ogni controllo, contrasto alto, testo grande, nessuna informazione trasmessa solo dal colore.
- Messaggi **brevi e prima l'esito**: "Fatto, i test passano" e non "Sto elaborando la tua richiesta…".

## 7. AI responsabile (da dire nel pitch)

- Nessun dato personale: Sonar lavora solo sul codice del progetto, e i prompt non vengono salvati.
- **Umano in controllo:** ogni modifica è un commit annullabile a voce, e nessun comando distruttivo viene eseguito senza conferma.
- Trasparenza: Sonar dichiara sempre se ha verificato o no, e non presenta mai come certa una cosa non controllata.
- Limiti dichiarati: la descrizione visiva è una stima del modello, non una certificazione di accessibilità.

---

## 8. Ordine di sviluppo (priorità rigida)

1. **Ciclo base (entro le 11:30):** voce e testo → agente → modifiche applicate → commit → riassunto parlato del diff (Funzioni 0 e 1). Da solo è già una demo.
2. **Verifica (entro le 12:00):** test più confronto delle claims, con il verdetto parlato (Funzione 2).
3. **Occhi sulla UI (entro le 12:20):** screenshot e vision (Funzione 4).
4. **Sentinella (se avanza tempo):** errori del dev server via SSE e "non disturbare" (Funzione 3).
5. **12:20–12:45:** blocco delle funzionalità, prova della demo 3 volte, README con gli strumenti usati.

**Regole per l'agente:**
- fai partire l'app dopo ogni passo;
- niente over-engineering;
- gestisci gli errori del gateway (budget e limite di richieste) con un messaggio parlato chiaro;
- ogni chiamata LLM ha un timeout di 30 secondi;
- prompt brevi, risposte in italiano.

## 9. Script della demo (3 minuti)

1. **(30 s) Problema:** "Gli agenti AI scrivono codice, ma sono fatti per chi vede." Citare lo studio di Microsoft Research.
2. **(2 min) Demo dal vivo:** un membro del team con **gli occhi bendati**:
   - dice "Aggiungi un pulsante per cancellare le attività completate";
   - Sonar risponde: "Fatto. Ho aggiunto la funzione clearCompleted e un pulsante. Verificato: 5 test su 5 passano";
   - "Com'è la pagina?" → descrizione del layout;
   - un'altra richiesta rompe un test, e Sonar avvisa: "Attenzione: l'agente dice di aver finito ma 1 test fallisce, perché…";
   - "Annulla" → ripristinato.
3. **(30 s) Impatto e futuro:** lavoro accessibile nell'IT (Legge 68/99), integrazione futura come estensione di VS Code sopra qualsiasi agente, strumenti dichiarati.

## 10. Strumenti da dichiarare nel pitch
Node.js, Express, Web Speech API, Playwright, git, i modelli usati tramite il gateway dell'evento (indicare quali), l'agente di vibe coding usato per sviluppare.
