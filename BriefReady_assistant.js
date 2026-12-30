/* BriefReady assistant: a help panel that stays on screen while you scroll.
   It answers questions about using BriefReady with fixed help text. It does not
   send anything to the AI service. */
(function () {
  'use strict';
  var fab = document.getElementById('aiFab');
  var panel = document.getElementById('aiPanel');
  var log = document.getElementById('aiLog');
  var input = document.getElementById('aiInput');
  if (!fab || !panel || !log || !input) return;

  var aiOn = false;
  fetch('/api/health').then(function (r) { return r.json(); }).then(function (h) { aiOn = !!h.ai; }).catch(function () {});

  var TOPICS = [
    { keys: ['start', 'begin', 'how', 'use', 'work', 'step'], a: 'Paste the client message into Step 1, or click Load example. Then press Analyse request. Results appear in Step 2.' },
    { keys: ['confirmed', 'confirm'], a: 'Confirmed means the client said it clearly. The client\u2019s exact words are shown under each item.' },
    { keys: ['unclear', 'vague'], a: 'Unclear means the client mentioned it, but the wording is vague, such as "modern" or "ASAP". Check it before you quote.' },
    { keys: ['missing', 'decision', 'forgot'], a: 'Missing means the client did not say it at all, such as a deadline or a payment provider. Ask them before you start.' },
    { keys: ['brief', 'draft'], a: 'The draft brief uses only confirmed items. Anything unknown says "To be confirmed". You can edit every field.' },
    { keys: ['checklist', 'check list'], a: 'The checklist lists the decisions to settle with the client. Tick items off as you go, and add your own.' },
    { keys: ['question', 'ask', 'send'], a: 'Questions to send are sorted by priority. Edit them, change the priority, or add your own, then copy them.' },
    { keys: ['copy', 'clipboard'], a: 'Use Copy brief, Copy checklist, Copy questions, or Copy everything. A short reminder appears before your first copy.' },
    { keys: ['privacy', 'save', 'store', 'safe', 'data'], a: 'Requests are not saved. Refreshing the page clears everything. In AI mode, the text is sent to the AI provider to be analysed.' },
    { keys: ['ai', 'model', 'artificial'], a: aiOn ? 'AI analysis is on. The server sends your text to the AI model, then checks every quote against your original text.' : 'AI analysis is off, so results come from simple rules. Set an AI key on the server to turn it on.' },
    { keys: ['error', 'wrong', 'fail', 'problem'], a: 'If something fails, your text stays on the page. Click Retry, or Edit input. If the problem continues, check that the server is running.' },
    { keys: ['example', 'sample', 'demo'], a: 'Load example fills the box with a sample client request, so you can see how the results look.' }
  ];
  var FALLBACK = 'I can help with: starting an analysis, reading the results, the brief, the checklist, questions, copying, privacy, AI mode, and errors. Try asking one of these.';

  function answerFor(q) {
    var t = q.toLowerCase();
    var best = null, score = 0;
    TOPICS.forEach(function (x) {
      var s = 0;
      x.keys.forEach(function (k) { if (t.indexOf(k) !== -1) s++; });
      if (s > score) { score = s; best = x; }
    });
    return best ? best.a : FALLBACK;
  }

  function addMsg(text, who) {
    var m = document.createElement('div');
    m.className = 'ai-msg ' + (who === 'me' ? 'me' : 'bot');
    m.textContent = text;
    log.appendChild(m);
    log.scrollTop = log.scrollHeight;
  }

  function ask(q) {
    q = (q || '').trim();
    if (!q) return;
    addMsg(q, 'me');
    setTimeout(function () { addMsg(answerFor(q), 'bot'); }, 250);
    input.value = '';
  }

  function openPanel() {
    panel.hidden = false;
    fab.setAttribute('aria-expanded', 'true');
    if (!log.children.length) addMsg('Hi. I can explain how BriefReady works. What would you like to know?', 'bot');
    input.focus();
  }
  function closePanel() {
    panel.hidden = true;
    fab.setAttribute('aria-expanded', 'false');
    fab.focus();
  }

  fab.addEventListener('click', function () { panel.hidden ? openPanel() : closePanel(); });
  document.getElementById('aiClose').addEventListener('click', closePanel);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) closePanel(); });
  document.getElementById('aiSend').addEventListener('click', function () { ask(input.value); });
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); ask(input.value); } });
  document.querySelectorAll('[data-ai-q]').forEach(function (b) {
    b.addEventListener('click', function () { ask(b.getAttribute('data-ai-q')); });
  });
})();