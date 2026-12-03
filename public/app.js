// Sonar, lato browser: voce (STT + TTS), earcon, avatar 3D, scorciatoie da tastiera, avvisi in tempo reale (SSE).
(() => {
  const $ = (s) => document.querySelector(s);
  const el = {
    talk: $('#talk'), talkLabel: $('#talk-label'),
    last: $('#last'), alert: $('#alert'), code: $('#code'), history: $('#history'),
    stModel: $('#st-model'), stTests: $('#st-tests'), stQueue: $('#st-queue'), stBusy: $('#st-busy'),
    stageLabel: $('#stage-label'), thinkingTime: $('#thinking-time'),
    demoLink: $('#demo-link'),
  };
  const TAGS = { ok: 'Verificato', partial: 'Parziale', error: 'Errore', info: '' };
  const LABELS = {
    idle: 'Pronto', listening: 'Ti ascolto…', thinking: 'Sto pensando…', speaking: 'Sto parlando',
    ok: 'Fatto', info: 'Fatto', partial: 'Fatto in parte', error: 'Attenzione',
  };
  let lastSpoken = '';
  let busy = false;

  /* ---------- Stato visivo: avatar 3D, etichetta, colori ---------- */
  function setState(state) {
    document.body.dataset.state = state;
    el.stageLabel.textContent = LABELS[state] || '';
    window.sonarRobot?.setState(state);
  }

  /* ---------- Earcon (Web Audio API) ---------- */
  let ctx = null;
  const audio = () => (ctx ??= new (window.AudioContext || window.webkitAudioContext)());
  function tone(freq, start, dur, type = 'sine', gain = 0.18) {
    const a = audio();
    const t = a.currentTime + start;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  const earcon = {
    listen: () => { tone(660, 0, 0.12); tone(990, 0.1, 0.15); },
    ok: () => { tone(523, 0, 0.15); tone(659, 0.12, 0.15); tone(784, 0.24, 0.3); },
    partial: () => { tone(587, 0, 0.18, 'triangle'); tone(587, 0.25, 0.18, 'triangle'); },
    error: () => { tone(330, 0, 0.25, 'sawtooth', 0.12); tone(220, 0.22, 0.4, 'sawtooth', 0.12); },
    alarm: () => { for (let i = 0; i < 3; i++) { tone(880, i * 0.3, 0.13, 'square', 0.08); tone(587, i * 0.3 + 0.15, 0.13, 'square', 0.08); } },
    info: () => tone(740, 0, 0.12, 'sine', 0.1),
  };
  let workTimer = null;
  const working = {
    start() { this.stop(); tone(440, 0, 0.08, 'sine', 0.06); workTimer = setInterval(() => tone(440, 0, 0.08, 'sine', 0.06), 1100); },
    stop() { clearInterval(workTimer); workTimer = null; },
  };

  /* ---------- Sintesi vocale ---------- */
  let voice = null;
  // Voce italiana di Google, se c'è (quella usata all'inizio), altrimenti la prima voce italiana disponibile.
  const pitch = 1;
  function pickVoice() {
    const vs = speechSynthesis.getVoices().filter((v) => v.lang?.toLowerCase().startsWith('it'));
    voice = vs.find((v) => /google/i.test(v.name)) || vs[0] || null;
  }
  if ('speechSynthesis' in window) {
    pickVoice();
    speechSynthesis.onvoiceschanged = pickVoice;
  }
  // Velocità della voce: chi usa lo screen reader di solito ascolta molto veloce. Ricordata tra le visite.
  let voiceOn = true;
  try { voiceOn = localStorage.getItem('sonar-voice') !== 'off'; } catch { /* storage non disponibile */ }
  function setVoice(on) {
    voiceOn = on;
    try { localStorage.setItem('sonar-voice', on ? 'on' : 'off'); } catch { /* storage non disponibile */ }
    if (!on) stopSpeaking();
    const msg = on ? 'Voce attivata.' : 'Voce disattivata: le risposte restano scritte e lette dallo screen reader.';
    announce(msg);
    speak(msg);
  }

  let rate = 1.1;
  try { rate = Number(localStorage.getItem('sonar-rate')) || 1.1; } catch { /* storage non disponibile */ }
  function changeRate(delta) {
    rate = Math.min(2.2, Math.max(0.6, Math.round((rate + delta) * 100) / 100));
    try { localStorage.setItem('sonar-rate', String(rate)); } catch { /* storage non disponibile */ }
    const msg = delta > 0 ? 'Parlo più veloce.' : 'Parlo più lentamente.';
    announce(msg);
    speak(msg);
  }

  let idleTimer = null;
  function backToIdleLater(ms) {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { if (!busy && document.body.dataset.state !== 'listening') setState('idle'); }, ms);
  }
  function speak(text, { interrupt = true, remember = true } = {}) {
    if (!text) return;
    if (remember) lastSpoken = text;
    if (held) return; // mai parlare mentre il microfono ascolta: verrebbe trascritto
    if (!voiceOn || !('speechSynthesis' in window)) { backToIdleLater(3500); return; }
    if (interrupt) speechSynthesis.cancel();
    // Frasi separate: Chrome interrompe le utterance troppo lunghe.
    const parts = text.match(/[^.!?]+[.!?]*/g) || [text];
    parts.forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part.trim());
      u.lang = 'it-IT';
      if (voice) u.voice = voice;
      u.rate = rate;
      u.pitch = pitch;
      // La bocca del robot si muove solo mentre la voce sta davvero parlando.
      u.onstart = () => {
        window.sonarRobot?.setTalking(true);
        if (i === 0) { clearTimeout(idleTimer); if (!busy) setState('speaking'); }
      };
      u.onboundary = (ev) => { if (ev.name === 'word') window.sonarRobot?.pulse(); };
      u.onend = () => {
        window.sonarRobot?.setTalking(false);
        if (i === parts.length - 1 && !busy) backToIdleLater(1200);
      };
      u.onerror = () => window.sonarRobot?.setTalking(false);
      speechSynthesis.speak(u);
    });
  }
  function stopSpeaking() {
    window.speechSynthesis?.cancel();
    window.sonarRobot?.setTalking(false);
    if (!busy && document.body.dataset.state === 'speaking') setState('idle');
  }

  /* ---------- Messaggi di servizio parlati (per chi non vede lo schermo) ---------- */
  // Brevi frasi sullo stato: dette a voce e, per chi usa lo screen reader, annunciate in una regione nascosta.
  function cue(text) {
    const live = document.getElementById('status-live');
    if (live) { live.textContent = ''; setTimeout(() => { live.textContent = text; }, 30); }
    speak(text, { interrupt: false, remember: false });
  }
  let thinkingCueTimer = null;
  const PROGRESS_CUES = [[10, 'Ci sto ancora lavorando.'], [25, 'Ancora qualche secondo.'], [45, 'Ci vuole più del solito, ma sto ancora lavorando.']];
  let progressGiven = 0;

  /* ---------- Messaggi e cronologia ---------- */
  function announce(text, { assertive = false, spoken = false } = {}) {
    el.last.textContent = text;
    if (spoken) speak(text);
    if (assertive) {
      el.alert.textContent = '';
      setTimeout(() => { el.alert.textContent = text; }, 50);
    }
  }
  function addHistory(who, text, kind = 'user') {
    const li = document.createElement('li');
    li.className = kind;
    const w = document.createElement('span');
    w.className = 'who';
    w.textContent = `${who}:`;
    li.append(w);
    if (TAGS[kind]) {
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = `[${TAGS[kind]}]`;
      li.append(tag);
    }
    li.append(text);
    el.history.prepend(li);
    while (el.history.children.length > 40) el.history.lastChild.remove();
  }

  // Indicatore di caricamento: dal momento in cui smetti di parlare fino alla risposta del modello.
  let thinkingStart = 0;
  let thinkingTimer = null;
  function setBusy(b) {
    busy = b;
    el.stBusy.textContent = b ? 'sto lavorando' : 'pronto';
    document.body.setAttribute('aria-busy', String(b));
    document.body.classList.toggle('is-thinking', b);
    if (b) {
      clearTimeout(idleTimer);
      if (!thinkingTimer) {
        thinkingStart = Date.now();
        el.thinkingTime.textContent = '';
        thinkingTimer = setInterval(() => {
          const s = Math.floor((Date.now() - thinkingStart) / 1000);
          el.thinkingTime.textContent = s >= 1 ? `${s} s` : '';
          const next = PROGRESS_CUES[progressGiven];
          if (next && s >= next[0]) { progressGiven++; cue(next[1]); }
        }, 250);
      }
      setState('thinking');
      working.start();
      clearTimeout(thinkingCueTimer);
      progressGiven = 0;
      thinkingCueTimer = setTimeout(() => { if (busy) cue('Sto pensando.'); }, 500);
    } else {
      clearInterval(thinkingTimer);
      thinkingTimer = null;
      clearTimeout(thinkingCueTimer);
      el.thinkingTime.textContent = '';
      working.stop();
    }
  }

  /* ---------- Invio dei comandi ---------- */
  // Comandi gestiti direttamente nel browser. Restituisce true se il testo era uno di questi.
  function localCommand(text) {
    const t = text.toLowerCase().trim().replace(/[.!?]+$/, '');
    if (/^(stop|basta|zitto|silenzio|fermati)$/.test(t)) { stopSpeaking(); setState('idle'); return true; }
    if (/^(ripeti|ripetilo|puoi ripetere)$/.test(t)) { speak(lastSpoken); return true; }
    if (/^(disattiva|spegni|togli|silenzia) la voce$/.test(t)) { setVoice(false); return true; }
    if (/^(attiva|accendi|riattiva) la voce$/.test(t)) { setVoice(true); return true; }
    if (/^(parla )?(più veloce|più velocemente|piu veloce)$|^(velocizza|accelera)$/.test(t)) { changeRate(0.25); return true; }
    if (/^(parla )?(più lent[oa]|più lentamente|più piano|piu lento)$|^rallenta$/.test(t)) { changeRate(-0.25); return true; }
    return false;
  }

  /** Dalla voce: prima correggiamo i termini tecnici storpiati, poi inviamo. */
  async function sendVoice(raw) {
    if (localCommand(raw)) return;
    if (busy) { speak('Sto ancora lavorando.'); return; }
    let text = raw;
    setBusy(true);
    try {
      const r = await fetch('/api/fix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: raw }),
      });
      const j = await r.json();
      if (j.text) text = j.text;
    } catch { /* usiamo la trascrizione originale */ }
    setBusy(false);
    send(text);
  }

  async function send(raw) {
    const text = raw.trim();
    if (!text) { setState('idle'); return; }
    if (localCommand(text)) return;
    if (busy) { speak('Sto ancora lavorando.'); return; }

    addHistory('Tu', text, 'user');
    setBusy(true);
    let res;
    try {
      const r = await fetch('/api/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      res = await r.json();
    } catch {
      res = { kind: 'error', speech: 'Non riesco a contattare il server di Sonar.' };
    } finally {
      setBusy(false);
    }
    handleReply(res);
  }

  function handleReply(res) {
    const kind = res.kind || 'info';
    (earcon[kind] || earcon.info)();
    setState(kind);
    announce(res.speech, { assertive: kind === 'error' });
    addHistory('Sonar', res.speech, kind);
    if (res.code !== undefined) {
      el.code.hidden = !res.code;
      el.code.textContent = res.code;
    }
    // Piccola pausa dopo l'earcon (e l'animazione del robot), poi la voce.
    setTimeout(() => speak(res.speech), 450);
    refreshStatus();
  }


  /* ---------- Riconoscimento vocale (premi per parlare) ---------- */
  // La trascrizione non viene mostrata: Sonar mostra solo il comando che esegue.
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  let held = false; // l'utente sta tenendo premuto Spazio o il pulsante
  let active = false; // il riconoscimento di Chrome è in corso
  let finalText = '';
  let interimText = '';

  function startListening() {
    if (held) return;
    if (busy) { cue('Sto ancora pensando, aspetta.'); return; }
    if (!SR) {
      announce('Il riconoscimento vocale non è disponibile in questo browser. Usa Google Chrome.', { assertive: true, spoken: true });
      return;
    }
    stopSpeaking();
    held = true;
    finalText = '';
    interimText = '';
    el.talk.classList.add('listening');
    el.talkLabel.textContent = 'Ti ascolto… rilascia per inviare';
    setState('listening');
    earcon.listen();
    startRecognizer();
  }

  function startRecognizer() {
    rec = new SR();
    rec.lang = 'it-IT';
    rec.interimResults = true;
    rec.continuous = true;
    rec.onresult = (e) => {
      interimText = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalText += e.results[i][0].transcript + ' ';
        else interimText += e.results[i][0].transcript;
      }
    };
    rec.onerror = (e) => {
      // "no-speech" e "aborted" sono normali: finché tieni premuto, il riconoscimento riparte.
      const fatal = {
        'not-allowed': 'Microfono bloccato. Consenti il microfono nelle impostazioni di Chrome.',
        'service-not-allowed': 'Microfono bloccato. Consenti il microfono nelle impostazioni di Chrome.',
        'audio-capture': 'Nessun microfono trovato. Collega un microfono e riprova.',
        network: 'Il riconoscimento vocale non raggiunge la rete. Controlla la connessione e riprova.',
      }[e.error];
      if (fatal) {
        held = false;
        held = false;
        announce(fatal, { assertive: true, spoken: true });
      }
    };
    rec.onend = () => {
      active = false;
      // Chrome chiude il riconoscimento dopo qualche secondo di silenzio: se tieni ancora premuto, ripartiamo.
      if (held) {
        if (interimText) finalText += interimText + ' ';
        interimText = '';
        startRecognizer();
        if (active) return;
      }
      finish();
    };
    try {
      rec.start();
      active = true;
    } catch {
      active = false;
    }
  }

  function stopListening() {
    if (!held) return;
    held = false;
    if (active && rec) {
      // Il caricamento parte subito, mentre Chrome chiude il microfono.
      el.talk.classList.remove('listening');
      el.talkLabel.textContent = 'Tieni premuto Spazio per parlare';
      setState('thinking');
      document.body.classList.add('is-thinking');
      rec.stop(); // onend chiamerà finish()
    } else {
      finish();
    }
  }

  let finishing = false;
  function finish() {
    if (finishing) return;
    finishing = true;
    const text = (finalText + interimText).trim();
    finalText = '';
    interimText = '';
    el.talk.classList.remove('listening');
    el.talkLabel.textContent = 'Tieni premuto Spazio per parlare';
    document.body.classList.remove('is-thinking');
    finishing = false;
    if (text) sendVoice(text);
    else { setState('idle'); announce('Non ho sentito niente. Tieni premuto Spazio mentre parli.', { spoken: true }); }
  }

  el.talk.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    el.talk.setPointerCapture?.(e.pointerId); // resta attivo anche se il mouse si sposta un po'
    startListening();
  });
  el.talk.addEventListener('pointerup', stopListening);
  el.talk.addEventListener('pointercancel', stopListening);
  el.talk.addEventListener('click', (e) => e.preventDefault());
  window.addEventListener('blur', stopListening); // se cambi finestra mentre tieni premuto

  /* ---------- Scorciatoie da tastiera ---------- */
  const typing = (t) => t.matches?.('input[type="text"], textarea, [contenteditable="true"]');
  // Chrome lascia parlare una pagina solo dopo un gesto: il benvenuto arriva al primo tasto (tranne Spazio, che serve a parlare).
  let welcomed = false;
  function welcome() {
    if (welcomed) return;
    welcomed = true;
    speak("Sonar è pronto. Tieni premuto Spazio per parlare. Premi H per l'aiuto.", { remember: false });
  }
  document.addEventListener('keydown', (e) => {
    audio(); // sblocca l'audio al primo gesto
    if (e.code !== 'Space' && !e.repeat && !welcomed && !['h', 'H'].includes(e.key)) { welcome(); return; }
    if (e.code === 'Space') welcomed = true;
    if (e.key === 'Escape') { stopSpeaking(); stopListening(); return; }
    if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) startListening();
    } else if (e.key === 'r' || e.key === 'R') { speak(lastSpoken); }
    else if (e.key === 'n' || e.key === 'N') { send('avanti'); }
    else if (e.key === 'h' || e.key === 'H') { welcomed = true; send('aiuto'); }
    else if (e.key === 's' || e.key === 'S') { send('stato'); }
  });
  document.addEventListener('keyup', (e) => {
    if (e.code === 'Space' && !typing(e.target)) { e.preventDefault(); stopListening(); }
  });
  document.addEventListener('pointerdown', () => { audio(); if (!held) welcome(); }, { once: true });

  /* ---------- Avvisi in tempo reale (sentinella) ---------- */
  function connectEvents() {
    const es = new EventSource('/api/events');
    es.onmessage = (m) => {
      const ev = JSON.parse(m.data);
      if (ev.type === 'alert') {
        const critical = ev.level === 'critical';
        critical ? earcon.alarm() : earcon.info();
        const text = critical ? `Allarme: ${ev.text}` : ev.text;
        announce(text, { assertive: critical });
        addHistory('Sentinella', text, critical ? 'error' : 'info');
        if (!busy) setState(critical ? 'error' : 'info');
        setTimeout(() => speak(text, { interrupt: false }), 900);
      } else if (ev.type === 'queued') {
        el.stQueue.textContent = String(ev.count);
      }
    };
  }

  /* ---------- Stato ---------- */
  async function refreshStatus() {
    try {
      const s = await (await fetch('/api/status')).json();
      el.stModel.textContent = s.configured ? s.model : 'non configurato';
      el.stTests.textContent = s.tests ? (s.tests.fail ? `${s.tests.fail} falliti su ${s.tests.total}` : `${s.tests.pass} su ${s.tests.total} passano`) : '…';
      el.stQueue.textContent = String(s.queue);
      el.demoLink.href = s.demoUrl;
    } catch { /* il server potrebbe non essere ancora pronto */ }
  }

  /* ---------- Introduzione animata ---------- */
  const intro = document.getElementById('intro');
  let introOpen = !!intro && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  function endIntro() {
    if (!introOpen) return;
    introOpen = false;
    intro.classList.add('done');
    window.sonarRobot?.intro();
    setTimeout(() => intro.remove(), 1000);
  }
  if (introOpen) {
    setTimeout(endIntro, 3200);
    // Qualsiasi tasto o clic chiude l'intro (e il tasto continua a fare il suo lavoro: Spazio fa parlare).
    window.addEventListener('keydown', endIntro, { capture: true });
    window.addEventListener('pointerdown', endIntro, { capture: true });
  } else {
    intro?.remove();
    // Il modulo del robot potrebbe non essere ancora caricato.
    const tryIntro = () => (window.sonarRobot ? window.sonarRobot.intro() : setTimeout(tryIntro, 100));
    tryIntro();
  }

  setState('idle');
  refreshStatus();
  connectEvents();
})();
