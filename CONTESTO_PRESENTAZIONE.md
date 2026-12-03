# Sonar: contesto per creare la presentazione del pitch

> Documento da dare a chi prepara le slide (persona o strumento AI). Contiene cosa dire, in che ordine e con quali vincoli.
> Lingua delle slide: italiano.

---

## 1. Vincoli del pitch

- **Durata:** 3 minuti in tutto, di cui **circa 2 dedicati alla demo dal vivo**. Le slide servono soprattutto prima e dopo la demo: **massimo 6 o 7 slide**, poco testo e frasi brevi.
- **Evento:** AI Sprint, Beautiful Minds (Museo MAXXI, Roma), 3 dicembre 2026. Sfida "Lavoro", tema "Un'intelligenza artificiale che fa bene a tutti".
- **Criteri della giuria:** Impatto 30%, Qualità del prototipo 30%, Innovazione e uso dell'AI 20%, Presentazione 20%.
- **Obbligatorio:** dichiarare tutti gli strumenti e i modelli usati, e parlare di privacy e uso responsabile dell'AI.
- **La presentazione stessa deve essere accessibile**, perché il tema è l'accessibilità: contrasto alto, testo grande (minimo 28 pt), nessuna informazione trasmessa solo dal colore, testo alternativo per le immagini.

---

## 2. Il messaggio in una frase

**Gli agenti AI scrivono codice, ma sono fatti per chi vede. Sonar li rende utilizzabili, e verificabili, da sviluppatori ciechi e ipovedenti.**

Slogan possibile: *"Il copilota del copilota."*

---

## 3. Il problema (fonte verificabile)

Studio di Microsoft Research su 16 sviluppatori ciechi che usano GitHub Copilot (arXiv 2506.13270, 2025). I problemi documentati:

- i **diff riga per riga** (righe aggiunte, rimosse e invariate mescolate) sono illeggibili con lo screen reader;
- le **risposte lunghe** degli agenti si possono solo scorrere dall'inizio alla fine;
- gli **errori del terminale passano inosservati** perché il focus salta tra chat, editor e terminale;
- gli agenti **dichiarano di aver finito anche quando il lavoro è parziale**;
- non si può verificare **com'è fatta visivamente** l'interfaccia generata.

**Collegamento con la sfida Lavoro:** la Legge 68/99 obbliga le aziende con più di 15 dipendenti ad assumere persone con disabilità. Con gli strumenti giusti, sviluppare software può essere un lavoro pienamente accessibile.

---

## 4. La soluzione: cosa fa Sonar

Sonar non è un altro editor vocale (esistono già GitHub Copilot Voice, Talon, Serenade e Cursorless, pensati soprattutto per disabilità motorie). Sonar è **lo strato accessibile sopra un agente AI di coding**: traduce quello che fa l'agente in informazioni da ascoltare, e lo controlla.

Si usa da una pagina web in Chrome, **solo a voce**: si tiene premuto Spazio e si parla in italiano. Funziona insieme agli screen reader (NVDA, VoiceOver).

Le 5 funzioni, una per ogni problema:

| Problema | Funzione di Sonar |
|---|---|
| Serve un agente che si possa comandare senza vista | **Agente a voce:** "Aggiungi un pulsante per…". L'agente modifica il codice e ogni modifica diventa un commit git, annullabile a voce ("Annulla"). |
| Diff illeggibili | **Diff spiegati per significato:** un riassunto di 2 o 3 frasi ("Ho modificato 2 file. In app.js ho aggiunto…"). Poi "più dettagli" e, se serve, "leggi il codice" una riga alla volta. Mai + e - letti ad alta voce. |
| L'agente dice "fatto" anche quando non è vero | **Verifica dell'agente:** dopo ogni modifica Sonar lancia i test, controlla che la pagina non abbia errori e confronta quello che l'agente *dice* di aver fatto con il codice reale. Il verdetto è parlato e ha un suono distinto: **Verificato**, **Parziale** o **Rotto**. |
| Errori del terminale persi | **Sentinella:** ascolta il server di sviluppo e, quando compare un errore, lo riassume in una frase con un suono d'allarme. C'è una modalità "non disturbare" che mette in coda gli avvisi non gravi. |
| Non si vede la UI | **Occhi sulla UI:** "Com'è la pagina?" fa uno screenshot e lo descrive con un modello vision (layout e problemi visivi). Si possono fare domande come "Il nuovo pulsante dov'è?". |

**Altri comandi utili:**
- **"Correggi l'errore"**: dopo un verdetto "Rotto", l'agente riceve il motivo del fallimento e sistema il codice. Poi Sonar verifica di nuovo.
- **"Controlla l'accessibilità"**: controllo oggettivo con axe-core, uno strumento standard per le regole WCAG A e AA, sulla pagina generata. Con **"Correggi l'accessibilità"** l'agente risolve i problemi e Sonar ricontrolla da solo. Lo strumento per sviluppatori ciechi aiuta quindi a costruire software accessibile per tutti.
- **"Panoramica del progetto"** e **"Storia delle modifiche"**: servono per orientarsi nel codice e nel lavoro fatto senza vederli.
- **"Rifai"**: rimette una modifica annullata.
- **"Parla più veloce" / "Parla più lento"**: chi usa lo screen reader di solito ascolta a velocità alta.
- **"Leggi la pagina come uno screen reader"**: legge l'albero di accessibilità vero della pagina generata, nello stesso ordine e con gli stessi nomi che sentirebbe un utente di NVDA. Segnala i controlli "senza nome". Non è una stima come la descrizione visiva: è quello che il browser espone davvero.
- **Conferma per le modifiche grandi**: se l'agente vuole togliere molto codice esistente (12 righe o più), Sonar non applica nulla e chiede "conferma" o "scarta". È il principio "nessun comando distruttivo senza conferma".
- **"Risposte brevi" / "Risposte dettagliate"**: in modalità breve Sonar dice solo l'esito ("Fatto. Verificato: 5 test su 5"), come preferisce chi usa lo screen reader ogni giorno.
- **"Disattiva la voce" / "Attiva la voce"**: per chi ha già il proprio screen reader. Le risposte restano scritte nella pagina e annunciate dalle regioni ARIA live.
- **Riscontri vocali per chi non vede lo schermo**: "Sto pensando" quando il modello lavora, poi "Ci sto ancora lavorando" e "Ancora qualche secondo" nelle attese lunghe. C'è un benvenuto parlato all'apertura, gli errori del microfono vengono detti a voce, e i tasti H (aiuto) e S (stato) funzionano senza parlare. Sonar non parla mai mentre il microfono ascolta.
- **Correzione della trascrizione**: il riconoscimento vocale storpia il gergo tecnico ("feature" diventa "churros"), e un modello AI lo ripara usando i nomi del progetto.

**L'interfaccia** ha un robot umanoide in 3D che reagisce allo stato: ascolta, pensa (con un indicatore di caricamento e un contatore dei secondi), parla, e reagisce all'esito con un pollice in su, una faccia triste o un "no" con la testa. È solo decorativo: tutte le informazioni passano anche per voce, testo e suoni.

**Il punto di forza (innovazione):** la **verifica**. Sonar non si fida dell'agente. I test e gli errori della pagina decidono il verdetto in modo deterministico; l'AI serve solo a confrontare le affermazioni dell'agente con il codice e a spiegare le cause in parole semplici. In più l'agente **non vede i test e non può modificarli**: è come un esame a sorpresa, quindi non può adattarsi per passarlo.

---

## 5. Come funziona (per una slide di architettura, semplice)

```
Browser (Chrome)                    Server Sonar (Node.js)                 Progetto su cui si lavora
- voce → testo (Web Speech API)  →  router dei comandi                 →  file + repository git
- testo → voce, suoni (Web Audio) ←  agente, narratore, verifica,       →  test automatici
- pagina accessibile                 sentinella, occhi                  →  screenshot (Playwright)
                                          ↕
                                 modelli AI tramite il gateway dell'evento
```

Il flusso di una richiesta, in 4 passi:
1. **Parli:** "Aggiungi un pulsante per cancellare le attività completate".
2. **L'agente scrive il codice** e Sonar fa un commit.
3. **Sonar verifica:** test, errori della pagina e affermazioni dell'agente confrontate con il codice.
4. **Sonar risponde in poche parole, prima l'esito:** "Fatto. Ho aggiunto la funzione clearCompleted e un pulsante. Verificato: 5 test su 5 passano."

---

## 6. Script del pitch (3 minuti)

**0:00–0:30 · Problema** (slide 2)
"Gli agenti AI scrivono codice, ma sono fatti per chi vede." Citare lo studio di Microsoft Research: diff illeggibili, errori persi, agenti che dicono "fatto" quando non è vero.

**0:30–2:30 · Demo dal vivo** (slide 4 sullo sfondo, poi la schermata di Sonar)
Un membro del team **con gli occhi bendati** usa Sonar:
1. dice "Aggiungi un pulsante per cancellare le attività completate", e Sonar risponde "Fatto… Verificato: 5 test su 5 passano";
2. dice "Com'è la pagina?", e Sonar descrive il layout;
3. dice "Modifica la funzione addTodo in modo che salvi il testo delle attività in maiuscolo". Questa richiesta rompe un test, e Sonar avvisa: "Attenzione: 1 test su 5 fallisce. Causa probabile: …";
4. dice "Correggi l'errore", e l'agente sistema il codice: "Fatto… Verificato: 5 test su 5 passano". In alternativa dice "Annulla", e Sonar ripristina: "Annullato. 5 test su 5 passano".

**Scena alternativa o aggiuntiva, sull'accessibilità** (circa 30 secondi): "Controlla l'accessibilità" trova un problema di contrasto sui pulsanti "Elimina", lasciato apposta nell'app demo. Poi "Correggi l'accessibilità": l'agente lo risolve e Sonar ricontrolla, "ora nessun problema automatico".

**2:30–3:00 · Impatto e futuro** (slide 6 e 7)
Lavoro accessibile nell'IT (Legge 68/99). Il prossimo passo è un'estensione di VS Code che funziona sopra qualsiasi agente. Strumenti e modelli dichiarati.

> Le frasi esatte di Sonar dipendono dal modello: nelle slide non citarle come testuali, oppure aggiornale dopo le prove.

---

## 7. Struttura delle slide proposta

1. **Titolo:** "Sonar: il copilota del copilota". Sottotitolo: "Agenti AI di coding accessibili a sviluppatori ciechi e ipovedenti". Nomi del team.
2. **Il problema:** "Gli agenti AI sono fatti per chi vede". 3 punti al massimo (diff illeggibili, errori persi, "fatto" anche quando non è vero). Fonte: Microsoft Research, arXiv 2506.13270.
3. **La soluzione:** le 5 funzioni come 5 icone con una parola ciascuna: *Parla · Ascolta il diff · Verifica · Sentinella · Occhi*.
4. **Demo dal vivo:** slide quasi vuota con la scritta "Demo: a occhi chiusi" e i 4 comandi che verranno detti.
5. **Perché ci si può fidare:** Verificato, Parziale o Rotto, ognuno con icona e parola (non solo colore). "L'agente non vede i test e non può modificarli. Ogni modifica si annulla a voce."
6. **Impatto e futuro:** Legge 68/99, sviluppo software come lavoro accessibile, estensione di VS Code sopra qualsiasi agente.
7. **AI responsabile e strumenti** (può stare in fondo o insieme alla 6): vedi le sezioni 8 e 9.

---

## 8. AI responsabile (da dire)

- **Nessun dato personale:** Sonar lavora solo sul codice di un progetto demo con dati sintetici (attività inventate). Non ci sono account né database. Le richieste restano solo in locale, nei messaggi di commit del progetto demo, e l'ultima risposta dell'agente viene salvata in un file locale di diagnosi.
- **Voce e privacy, dichiarato:** il riconoscimento vocale è quello integrato in Chrome, che invia l'audio ai server di Google per trascriverlo. Il testo dei comandi e il codice del progetto vanno ai modelli Claude tramite il gateway dell'evento. La sintesi vocale invece è locale, con le voci di Windows.
- **L'umano resta in controllo:** ogni modifica è un commit annullabile a voce.
- **Trasparenza:** Sonar dice sempre se ha verificato o no, e non presenta mai come certa una cosa che non ha controllato.
- **Limiti dichiarati:** la descrizione visiva è una stima del modello, non una certificazione di accessibilità.

## 9. Strumenti da dichiarare

Node.js, Express, Web Speech API di Chrome (riconoscimento e sintesi vocale), Web Audio API (suoni), Playwright con Chromium (screenshot e controllo della pagina), axe-core (controlli di accessibilità WCAG), Three.js con il robot 3D "RobotExpressive" di Tomás Laulhé (licenza CC0), font Space Grotesk (licenza SIL OFL), git, SDK ufficiale Anthropic puntato al gateway dell'evento. Il prototipo è stato sviluppato con Claude Code.

**Modelli usati tramite il gateway:** Claude Opus 5.5 (scrive il codice e descrive la pagina) e Claude Haiku 5.5 (riassunti, verifica, sentinella).

---

## 10. Stato reale del prototipo (per non promettere troppo)

- **Funziona:** agente con commit e annulla; riassunto del diff a livelli; lettura del codice riga per riga; verifica con test, errori della pagina e confronto delle claims; sentinella sul server demo con modalità non disturbare; descrizione della pagina con un modello vision; interfaccia accessibile da tastiera, con regioni ARIA live e suoni distinti.
- **È una demo:** lavora su una piccola app "lista attività" con 5 test, non ancora su progetti reali.
- **Futuro, non ancora fatto:** estensione di VS Code, integrazione con altri agenti (Copilot, Claude Code e simili), progetti di grandi dimensioni.

## 11. Piano B per la demo

- **Non c'è più il campo di testo**: Sonar si usa solo a voce. Provate il microfono in sala prima del pitch, in Chrome, e tenete pronto un microfono di riserva.
- Prima di ogni prova, esegui `npm run reset-demo` per ripartire dallo stato iniziale (4 test su 4).
- Se il gateway è lento o ha finito il budget, Sonar lo dice a voce con un messaggio chiaro, senza bloccarsi.
