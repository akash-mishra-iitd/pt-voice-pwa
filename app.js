(function () {
  'use strict';
  var DEFAULT_WEBAPP_URL = 'https://script.google.com/a/macros/antifilms.in/s/AKfycbyXt6i1vvqjNO_HBd0uBy-VEeJOLzsTsn-_f8f0iRufnPA88BqkLjB-sJzfTWT30j8/exec';
  var PREFS_KEY = 'pt_voice_pwa_prefs_v1';
  var ICONS = {
    spk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
    mute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>',
    theme: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="8" y1="22" x2="16" y2="22"/></svg>'
  };
  function loadPrefs() {
    try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); } catch (e) { return {}; }
  }
  function savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(PREFS)); } catch (e) {}
  }
  var PREFS = loadPrefs();
  var ST = {
    webAppUrl: PREFS.webAppUrl || DEFAULT_WEBAPP_URL,
    connected: false,
    bridgeSource: null,
    bridgeOrigin: '',
    popupWin: null,
    popupPoll: null,
    connTimer: null,
    connFailed: false,
    reqSeq: 0,
    pendingReqs: {},
    cfg: null,
    projectKey: PREFS.projectKey || '',
    messages: [],
    msgSeq: 0,
    pendingPlan: null,
    pendingDraft: null,
    busy: false,
    ttsOn: PREFS.ttsOn !== false,
    handsFree: !!PREFS.handsFree,
    listening: false,
    speaking: false,
    rec: null,
    deferredInstall: null
  };
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function applyTheme(t) {
    if (!t) t = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
  }
  function isTrustedGoogleBridgeOrigin(origin) {
    return /^https:\/\/[a-z0-9-]+-script\.googleusercontent\.com$/i.test(origin) ||
      /^https:\/\/script\.google\.com$/i.test(origin);
  }
  /* ==================== Bridge Transport (Apps Script ?mode=voice-bridge) ==================== */
  function setConnState(state, label) {
    var dot = $('connDot');
    var lbl = $('connLabel');
    dot.className = 'conn-dot' + (state === 'ok' ? ' ok' : (state === 'err' ? ' err' : ''));
    lbl.textContent = label;
    $('connectBar').classList.toggle('show', state === 'err');
  }
  function bridgeUrl(isPopup) {
    var base = String(ST.webAppUrl || '').trim();
    if (!base) return '';
    return base + (base.indexOf('?') > -1 ? '&' : '?') + 'mode=voice-bridge' + (isPopup ? '&popup=1' : '');
  }
  function connectIframe() {
    clearTimeout(ST.connTimer);
    clearInterval(ST.popupPoll);
    ST.connected = false;
    ST.connFailed = false;
    ST.bridgeSource = null;
    ST.bridgeOrigin = '';
    setConnState('wait', 'Connecting...');
    updateStatus();
    var url = bridgeUrl(false);
    if (!url) { ST.connFailed = true; setConnState('err', 'Set Web App URL'); updateStatus(); return; }
    $('bridgeFrame').src = url;
    ST.connTimer = setTimeout(function () {
      if (!ST.connected) {
        ST.connFailed = true;
        setConnState('err', 'Tap to connect');
        $('connectBarText').textContent = 'Could not auto-connect (third-party cookies blocked, not signed in, or ' +
          window.location.origin + ' is not listed in VOICE_PWA_ORIGINS).';
        updateStatus();
      }
    }, 6500);
  }
  function connectPopup() {
    var url = bridgeUrl(true);
    if (!url) { openSetupModal(); return; }
    clearTimeout(ST.connTimer);
    clearInterval(ST.popupPoll);
    ST.connFailed = false;
    setConnState('wait', 'Connecting via popup...');
    updateStatus('Waiting for Google sign-in popup...');
    ST.popupWin = window.open(url, 'pt_voice_bridge_popup', 'width=460,height=520');
    if (!ST.popupWin) {
      ST.connFailed = true;
      setConnState('err', 'Popup blocked');
      $('connectBarText').textContent = 'Your browser blocked the popup. Allow popups for this app and click Connect Google Session again.';
      updateStatus();
      return;
    }
    ST.popupPoll = setInterval(function () {
      if (ST.connected) { clearInterval(ST.popupPoll); return; }
      try {
        if (!ST.popupWin || ST.popupWin.closed) {
          clearInterval(ST.popupPoll);
          ST.popupWin = null;
          if (!ST.connected) connectIframe();
        }
      } catch (e) {}
    }, 600);
  }
  function bridgeCall(action, payload) {
    return new Promise(function (resolve, reject) {
      if (!ST.connected || !ST.bridgeSource || !ST.bridgeOrigin) {
        reject(new Error('Not connected to Project Tracker yet. Click Connect Google Session or check Setup.'));
        return;
      }
      var id = 'r_' + (++ST.reqSeq) + '_' + Date.now();
      var timer = setTimeout(function () {
        delete ST.pendingReqs[id];
        reject(new Error('Request timed out. Check your connection and try again.'));
      }, 35000);
      ST.pendingReqs[id] = { resolve: resolve, reject: reject, timer: timer };
      try {
        ST.bridgeSource.postMessage({
          type: 'PT_VOICE_BRIDGE_REQ',
          id: id,
          action: action,
          payload: payload || {}
        }, ST.bridgeOrigin);
      } catch (err) {
        clearTimeout(timer);
        delete ST.pendingReqs[id];
        ST.connected = false;
        setConnState('err', 'Disconnected');
        reject(new Error('Bridge connection closed. Click Retry or Connect Google Session.'));
      }
    });
  }
  window.addEventListener('message', function (ev) {
    if (!isTrustedGoogleBridgeOrigin(ev.origin)) return;
    var d = ev.data;
    if (!d || typeof d !== 'object') return;
    if (d.type === 'PT_VOICE_BRIDGE_READY') {
      var wasConnected = ST.connected && ST.bridgeSource === ev.source;
      ST.connected = true;
      ST.connFailed = false;
      ST.bridgeSource = ev.source;
      ST.bridgeOrigin = ev.origin;
      clearTimeout(ST.connTimer);
      clearInterval(ST.popupPoll);
      setConnState('ok', d.user ? String(d.user).split('@')[0] : 'Connected');
      if (!wasConnected) loadVoiceConfig();
      return;
    }
    if (d.type === 'PT_VOICE_BRIDGE_RES' && d.id && ST.pendingReqs[d.id]) {
      var req = ST.pendingReqs[d.id];
      delete ST.pendingReqs[d.id];
      clearTimeout(req.timer);
      if (d.ok) req.resolve(d.data);
      else req.reject(new Error(d.error || 'Request failed'));
    }
  });
  async function loadVoiceConfig() {
    try {
      ST.cfg = await bridgeCall('voiceConfig', {});
      if (PREFS.ttsOn === undefined) ST.ttsOn = ST.cfg.ttsEnabled !== false;
      renderTopControls();
      renderProjects();
      if (ST.cfg.enabled === false) {
        addMessage({ who: 'bot', err: true, text: 'Voice Assistant is currently disabled in the Config sheet (VOICE_ENABLED=FALSE).' });
      }
      updateStatus();
      // Auto-start listening if launched via PWA "Speak" home screen shortcut
      if (new URLSearchParams(location.search).get('autolisten') === '1' && !ST.messages.length) {
        startListening();
      }
    } catch (err) {
      setConnState('err', 'Config error');
      addMessage({ who: 'bot', err: true, text: err.message });
    }
  }
  /* ==================== Speech Recognition & Synthesis ==================== */
  function hasSpeechRec() {
    return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  }
  function stopSpeaking() {
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {}
    ST.speaking = false;
    updateStatus();
  }
  function speak(text, onDone) {
    if (!ST.ttsOn || !text || !window.speechSynthesis) {
      if (onDone) onDone();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(String(text));
      var lang = (ST.cfg && ST.cfg.lang) || 'en-US';
      u.lang = lang;
      var voices = window.speechSynthesis.getVoices() || [];
      var match = voices.filter(function (v) { return String(v.lang || '').toLowerCase() === lang.toLowerCase(); })[0] ||
        voices.filter(function (v) { return String(v.lang || '').toLowerCase().indexOf(lang.split('-')[0].toLowerCase()) === 0; })[0];
      if (match) u.voice = match;
      u.onstart = function () { ST.speaking = true; updateStatus(); };
      u.onend = function () { ST.speaking = false; updateStatus(); if (onDone) onDone(); };
      u.onerror = function () { ST.speaking = false; updateStatus(); if (onDone) onDone(); };
      window.speechSynthesis.speak(u);
    } catch (e) {
      ST.speaking = false;
      if (onDone) onDone();
    }
  }
  function stopListening() {
    if (ST.rec) {
      try { ST.rec.stop(); } catch (e) {}
    }
    ST.listening = false;
    $('liveBox').classList.remove('show');
    updateStatus();
  }
  function startListening() {
    stopSpeaking();
    if (ST.busy) return;
    if (!hasSpeechRec()) {
      addMessage({
        who: 'bot',
        err: true,
        text: 'Live browser speech recognition is not supported in this browser. Use Chrome, Edge, or Safari over HTTPS (or localhost), or type/dictate in the text box.'
      });
      return;
    }
    if (!window.isSecureContext) {
      addMessage({
        who: 'bot',
        err: true,
        text: 'Microphone access requires HTTPS or http://localhost. Current address (' + window.location.origin + ') is not a secure context.'
      });
      return;
    }
    if (ST.listening) { stopListening(); return; }
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    var rec = new SR();
    rec.lang = (ST.cfg && ST.cfg.lang) || 'en-US';
    rec.interimResults = true;
    rec.continuous = false;
    var finalText = '';
    rec.onstart = function () {
      ST.listening = true;
      $('liveText').textContent = 'Speak now...';
      $('liveBox').classList.add('show');
      updateStatus();
    };
    rec.onresult = function (ev) {
      var interim = '';
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var tr = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) finalText += tr + ' ';
        else interim += tr;
      }
      var preview = (finalText + interim).trim();
      $('liveText').textContent = preview || 'Listening...';
      $('cmdInput').value = preview;
    };
    rec.onerror = function (ev) {
      ST.listening = false;
      ST.rec = null;
      $('liveBox').classList.remove('show');
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        updateStatus('Microphone permission denied. Allow mic access in browser site settings.');
      } else if (ev.error === 'no-speech') {
        updateStatus('No speech detected. Tap the microphone to try again.');
      } else {
        updateStatus('Mic error: ' + ev.error);
      }
    };
    rec.onend = function () {
      ST.listening = false;
      ST.rec = null;
      $('liveBox').classList.remove('show');
      updateStatus();
      var txt = finalText.trim();
      if (txt) submitCommand(txt, 'mic');
    };
    ST.rec = rec;
    try {
      rec.start();
    } catch (err) {
      ST.listening = false;
      ST.rec = null;
      updateStatus('Could not start microphone: ' + err.message);
    }
  }
  /* ==================== Voice Command & Confirmation Flow ==================== */
  function addMessage(m) {
    m.id = ++ST.msgSeq;
    m.at = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    ST.messages.push(m);
    renderFeed();
  }
  async function submitCommand(text, source) {
    text = String(text || '').trim();
    if (!text || ST.busy) return;
    stopSpeaking();
    $('cmdInput').value = '';
    autoResizeInput();
    addMessage({ who: 'user', text: text, source: source || 'typed' });
    ST.busy = true;
    updateStatus('Thinking...');
    try {
      var res = await bridgeCall('voiceCommand', {
        text: text,
        ProjectKey: ST.projectKey,
        pendingPlan: ST.pendingPlan,
        pendingDraft: ST.pendingDraft
      });
      handleResponse(res);
    } catch (err) {
      addMessage({ who: 'bot', err: true, text: err.message, speakText: err.message });
      speak(err.message);
    } finally {
      ST.busy = false;
      updateStatus();
    }
  }
  async function confirmPlan() {
    if (!ST.pendingPlan || ST.busy) return;
    var plan = ST.pendingPlan;
    ST.busy = true;
    stopSpeaking();
    updateStatus('Applying task edit...');
    try {
      var res = await bridgeCall('voiceConfirm', { plan: plan });
      handleResponse(res);
    } catch (err) {
      ST.pendingPlan = null;
      addMessage({ who: 'bot', err: true, text: err.message, speakText: err.message });
      speak(err.message);
    } finally {
      ST.busy = false;
      updateStatus();
    }
  }
  function cancelPending() {
    if (!ST.pendingPlan && !ST.pendingDraft) return;
    ST.pendingPlan = null;
    ST.pendingDraft = null;
    addMessage({ who: 'bot', text: 'Cancelled. No changes were made.', speakText: 'Cancelled. No changes were made.' });
    speak('Cancelled. No changes were made.');
    updateStatus();
  }
  function handleResponse(res) {
    if (!res) return;
    if (res.pendingDraft) {
      ST.pendingDraft = res.pendingDraft;
      ST.pendingPlan = null;
    } else if (res.needsConfirm && res.plan) {
      ST.pendingPlan = res.plan;
      ST.pendingDraft = null;
    } else if (res.executed || res.clearedPending || res.clearedDraft || res.kind === 'cancelled' || res.kind === 'error' || res.kind === 'answer') {
      ST.pendingPlan = null;
      ST.pendingDraft = null;
    }
    var msg = {
      who: 'bot',
      err: res.kind === 'error',
      text: res.replyText || '',
      speakText: res.speakText || res.replyText || '',
      issues: res.issues || [],
      plan: res.needsConfirm ? res.plan : null,
      engine: res.engine || '',
      fallbackNote: res.fallbackNote || ''
    };
    addMessage(msg);
    if (res.pendingDraft) $('cmdInput').focus();
    var shouldFollowUpMic = ST.handsFree && (res.pendingDraft || res.needsConfirm);
    speak(msg.speakText, function () {
      if (shouldFollowUpMic && !ST.busy && !ST.listening) {
        setTimeout(startListening, 350);
      }
    });
  }
  function handleAudioUpload(file) {
    if (!file) return;
    if (ST.cfg && !ST.cfg.hasGeminiKey) {
      var note = 'Voice memo upload requires a free Gemini API key in Config (VOICE_GEMINI_API_KEY).';
      addMessage({ who: 'bot', err: true, text: note, speakText: note });
      speak(note);
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      addMessage({ who: 'bot', err: true, text: 'Audio clip must be under 4 MB.' });
      return;
    }
    var reader = new FileReader();
    reader.onload = async function () {
      ST.busy = true;
      updateStatus('Transcribing audio with Gemini...');
      try {
        var res = await bridgeCall('voiceAudio', {
          base64: String(reader.result || ''),
          mimeType: file.type || 'audio/webm',
          ProjectKey: ST.projectKey,
          pendingPlan: ST.pendingPlan,
          pendingDraft: ST.pendingDraft
        });
        if (res.transcript) addMessage({ who: 'user', text: res.transcript, source: 'audio' });
        handleResponse(res);
      } catch (err) {
        addMessage({ who: 'bot', err: true, text: err.message, speakText: err.message });
        speak(err.message);
      } finally {
        ST.busy = false;
        updateStatus();
      }
    };
    reader.readAsDataURL(file);
  }
  /* ==================== Rendering ==================== */
  function renderTopControls() {
    $('ttsBtn').innerHTML = (ST.ttsOn ? ICONS.spk : ICONS.mute) + '<span class="hide-xs">' + (ST.ttsOn ? 'Voice ON' : 'Muted') + '</span>';
    $('themeBtn').innerHTML = ICONS.theme;
    $('handsFreeBtn').textContent = 'Hands-Free: ' + (ST.handsFree ? 'ON' : 'OFF');
    $('handsFreeBtn').classList.toggle('on', ST.handsFree);
    if (ST.cfg) {
      var ep = $('enginePill');
      ep.textContent = ST.cfg.engine === 'gemini' ? 'Gemini AI' : 'Local NLU';
      ep.className = 'pill hide-xs ' + (ST.cfg.engine === 'gemini' ? 'teal' : 'ok');
    }
  }
  function renderProjects() {
    var sel = $('projSelect');
    var list = (ST.cfg && ST.cfg.projects) || [];
    if (!list.length) {
      sel.innerHTML = '<option value="">No projects</option>';
      return;
    }
    if (!ST.projectKey || !list.some(function (p) { return p.ProjectKey === ST.projectKey; })) {
      ST.projectKey = list[0].ProjectKey;
    }
    sel.innerHTML = list.map(function (p) {
      return '<option value="' + esc(p.ProjectKey) + '"' + (p.ProjectKey === ST.projectKey ? ' selected' : '') + '>' +
        esc(p.ProjectKey + ': ' + p.Name) + '</option>';
    }).join('');
  }
  function updateStatus(custom) {
    var orb = $('orbBtn');
    var eq = $('eq');
    var st = $('statusTxt');
    orb.classList.toggle('listening', ST.listening);
    eq.className = 'eq' + (ST.listening ? ' active' : (ST.speaking ? ' speaking' : ''));
    if (custom) { st.textContent = custom; return; }
    if (ST.busy) { st.textContent = 'Working on your request...'; return; }
    if (ST.listening) { st.textContent = 'Listening... tap mic again to stop.'; return; }
    if (ST.speaking) { st.innerHTML = 'Speaking reply... <a href="#" id="stopSpkLink">Stop</a>'; return; }
    if (ST.pendingDraft) { st.textContent = 'Waiting for ' + (ST.pendingDraft.missing || 'details') + ' - tap mic or type (say "cancel" to abort).'; return; }
    if (ST.pendingPlan) { st.textContent = 'Say "confirm" or "cancel", or tap the buttons above.'; return; }
    if (!ST.connected) {
      st.textContent = ST.connFailed
        ? 'Not connected. Tap "Connect Google Session" above or open Setup.'
        : 'Connecting to Project Tracker...';
      return;
    }
    st.textContent = hasSpeechRec() && window.isSecureContext
      ? 'Tap the microphone (or press Space) to speak.'
      : 'Type or dictate a command or question below.';
  }
  function renderIssueCard(i) {
    var base = (ST.cfg && ST.cfg.webAppUrl) || ST.webAppUrl || '';
    var href = base ? (base + '?issue=' + encodeURIComponent(i.IssueKey)) : '#';
    return '<a class="icard" href="' + esc(href) + '" target="_blank" rel="noopener">' +
      '<span class="itype ty-' + esc(i.Type) + '">' + esc((i.Type || '?')[0]) + '</span>' +
      '<b>' + esc(i.IssueKey) + '</b>' +
      '<span class="ititle">' + esc(i.Title) + '</span>' +
      '<span class="pill">' + esc(i.Status) + '</span>' +
      '<span class="pill hide-xs">' + esc(i.Priority) + '</span>' +
      '</a>';
  }
  function renderPlanCard(plan, isActive) {
    var isDel = plan.action === 'deleteIssue';
    var rows = (plan.changes || []).map(function (c) {
      return '<tr><td class="diff-k">' + esc(c.field) + '</td><td>' +
        (c.from ? '<span class="diff-from">' + esc(c.from) + '</span>' : '') +
        '<span class="diff-to">' + esc(c.to) + '</span></td></tr>';
    }).join('');
    return '<div class="plan-card' + (isDel ? ' danger' : '') + '">' +
      '<div class="plan-head">' + (isDel ? 'Confirm Permanent Delete' : 'Confirm Task Edit') + '</div>' +
      '<table class="diff-tbl">' + rows + '</table>' +
      (isActive
        ? '<div class="row"><button class="btn sm ' + (isDel ? 'primary' : 'success') + '" data-act="confirm">Confirm &amp; Apply</button>' +
          '<button class="btn sm ghost" data-act="cancel">Cancel</button>' +
          '<span style="font-size:12px;color:var(--text-3)">or say "confirm" / "cancel"</span></div>'
        : '<div style="font-size:12px;color:var(--text-3)">Resolved</div>') +
      '</div>';
  }
  function renderFeed() {
    var feed = $('feed');
    if (!ST.messages.length) {
      var pk = ST.projectKey || 'DEMO';
      var chips = [
        { l: 'What are my open tasks?', q: 'What are my open tasks?' },
        { l: 'What is overdue?', q: 'What is overdue?' },
        { l: 'Sprint progress', q: 'How is the sprint going?' },
        { l: 'Any pending acceptances?', q: 'Any pending acceptances?' },
        { l: 'Assign new task to akash', q: 'Assign new task to akash' },
        { l: 'Summarize ' + pk, q: 'Summarize project ' + pk }
      ];
      feed.innerHTML = '<div class="hero">' +
        '<div class="hero-icon">' + ICONS.mic + '</div>' +
        '<h2>Speak to your Project Tracker</h2>' +
        '<p>Create and update tasks, log comments, accept assignments, or ask live questions about your projects and sprints.</p>' +
        '<div class="hero-chips">' + chips.map(function (c, idx) {
          return '<button data-act="chip" data-idx="' + idx + '">' + esc(c.l) + '</button>';
        }).join('') + '</div></div>';
      feed._chips = chips;
      return;
    }
    var activePlanId = null;
    if (ST.pendingPlan) {
      for (var j = ST.messages.length - 1; j >= 0; j--) {
        if (ST.messages[j].plan) { activePlanId = ST.messages[j].id; break; }
      }
    }
    feed.innerHTML = ST.messages.map(function (m) {
      var cls = 'msg ' + (m.who === 'user' ? 'user' : 'bot') + (m.err ? ' err' : '');
      var html = '<div class="' + cls + '"><div class="bubble">' + esc(m.text) + '</div>';
      if (m.fallbackNote) html += '<div style="font-size:11.5px;color:var(--text-3)">' + esc(m.fallbackNote) + '</div>';
      if (m.plan) html += renderPlanCard(m.plan, m.id === activePlanId);
      if (m.issues && m.issues.length) {
        html += '<div class="issue-list">' + m.issues.map(renderIssueCard).join('') + '</div>';
      }
      var meta = [m.at];
      if (m.source && m.who === 'user') meta.push(m.source);
      if (m.engine && m.who === 'bot') meta.push(m.engine + ' NLU');
      html += '<div class="meta"><span>' + esc(meta.join(' | ')) + '</span>' +
        (m.who === 'bot' && m.speakText ? '<button class="btn sm ghost" style="padding:1px 7px;font-size:11.5px" data-act="replay" data-mid="' + m.id + '">Speak</button>' : '') +
        '</div></div>';
      return html;
    }).join('');
    feed.scrollTop = feed.scrollHeight;
  }
  /* ==================== Setup & Dependencies Modal ==================== */
  function openSetupModal() {
    var cfg = ST.cfg || {};
    var deps = (cfg.dependencies || []).map(function (d) {
      return '<div class="dep-item"><b>' + esc(d.key) + '</b> <span class="pill">' + esc(d.status) + '</span>' +
        '<div style="font-size:12px;color:var(--text-2);margin-top:3px">' + esc(d.notes) + '</div></div>';
    }).join('') || '<div style="font-size:12.5px;color:var(--text-3)">Connect to load live dependency rows from your Config sheet.</div>';
    var isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
    var isStandalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
    $('modalBody').innerHTML =
      '<h3>Voice App Connection &amp; Dependencies</h3>' +
      '<p>This installable PWA runs top-level so 1-tap browser microphone access works natively, while connecting securely to your authenticated Project Tracker Apps Script bridge.</p>' +
      '<div class="row" style="margin-bottom:12px">' +
        '<span class="pill ' + (ST.connected ? 'ok' : 'err') + '">' + (ST.connected ? 'Bridge Connected' : 'Not Connected') + '</span>' +
        '<span class="pill ' + (window.isSecureContext ? 'ok' : 'warn') + '">' + (window.isSecureContext ? 'Secure Context (Mic Ready)' : 'Insecure Origin (Needs HTTPS / localhost)') + '</span>' +
        '<span class="pill ' + (hasSpeechRec() ? 'ok' : 'warn') + '">SpeechRecognition: ' + (hasSpeechRec() ? 'Available' : 'Unavailable') + '</span>' +
      '</div>' +
      '<div class="field"><label>This App Origin (must be listed in VOICE_PWA_ORIGINS in Config)</label>' +
        '<div class="row"><input id="curOrigin" readonly value="' + esc(window.location.origin) + '" style="flex:1">' +
        '<button class="btn sm" data-act="copyOrigin">Copy</button></div></div>' +
      '<div class="field"><label>Project Tracker Web App URL</label>' +
        '<input id="webAppInput" value="' + esc(ST.webAppUrl) + '" placeholder="https://script.google.com/.../exec"></div>' +
      '<div class="row" style="margin-bottom:14px">' +
        '<button class="btn sm primary" data-act="saveUrl">Save &amp; Reconnect</button>' +
        '<button class="btn sm" data-act="popupConnect">Connect via Popup</button>' +
        (cfg.sheetUrl ? '<a class="btn sm ghost" href="' + esc(cfg.sheetUrl) + '" target="_blank" rel="noopener">Open Config Sheet</a>' : '') +
      '</div>' +
      (isIOS && !isStandalone ? '<div class="dep-item"><b>Install on iPhone / iPad:</b> Tap the Safari <b>Share</b> button, then choose <b>Add to Home Screen</b>.</div>' : '') +
      '<h3 style="margin-top:14px">Dependencies (from Config sheet)</h3>' +
      deps +
      '<div class="row" style="margin-top:14px"><span class="grow"></span><button class="btn sm" data-act="closeModal">Close</button></div>';
    $('modalBg').classList.add('show');
  }
  function closeModal() { $('modalBg').classList.remove('show'); }
  function autoResizeInput() {
    var el = $('cmdInput');
    el.style.height = 'auto';
    el.style.height = Math.min(96, el.scrollHeight) + 'px';
  }
  /* ==================== PWA Install & Service Worker ==================== */
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    ST.deferredInstall = e;
    $('installBtn').style.display = 'inline-flex';
  });
  window.addEventListener('appinstalled', function () {
    ST.deferredInstall = null;
    $('installBtn').style.display = 'none';
  });
  function registerSW() {
    if ('serviceWorker' in navigator && window.isSecureContext) {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }
  }
  /* ==================== Event Wiring ==================== */
  function bindEvents() {
    $('orbBtn').addEventListener('click', startListening);
    $('sendBtn').addEventListener('click', function () { submitCommand($('cmdInput').value, 'typed'); });
    $('audioBtn').addEventListener('click', function () { $('audioInput').value = ''; $('audioInput').click(); });
    $('audioInput').addEventListener('change', function (e) { if (e.target.files && e.target.files[0]) handleAudioUpload(e.target.files[0]); });
    $('projSelect').addEventListener('change', function (e) {
      ST.projectKey = e.target.value;
      PREFS.projectKey = ST.projectKey;
      savePrefs();
      if (!ST.messages.length) renderFeed();
    });
    $('ttsBtn').addEventListener('click', function () {
      ST.ttsOn = !ST.ttsOn;
      PREFS.ttsOn = ST.ttsOn;
      savePrefs();
      if (!ST.ttsOn) stopSpeaking();
      renderTopControls();
    });
    $('handsFreeBtn').addEventListener('click', function () {
      ST.handsFree = !ST.handsFree;
      PREFS.handsFree = ST.handsFree;
      savePrefs();
      renderTopControls();
    });
    $('themeBtn').addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      PREFS.theme = next;
      savePrefs();
      applyTheme(next);
    });
    $('clearBtn').addEventListener('click', function () {
      ST.messages = [];
      ST.pendingPlan = null;
      ST.pendingDraft = null;
      stopSpeaking();
      renderFeed();
      updateStatus();
    });
    $('connBtn').addEventListener('click', openSetupModal);
    $('setupBtn').addEventListener('click', openSetupModal);
    $('openSetupBarBtn').addEventListener('click', openSetupModal);
    $('popupConnBtn').addEventListener('click', connectPopup);
    $('retryConnBtn').addEventListener('click', connectIframe);
    $('installBtn').addEventListener('click', async function () {
      if (ST.deferredInstall) {
        ST.deferredInstall.prompt();
        try { await ST.deferredInstall.userChoice; } catch (e) {}
        ST.deferredInstall = null;
        $('installBtn').style.display = 'none';
      } else {
        openSetupModal();
      }
    });
    $('cmdInput').addEventListener('input', autoResizeInput);
    $('cmdInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        submitCommand($('cmdInput').value, 'typed');
      }
    });
    document.addEventListener('keydown', function (e) {
      var tag = (e.target.tagName || '').toUpperCase();
      if (e.key === 'Escape') { closeModal(); return; }
      if (e.code === 'Space' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && !$('modalBg').classList.contains('show')) {
        e.preventDefault();
        startListening();
      }
    });
    $('feed').addEventListener('click', function (e) {
      var el = e.target.closest('[data-act]');
      if (!el) return;
      var act = el.dataset.act;
      if (act === 'confirm') confirmPlan();
      else if (act === 'cancel') cancelPending();
      else if (act === 'replay') {
        var id = Number(el.dataset.mid);
        var hit = ST.messages.filter(function (m) { return m.id === id; })[0];
        if (hit && hit.speakText) {
          var prev = ST.ttsOn; ST.ttsOn = true; speak(hit.speakText, function () { ST.ttsOn = prev; });
        }
      } else if (act === 'chip') {
        var chip = ($('feed')._chips || [])[Number(el.dataset.idx)];
        if (chip && chip.q) submitCommand(chip.q, 'prompt');
      }
    });
    $('statusTxt').addEventListener('click', function (e) {
      if (e.target && e.target.id === 'stopSpkLink') { e.preventDefault(); stopSpeaking(); }
    });
    $('modalBg').addEventListener('click', function (e) {
      if (e.target === $('modalBg')) { closeModal(); return; }
      var el = e.target.closest('[data-act]');
      if (!el) return;
      var act = el.dataset.act;
      if (act === 'closeModal') closeModal();
      else if (act === 'copyOrigin') {
        try { navigator.clipboard.writeText(window.location.origin); el.textContent = 'Copied!'; } catch (err) {}
      } else if (act === 'saveUrl') {
        var u = $('webAppInput').value.trim();
        if (u) { ST.webAppUrl = u; PREFS.webAppUrl = u; savePrefs(); }
        closeModal();
        connectIframe();
      } else if (act === 'popupConnect') {
        closeModal();
        connectPopup();
      }
    });
  }
  /* ==================== Boot ==================== */
  function init() {
    applyTheme(PREFS.theme);
    renderTopControls();
    renderFeed();
    bindEvents();
    registerSW();
    // Show Install button on iOS Safari when not already installed
    var isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
    var isStandalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
    if (isIOS && !isStandalone) $('installBtn').style.display = 'inline-flex';
    connectIframe();
  }
  init();
})();
