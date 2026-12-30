(function () {
  'use strict';
  var MAX = 5000;
  var SAMPLE = 'I need a modern e-commerce website for my clothing business. It should have product pages and payment functionality. I need it ASAP. Please make it user-friendly.';
  var TBC = 'To be confirmed';

  // Client-side messages (App Flow section 8)
  var ERRORS = {
    EMPTY_INPUT: { msg: 'Please paste a client request first.', action: 'edit' },
    INVALID_JSON: { msg: 'Something went wrong sending your request. Please try again.', action: 'retry' },
    INPUT_TOO_LONG: { msg: 'This request is too long. Shorten it and try again.', action: 'edit' },
    RATE_LIMITED: { msg: 'You have sent several requests in a row. Please wait a minute.', action: 'wait' },
    PROVIDER_ERROR: { msg: 'The analysis service had a problem. Your text is still here.', action: 'retry' },
    PROVIDER_TIMEOUT: { msg: 'The analysis is taking too long. Please try again.', action: 'retry' },
    INVALID_AI_OUTPUT: { msg: 'We could not produce a reliable analysis for this request. Try again or shorten the request.', action: 'retry' },
    INTERNAL_ERROR: { msg: 'Something went wrong on our side. Please try again. Your text is still here.', action: 'retry' },
    OFFLINE: { msg: 'You appear to be offline. Check your connection and try again.', action: 'retry' },
    UNREACHABLE: { msg: 'We could not reach the analysis service. Try again in a moment.', action: 'retry' }
  };

  var S = { result: null, brief: null, checklist: [], questions: [], edited: false, analysing: false, controller: null, lastText: '', reminderOff: false, copiedOnce: false, lastError: null, retryTimer: null, rateSecs: 0 };

  function $(id) { return document.getElementById(id); }
  function el(tag, props, kids) {
    var n = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      if (k === 'className') n.className = props[k];
      else if (k === 'text') n.textContent = props[k];
      else if (k.indexOf('on') === 0) n.addEventListener(k.slice(2), props[k]);
      else n.setAttribute(k, props[k]);
    });
    (kids || []).forEach(function (c) { if (c == null) return; n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }
  function setErr(msg) { $('inputError').textContent = msg || ''; }

  // ---------- Clay character reactions ----------
  var MOUTH = {
    idle: 'M80,132 Q100,146 120,132',
    think: 'M94,138 Q100,132 106,138',
    happy: 'M66,124 Q100,166 134,124',
    curious: 'M84,138 Q100,144 118,128',
    worried: 'M78,144 Q100,128 122,144',
    flat: 'M82,138 L118,138'
  };
  function buddy(mood, text) {
    var b = $('buddy'); if (!b) return;
    b.setAttribute('data-mood', mood);
    $('mouth').setAttribute('d', MOUTH[mood] || MOUTH.idle);
    $('bubble').textContent = text;
  }

  // ---------- Input ----------
  var req = $('req');
  function refresh() {
    var len = req.value.length;
    $('counter').textContent = len.toLocaleString('en-US') + ' / ' + MAX.toLocaleString('en-US') + (len >= MAX ? ' (limit reached)' : '');
    $('counter').classList.toggle('warn', len >= MAX * 0.9);
    $('analyseBtn').disabled = S.analysing || req.value.trim().length === 0;
  }

  // ---------- Analyse ----------
  function clientValidate(text) {
    if (!text.trim()) return 'Please paste a client request to begin.';
    if (text.length > MAX) return 'This request is too long. Shorten it to ' + MAX.toLocaleString('en-US') + ' characters.';
    return '';
  }
  function showProgress(on) { $('progress').classList.toggle('hidden', !on); }

  // ---------- AI status (from /api/health) ----------
  S.ai = false; S.model = null;
  function setAiBadge(h) {
    var b = $('aiBadge');
    if (!h) { b.textContent = 'Analysis service unavailable'; b.className = 'ai-pill ai-off'; return; }
    S.ai = !!h.ai; S.model = h.model || null;
    $('analyseBtn').textContent = S.ai ? 'Analyse with AI' : 'Analyse request';
    if (S.ai) { b.textContent = 'AI analysis on \u00B7 ' + S.model; b.className = 'ai-pill ai-on'; }
    else { b.textContent = 'Rules preview \u00B7 AI off'; b.className = 'ai-pill ai-off'; }
  }
  function setProgressText(t) { $('progressText').textContent = t; }

  function analyse() {
    if (S.analysing) return;
    var text = req.value;
    var err = clientValidate(text);
    if (err) { setErr(err); req.focus(); return; }
    if (S.result && S.edited && !confirm('Replace your edits with a new analysis?')) return;

    S.analysing = true; setErr(''); refresh();
    buddy('think', 'Reading every sentence. This takes a moment.');
    $('emptyState').classList.add('hidden'); $('errorState').classList.add('hidden');
    showProgress(true); setProgressText(S.ai ? 'Analysing with AI. This can take up to 30 seconds.' : 'Analysing your request\u2026');
    S.controller = new AbortController();
    var t10 = setTimeout(function () { setProgressText('Still working. This can take up to 30 seconds.'); }, 10000);
    var t30 = setTimeout(function () { setProgressText('This is taking longer than usual. You can cancel and try again.'); }, 30000);

    fetch('/api/analyze', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestText: text }), signal: S.controller.signal
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (data) {
        if (!r.ok) {
          var code = data && data.error && data.error.code ? data.error.code : 'INTERNAL_ERROR';
          var e = new Error(code); e.code = code; e.retryAfter = Number(r.headers.get('Retry-After') || 0);
          throw e;
        }
        return data;
      });
    }).then(function (data) {
      data.requirements.forEach(function (x) { x.originalStatus = x.status; });
      S.result = data; S.edited = false; S.lastText = text;
      S.brief = JSON.parse(JSON.stringify(data.brief));
      S.checklist = data.checklist.map(function (c) { return Object.assign({}, c); });
      S.questions = data.questions.map(function (q) { return Object.assign({}, q); });
      renderAll();
      $('res-title').focus();
    }).catch(function (e) {
      if (e && e.name === 'AbortError') { setErr('Analysis cancelled. Your text is still here.'); return; }
      var code = e && e.code ? e.code : (navigator.onLine === false ? 'OFFLINE' : 'UNREACHABLE');
      showError(code, e && e.retryAfter);
    }).then(function () {
      clearTimeout(t10); clearTimeout(t30);
      S.analysing = false; S.controller = null; showProgress(false); refresh();
    });
  }

  function showError(code, retryAfter) {
    var info = ERRORS[code] || ERRORS.INTERNAL_ERROR;
    S.lastError = code;
    buddy('flat', info.msg);
    $('results').classList.add('hidden');
    $('emptyState').classList.add('hidden');
    $('errorMsg').textContent = info.msg;
    var retry = $('retryBtn');
    retry.disabled = false; retry.textContent = 'Retry';
    if (code === 'EMPTY_INPUT' || code === 'INPUT_TOO_LONG') { retry.classList.add('hidden'); }
    else { retry.classList.remove('hidden'); }
    if (code === 'RATE_LIMITED' && retryAfter > 0) {
      S.rateSecs = retryAfter; retry.disabled = true;
      clearInterval(S.retryTimer);
      S.retryTimer = setInterval(function () {
        S.rateSecs -= 1;
        if (S.rateSecs <= 0) { clearInterval(S.retryTimer); retry.disabled = false; retry.textContent = 'Retry'; }
        else retry.textContent = 'Retry in ' + S.rateSecs + 's';
      }, 1000);
      retry.textContent = 'Retry in ' + S.rateSecs + 's';
    }
    $('errorState').classList.remove('hidden');
    $('errorMsg').setAttribute('tabindex', '-1');
    $('errorMsg').focus();
  }

  // ---------- Rendering results ----------
  function renderAll() {
    var r = S.result;
    $('errorState').classList.add('hidden');
    $('emptyState').classList.add('hidden');
    $('results').classList.remove('hidden');

    var en = $('engineNote');
    if (r.engine && r.engine.indexOf('ai:') === 0) {
      en.innerHTML = ''; en.classList.remove('hidden');
      en.appendChild(el('strong', { text: 'Analysed by AI (' + r.engine.slice(3) + '). ', style: 'font-weight:700' }));
      en.appendChild(document.createTextNode('AI can miss details or misread text. Check every item against the original before you share it.'));
    } else {
      en.innerHTML = ''; en.classList.remove('hidden');
      en.appendChild(el('strong', { text: 'Rules preview. ', style: 'font-weight:700' }));
      en.appendChild(document.createTextNode('This used simple visible rules, not AI. Check every item against the original text.'));
    }
    var w = $('warnings');
    if (r.warnings && r.warnings.length) {
      w.innerHTML = ''; w.classList.remove('hidden');
      w.appendChild(el('strong', { text: 'Check these notes: ', style: 'font-weight:700' }));
      w.appendChild(document.createTextNode(r.warnings.join(' ')));
    } else w.classList.add('hidden');

    var conf = r.requirements.filter(function (x) { return x.status === 'Confirmed'; }).length;
    var unc = r.requirements.filter(function (x) { return x.status === 'Unclear'; }).length;
    $('sumC').textContent = conf; $('sumU').textContent = unc; $('sumM').textContent = r.missingDecisions.length;
    $('n-req').textContent = r.requirements.length + r.missingDecisions.length;
    $('n-check').textContent = S.checklist.length;
    $('n-ques').textContent = S.questions.length;
    renderRequirements(); renderBrief(); renderChecklist(); renderQuestions();
    var miss = r.missingDecisions.length, unc2 = r.requirements.filter(function (x) { return x.status === 'Unclear'; }).length, conf2 = r.requirements.filter(function (x) { return x.status === 'Confirmed'; }).length;
    if (miss >= 3) buddy('worried', miss + ' decisions are missing. Ask the client about these first.');
    else if (unc2 > 0) buddy('curious', unc2 + ' word' + (unc2 > 1 ? 's' : '') + ' need a second look. Open each one and check it.');
    else if (conf2 > 0) buddy('happy', 'Nice. Most of this is clear. Check the open decisions next.');
    else buddy('idle', 'Nothing clear yet. Try a longer request with more detail.');
    if (r.requirements.length + r.missingDecisions.length === 0) {
      $('p-req').innerHTML = '';
      $('p-req').appendChild(el('p', { className: 'ws-empty', text: 'Nothing clear was found. Try a longer request with the deliverables and features written out.' }));
    }
  }

  function chipFor(status) {
    var cls = status === 'Confirmed' ? 'conf' : status === 'Unclear' ? 'unc' : 'mis';
    var icon = status === 'Confirmed' ? '\u2713 ' : status === 'Unclear' ? '? ' : '\u25CB ';
    return el('span', { className: 'chip ' + cls, text: icon + status });
  }
  function orbFor(status) {
    return el('span', { className: 'orb ' + (status === 'Confirmed' ? 'conf' : status === 'Unclear' ? 'unc' : 'mis'), 'aria-hidden': 'true' });
  }
  function quoteNode(text, term, status) {
    var q = el('div', { className: 'quote' });
    var open = document.createTextNode('\u201C'), close = document.createTextNode('\u201D');
    q.appendChild(open);
    var i = term ? text.toLowerCase().indexOf(term.toLowerCase()) : -1;
    if (i >= 0) {
      q.appendChild(document.createTextNode(text.slice(0, i)));
      q.appendChild(el('mark', { className: 'v', text: text.slice(i, i + term.length) }));
      q.appendChild(document.createTextNode(text.slice(i + term.length)));
    } else q.appendChild(document.createTextNode(text));
    q.appendChild(close);
    return q;
  }

  function renderRequirements() {
    var box = $('p-req'); box.innerHTML = '';
    S.result.requirements.forEach(function (req, idx) {
      var card = el('article', { className: 'item pop' });
      card.style.setProperty('--i', idx);
      card.appendChild(orbFor(req.status));
      var body = el('div');
      var top = el('div', { className: 'top' }, [el('span', { className: 'cat', text: req.category.replace(/^./, function (c) { return c.toUpperCase(); }) }), chipFor(req.status)]);
      body.appendChild(top);
      body.appendChild(el('h3', { text: req.text.replace(/^./, function (c) { return c.toUpperCase(); }) }));
      if (req.evidence) body.appendChild(quoteNode(req.evidence, req.status === 'Unclear' ? req.text : null, req.status));
      if (req.uncertainty) body.appendChild(el('p', { className: 'note', text: req.uncertainty }));
      if (req.evidence && !req.evidenceVerified && req.uncertainty && req.uncertainty.indexOf('could not be matched') === -1) body.appendChild(el('p', { className: 'unverified', text: 'This quote could not be matched exactly. Check it against the original text.' }));
      var sel = el('select', { className: 'sel', 'aria-label': 'Status for ' + req.text });
      ['Confirmed', 'Unclear', 'Missing'].forEach(function (s) { var o = el('option', { value: s, text: s }); if (s === req.status) o.selected = true; sel.appendChild(o); });
      sel.addEventListener('change', function () {
        var prev = req.status;
        req.status = sel.value; S.edited = true;
        if (req.status === 'Confirmed' && !req.evidence) {
          toast('No source phrase in the client\u2019s text. Confirm this with the client before sharing.');
        }
        if (req.status !== prev) renderRequirements();
      });
      body.appendChild(el('div', { className: 'status-row' }, [
        el('span', { className: 'muted', text: 'Status:' }), sel,
        el('span', { className: 'muted', style: 'font-size:13px', text: 'Originally: ' + req.originalStatus })
      ]));
      card.appendChild(body);
      box.appendChild(card);
    });
    S.result.missingDecisions.forEach(function (m) {
      var card = el('article', { className: 'item' });
      card.appendChild(orbFor('Missing'));
      card.appendChild(el('div', null, [
        el('div', { className: 'top' }, [el('span', { className: 'cat', text: 'Decision \u00B7 ' + m.priority }), chipFor('Missing')]),
        el('h3', { text: m.topic }),
        el('p', { className: 'note', text: m.whyItMatters })
      ]));
      box.appendChild(card);
    });
    renderCounts();
  }
  function renderCounts() {
    var r = S.result;
    $('sumC').textContent = r.requirements.filter(function (x) { return x.status === 'Confirmed'; }).length;
    $('sumU').textContent = r.requirements.filter(function (x) { return x.status === 'Unclear'; }).length;
    $('sumM').textContent = r.requirements.filter(function (x) { return x.status === 'Missing'; }).length + r.missingDecisions.length;
  }

  function fieldRow(label, key, value, isList) {
    var shown = isList ? (value.length ? value.join(', ') : TBC) : value;
    var inp = el('input', { className: 'txt', value: shown, 'aria-label': label });
    if (shown === TBC) inp.classList.add('tbc');
    var orig = shown;
    var mark = el('span', { className: 'edited hidden', text: 'Edited' });
    inp.addEventListener('focus', function () { orig = inp.value; });
    inp.addEventListener('input', function () {
      S.edited = true; mark.classList.remove('hidden');
      S.brief[key] = isList ? inp.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean) : inp.value;
    });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Escape') { inp.value = orig; inp.dispatchEvent(new Event('input')); inp.blur(); } });
    return el('div', { className: 'field' }, [el('label', null, [document.createTextNode(label), mark]), inp]);
  }
  function renderBrief() {
    var b = S.brief, box = $('p-brief'); box.innerHTML = '';
    box.appendChild(fieldRow('Objective', 'objective', b.objective, false));
    box.appendChild(fieldRow('Deliverables', 'deliverables', b.deliverables, true));
    box.appendChild(fieldRow('Pages', 'pages', b.pages, true));
    box.appendChild(fieldRow('Features', 'features', b.features, true));
    box.appendChild(fieldRow('Deadline', 'deadline', b.deadline, false));
    box.appendChild(fieldRow('Content owner', 'contentOwner', b.contentOwner, false));
    box.appendChild(el('p', { className: 'muted', style: 'font-size:14px;margin-top:6px', text: 'Draft. Check every field before you share it with the client.' }));
  }

  function renderChecklist() {
    var box = $('p-check'); box.innerHTML = '';
    S.checklist.forEach(function (c, i) {
      var cb = el('input', { type: 'checkbox', 'aria-label': 'Done: ' + c.item });
      cb.checked = !!c.done;
      cb.addEventListener('change', function () { c.done = cb.checked; S.edited = true; });
      var txt = el('input', { className: 'txt', value: c.item, 'aria-label': 'Checklist item' });
      txt.addEventListener('input', function () { c.item = txt.value; S.edited = true; });
      var del = el('button', { className: 'btn ghost small', type: 'button', text: 'Delete', onclick: function () { S.checklist.splice(i, 1); S.edited = true; renderChecklist(); $('n-check').textContent = S.checklist.length; } });
      box.appendChild(el('div', { className: 'check' }, [cb, txt, del]));
    });
    var add = el('input', { className: 'txt', placeholder: 'Add a checklist item', 'aria-label': 'New checklist item' });
    var addBtn = el('button', { className: 'btn small', type: 'button', text: 'Add item', onclick: function () {
      if (!add.value.trim()) return;
      S.checklist.push({ id: 'C' + (S.checklist.length + 1), item: add.value.trim(), sourceId: '', done: false });
      S.edited = true; renderChecklist(); $('n-check').textContent = S.checklist.length;
    } });
    box.appendChild(el('div', { className: 'row-line', style: 'margin-top:14px' }, [add, addBtn]));
  }

  function renderQuestions() {
    var box = $('p-ques'); box.innerHTML = '';
    S.questions.forEach(function (q, i) {
      var ta = el('textarea', { className: 'txt', rows: '2', 'aria-label': 'Question ' + (i + 1) });
      ta.value = q.question;
      ta.addEventListener('input', function () { q.question = ta.value; S.edited = true; });
      var sel = el('select', { className: 'sel', 'aria-label': 'Priority' });
      ['high', 'medium', 'low'].forEach(function (p) { var o = el('option', { value: p, text: p.charAt(0).toUpperCase() + p.slice(1) }); if (p === q.priority) o.selected = true; sel.appendChild(o); });
      sel.addEventListener('change', function () { q.priority = sel.value; S.edited = true; renderQuestions(); });
      var del = el('button', { className: 'btn ghost small', type: 'button', text: 'Delete', onclick: function () { S.questions.splice(i, 1); S.edited = true; renderQuestions(); $('n-ques').textContent = S.questions.length; } });
      var copy = el('button', { className: 'btn ghost small', type: 'button', text: 'Copy', onclick: function () { doCopy('one', q.question); } });
      box.appendChild(el('div', { className: 'q' }, [
        el('span', { className: 'prio ' + q.priority, text: q.priority.charAt(0).toUpperCase() + q.priority.slice(1) + (q.origin === 'missing' ? ' \u00B7 missing decision' : ' \u00B7 unclear wording') }),
        ta, el('div', { className: 'row-line', style: 'margin-top:10px' }, [sel, copy, del])
      ]));
    });
    var add = el('input', { className: 'txt', placeholder: 'Add your own question', 'aria-label': 'New question' });
    box.appendChild(el('div', { className: 'row-line' }, [add, el('button', { className: 'btn small', type: 'button', text: 'Add question', onclick: function () {
      if (!add.value.trim()) return;
      S.questions.push({ id: 'Q' + (S.questions.length + 1), question: add.value.trim(), priority: 'medium', relatedId: '', origin: 'missing' });
      S.edited = true; renderQuestions(); $('n-ques').textContent = S.questions.length;
    } })]));
    $('n-ques').textContent = S.questions.length;
  }

  // ---------- Copy (App Flow section 9.2 and 9.3) ----------
  function briefText() {
    var b = S.brief;
    return ['Objective: ' + b.objective,
      'Deliverables: ' + (b.deliverables.length ? b.deliverables.join(', ') : TBC),
      'Pages: ' + (b.pages.length ? b.pages.join(', ') : TBC),
      'Features: ' + (b.features.length ? b.features.join(', ') : TBC),
      'Deadline: ' + b.deadline,
      'Content owner: ' + b.contentOwner].join('\n');
  }
  function checklistText() { return S.checklist.map(function (c) { return (c.done ? '[x] ' : '[ ] ') + c.item; }).join('\n'); }
  function questionsText() { return S.questions.map(function (q) { return '- ' + q.question; }).join('\n'); }
  function textFor(kind) {
    if (kind === 'brief') return briefText();
    if (kind === 'check') return checklistText();
    if (kind === 'questions') return questionsText();
    return 'BRIEF\n' + briefText() + '\n\nCHECKLIST\n' + checklistText() + '\n\nQUESTIONS\n' + questionsText();
  }
  function doCopy(kind, text) {
    var go = function () {
      var value = text != null ? text : textFor(kind);
      var done = function () { toast('Copied'); buddy('happy', 'Copied. Review it once more before you send.'); };
      var fallback = function () {
        var ta = document.createElement('textarea'); ta.value = value; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
        ta.remove();
        toast(ok ? 'Copied' : 'Could not copy. Select the text and copy it manually.');
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(value).then(done, fallback);
      else fallback();
    };
    if (!S.copiedOnce && !S.reminderOff) {
      pendingCopy = go;
      $('reminder').showModal();
      return;
    }
    S.copiedOnce = true; go();
  }
  var pendingCopy = null;

  // ---------- Tabs ----------
  function selectTab(btn) {
    document.querySelectorAll('[role=tab]').forEach(function (t) { t.setAttribute('aria-selected', t === btn ? 'true' : 'false'); t.tabIndex = t === btn ? 0 : -1; });
    ['req', 'brief', 'check', 'ques'].forEach(function (k) { $('p-' + k).classList.toggle('hidden', k !== btn.dataset.tab); });
  }

  // ---------- Header/sample/clear ----------
  function loadSample() {
    if (req.value.trim() && req.value !== SAMPLE && !confirm('Replace your current text with the sample?')) return;
    req.value = SAMPLE; setErr(''); refresh(); req.focus();
    buddy('idle', 'Example loaded. Press Analyse when you are ready.');
  }
  function clearAll() {
    if ((req.value || S.result) && !confirm('Clear the request and results?')) return;
    req.value = ''; S.result = null; S.edited = false; setErr('');
    buddy('idle', 'Paste a request to begin.');
    $('results').classList.add('hidden'); $('errorState').classList.add('hidden'); $('emptyState').classList.remove('hidden');
    refresh(); req.focus();
  }

  // ---------- Wire up ----------
  req.addEventListener('input', function () {
    setErr('');
    if (S.result && req.value !== S.lastText) { $('results').classList.add('hidden'); $('emptyState').classList.remove('hidden'); }
    refresh();
  });
  req.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); analyse(); } });
  $('analyseBtn').addEventListener('click', analyse);
  $('cancelBtn').addEventListener('click', function () { if (S.controller) S.controller.abort(); buddy('idle', 'Cancelled. Your text is still here.'); });
  $('retryBtn').addEventListener('click', function () { if (S.lastError === 'RATE_LIMITED' && $('retryBtn').disabled) return; analyse(); });
  $('editBtn').addEventListener('click', function () { $('errorState').classList.add('hidden'); $('emptyState').classList.remove('hidden'); req.focus(); });
  $('sampleBtn').addEventListener('click', loadSample);
  $('clearBtn').addEventListener('click', clearAll);

  document.querySelectorAll('[role=tab]').forEach(function (t) {
    t.addEventListener('click', function () { selectTab(t); });
    t.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      var arr = Array.prototype.slice.call(document.querySelectorAll('[role=tab]'));
      var i = arr.indexOf(t);
      var next = arr[(i + (e.key === 'ArrowRight' ? 1 : arr.length - 1)) % arr.length];
      next.focus(); selectTab(next);
    });
  });
  document.querySelectorAll('[data-copy]').forEach(function (b) { b.addEventListener('click', function () { doCopy(b.dataset.copy); }); });

  document.querySelectorAll('[data-open]').forEach(function (b) {
    b.addEventListener('click', function (e) { e.preventDefault(); var d = $(b.dataset.open); if (d && d.showModal) d.showModal(); });
  });
  document.querySelectorAll('[data-close]').forEach(function (b) {
    b.addEventListener('click', function () { $(b.dataset.close).close(); });
  });
  $('remContinue').addEventListener('click', function () {
    if ($('remOff').checked) S.reminderOff = true;
    $('reminder').close();
    S.copiedOnce = true;
    if (pendingCopy) { var f = pendingCopy; pendingCopy = null; f(); }
  });
  $('reminder').addEventListener('close', function () { pendingCopy = null; });

  refresh();
  fetch('/api/health').then(function (r) { return r.json(); }).then(setAiBadge).catch(function () { setAiBadge(null); });
  buddy('idle', 'Paste a request and I will read it with you.');
})();