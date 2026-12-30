/*
  Evidence checking. Two separate questions:
    1. locateQuote:  does this quote really appear in the client's request?
    2. checkSupport: does the sentence it came from actually back the claim?
  Both are rule-based. They do not understand meaning, so when in doubt they say no.
*/
'use strict';

const MAX_FUZZY_CHARS = 300;

// Words that carry no claim of their own.
const STOP = new Set(('a an the and or of for to in on at by with from my our your their his her its this that these those ' +
  'i we you he she they it is are be been am was were will would should shall can could must has have had do does did ' +
  'need needs needed want wants wanted require requires required client customer please also some any all new ' +
  'include includes included including provide build create make add support able there as so if me us them ' +
  'functionality feature features capability section system integration').split(' '));

const NUMBER_WORDS = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10' };
const NEGATION = new Set(['not', 'no', 'never', 'without', 'dont', 'doesnt', 'didnt', 'wont', 'cannot', 'cant', 'isnt', 'arent', 'neither', 'nor', 'exclude', 'excluding', 'skip', 'avoid', 'remove', 'drop']);
const NOT_REALLY_NEGATION = /\b(no later than|no more than|no less than|not only|don['’]t forget|do not forget|no problem|no worries)\b/gi;
const HEDGE = /\b(maybe|might|perhaps|possibly|probably|optional(ly)?|considering|thinking (about|of)|not sure|unsure|undecided|if possible|at some point|later on|later|nice to have|could (add|have|include|be)|do we need|should we)\b|(?<!\d(st|nd|rd|th)?\s)\bmay\b(?!\s*\d)/i;

function tokenise(s) {
  const out = [];
  const re = /\p{N}+(?:[.,]\p{N}+)*|[\p{L}\p{M}\p{N}]+(?:['’\-][\p{L}\p{M}\p{N}]+)*/gu;
  let m;
  while ((m = re.exec(s))) {
    let t = m[0].normalize('NFKC').toLowerCase().replace(/['’\-]/g, '');
    if (/^\d/.test(t)) t = t.replace(/,/g, '');
    out.push({ t: NUMBER_WORDS[t] || t, start: m.index, end: m.index + m[0].length });
  }
  return out;
}
function stem(w) {
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}
const contentWords = tokens => tokens.map(x => x.t).filter(t => !STOP.has(t) && !NEGATION.has(t) && (t.length > 1 || /\d/.test(t))).map(stem);
function semanticWords(text) {
  const normalized = text.toLowerCase()
    .replace(/\bsign\s+in\b/g, 'login')
    .replace(/\blog\s+in\b/g, 'login')
    .replace(/\bpay\s+online\b/g, 'online payment')
    .replace(/\bapproves?\b/g, 'approval')
    .replace(/\bapproved\b/g, 'approval')
    .replace(/\bquickly\b/g, 'fast')
    .replace(/\bquick\b/g, 'fast')
    .replace(/\bscreen readers?\b/g, 'screenreader')
    .replace(/\baccessibility\b/g, 'screenreader');

  return contentWords(tokenise(normalized));
}
const numbersIn = tokens => tokens.map(x => x.t).filter(t => /\d/.test(t)).sort().join('|');
const negationsIn = tokens => tokens.filter(x => NEGATION.has(x.t)).length;

function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

// Returns { start, end, text, score } with the client's own wording, or null.
function locateQuote(original, quote, minSimilarity) {
  if (typeof quote !== 'string') return null;
  const q = tokenise(quote), o = tokenise(original);
  if (!contentWords(q).length) return null;
  const span = (i, len, score) => ({ start: o[i].start, end: o[i + len - 1].end, text: original.slice(o[i].start, o[i + len - 1].end), score });

  for (let i = 0; i + q.length <= o.length; i++) {
    if (q.every((x, k) => x.t === o[i + k].t)) return span(i, q.length, 1);
  }

  // Near match: small typos only. Numbers and negations must be identical.
  const target = q.map(x => x.t).join(' ');
  if (q.length < 3 || target.length > MAX_FUZZY_CHARS) return null;
  const wanted = new Set(q.map(x => x.t));
  let best = null;
  for (let len = Math.max(1, q.length - 2); len <= q.length + 2; len++) {
    for (let i = 0; i + len <= o.length; i++) {
      const win = o.slice(i, i + len);
      if (win.filter(x => wanted.has(x.t)).length < q.length * 0.5) continue;
      if (numbersIn(win) !== numbersIn(q) || negationsIn(win) !== negationsIn(q)) continue;
      const cand = win.map(x => x.t).join(' ');
      const score = 1 - editDistance(target, cand) / Math.max(target.length, cand.length);
      if (score >= minSimilarity && (!best || score > best.score)) best = span(i, len, score);
    }
  }
  return best;
}

// Clauses, split at sentence ends and at words that reverse direction ("a login but no blog").
function clauses(original) {
  const out = [];
  const re = /[.!?;]+(?=\s|$)|\n+|\b(?:but|however|although|though|except)\b/gi;
  let from = 0, m;
  while ((m = re.exec(original))) {
    out.push({ start: from, end: m.index });
    from = m.index + m[0].length;
  }
  out.push({ start: from, end: original.length });
  return out.map(c => ({ start: c.start, end: c.end, text: original.slice(c.start, c.end) })).filter(c => c.text.trim());
}

const hasNegation = s => negationsIn(tokenise(s.replace(NOT_REALLY_NEGATION, ' '))) > 0;

// Returns null when the claim is supported, otherwise a note for the person.

function checkSupport(original, claim, located) {
  const around = clauses(original).filter(
    c => c.start < located.end && c.end > located.start
  );

  const claimWords = [
  ...new Set(semanticWords(claim))
];

  if (!claimWords.length) {
    return 'The statement is too general to check against the request.';
  }

  const have = new Set(
  semanticWords(around.map(c => c.text).join(' '))
);

  // Allow reasonable paraphrases, but retain a minimum
  // evidence-overlap requirement.
 if (claimWords.some(w => !have.has(w))) {
  return 'The quote does not clearly say all of this. Check the wording with the client.';
}
  const contextText = around.map(c => c.text).join(' ');

  // Historical references are not current requirements.
  if (/\b(used to|formerly|previously|in the past|once had)\b/i.test(contextText)) {
    return 'This appears to describe a past feature, not a current requirement.';
  }

  // A feature belonging to another person or business is not the client's requirement.
  if (/\b(my|our|their|his|her)\s+(competitor|friend|client|customer|supplier|vendor)\b/i.test(contextText)) {
    return 'This feature appears to belong to a third party. Confirm whether the client wants it.';
  }

  // Negative opinions indicate that the feature may not be wanted.
  if (/\b(overkill|waste of money|unnecessary|not worth it|too expensive)\b/i.test(contextText)) {
    return 'The client expresses a negative opinion about this feature. Confirm before treating it as a requirement.';
  }

  // A question is not automatically a request.
  if (/^\s*(?:should|do we need|does .* need|is .* necessary|would .* be useful)\b/i.test(original)) {
    return 'The client is asking a question, not clearly requesting this feature.';
  }

  const relevant = around.filter(c =>
    contentWords(tokenise(c.text)).some(w => claimWords.includes(w))
  );

  if (
    relevant.some(c => hasNegation(c.text)) !== hasNegation(claim)
  ) {
    return 'The request may be ruling this out. Check whether the client wants it.';
  }

  if (
    relevant.some(c => HEDGE.test(c.text.replace(NOT_REALLY_NEGATION, ' '))) &&
    !HEDGE.test(claim)
  ) {
    return 'The client sounds undecided about this. Ask them to confirm.';
  }

  return null;
}


module.exports = { locateQuote, checkSupport };