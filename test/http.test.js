'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const path = require('node:path');
const { spawn } = require('node:child_process');

const SERVER = path.join(__dirname, '..', 'BriefReady_Server.js');
const BASE_PORT = 20000 + (process.pid % 20000);
let fake, calls = 0, verifyCalls = 0, verifyInput = '';
const apps = [];

const good = { requirements: [{ category: 'deliverable', text: 'Website', status: 'Confirmed', evidence: 'a website', uncertainty: null }], missingDecisions: [] };
const reply = (text, extra) => Object.assign({ content: [{ type: 'text', text }], stop_reason: 'end_turn' }, extra);

function startFake() {
  fake = http.createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      const sent = JSON.parse(body);
      const u = sent.messages[0].content;
      const send = o => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (sent.system.startsWith('You verify')) {
        verifyCalls++;
        verifyInput = u;
        const verdicts = v => send(reply(JSON.stringify({ verdicts: v })));
        if (u.includes('V_500')) { res.writeHead(500); return res.end(); }
        if (u.includes('V_HANG')) return;
        if (u.includes('V_BAD')) return send(reply('looks fine to me'));
        if (u.includes('V_NO')) return verdicts([{ id: 'R1', verdict: 'not_supported' }]);
        if (u.includes('V_INVENT')) return verdicts([{ id: 'R1', verdict: 'supported', text: 'Blog', evidence: 'a blog' }, { id: 'R2', verdict: 'supported', text: 'Blog' }]);
        return verdicts([{ id: 'R1', verdict: 'supported' }]);
      }
      calls++;
      if (u.includes('CASE_ONLY_MISSING')) return send(reply(JSON.stringify({ requirements: [{ category: 'feature', text: 'Blog', status: 'Missing', evidence: null }], missingDecisions: [] })));
      if (u.includes('CASE_500')) { res.writeHead(500); return res.end(); }
      if (u.includes('CASE_HANG')) return;
      if (u.includes('CASE_SLOWBODY')) { res.writeHead(200); return res.write('{"content":'); }
      if (u.includes('CASE_NULL')) return send(null);
      if (u.includes('CASE_SHAPE')) return send({ content: {} });
      if (u.includes('CASE_BADJSON')) return send(reply('not json'));
      if (u.includes('CASE_CUT')) return send(reply('{"requirements":[', { stop_reason: 'max_tokens' }));
      if (u.includes('CASE_PREAMBLE')) return send(reply('Sure:\n' + JSON.stringify(good)));
      send(reply(JSON.stringify(good)));
    });
  });
  return new Promise(r => fake.listen(0, '127.0.0.1', r));
}
async function startApp(offset, env) {
  const port = BASE_PORT + offset;
  const child = spawn(process.execPath, [SERVER], { env: Object.assign({}, process.env, { PORT: String(port), LLM_PROVIDER: 'rules-preview' }, env) });
  const app = { child, url: 'http://127.0.0.1:' + port, port, log: '' };
  child.stdout.on('data', d => { app.log += d; });
  child.stderr.on('data', d => { app.log += d; });
  apps.push(app);
  for (let i = 0; i < 100; i++) {
    try { await fetch(app.url + '/api/health'); return app; } catch (e) { await new Promise(r => setTimeout(r, 50)); }
  }
  throw new Error('server did not start: ' + app.log);
}
const post = async (app, body, headers) => {
  const r = await fetch(app.url + '/api/analyze', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers), body: typeof body === 'string' ? body : JSON.stringify(body) });
  return { status: r.status, data: await r.json() };
};
const rawGet = (app, p) => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: app.port, path: p }, r => { r.resume(); res(r.statusCode); }).on('error', rej));

let rulesApp, aiApp;
test.before(async () => {
  await startFake();
  rulesApp = await startApp(0, { RATE_LIMIT_PER_MIN: '100' });
  aiApp = await startApp(1, { RATE_LIMIT_PER_MIN: '100', LLM_PROVIDER: 'anthropic', LLM_API_KEY: 'sk-test-secret', LLM_BASE_URL: 'http://127.0.0.1:' + fake.address().port, LLM_TIMEOUT_MS: '5000' });
});
test.after(() => { apps.forEach(a => a.child.kill()); fake.closeAllConnections(); fake.close(); });

test('a malformed URL does not crash the server', async () => {
  assert.strictEqual(await rawGet(rulesApp, '//'), 404);
  assert.strictEqual(await rawGet(rulesApp, '/api/health'), 200);
});
test('input validation errors', async () => {
  for (const [body, status, code] of [
    [{ requestText: '   ' }, 400, 'EMPTY_INPUT'], [{}, 400, 'EMPTY_INPUT'], ['{oops', 400, 'INVALID_JSON'], ['[]', 400, 'INVALID_JSON'],
    [{ requestText: 'x', extra: 1 }, 400, 'INVALID_JSON'], [{ requestText: 'a'.repeat(5001) }, 413, 'INPUT_TOO_LONG'],
    [{ requestText: 'a'.repeat(40000) }, 413, 'INPUT_TOO_LONG']]) {
    const r = await post(rulesApp, body);
    assert.deepStrictEqual([r.status, r.data.error.code], [status, code]);
  }
});
test('non-JSON content type is refused', async () => {
  assert.strictEqual((await post(rulesApp, { requestText: 'a website' }, { 'Content-Type': 'text/plain' })).status, 400);
  assert.strictEqual((await post(rulesApp, { requestText: 'a website' }, { 'Content-Type': 'application/json; charset=utf-8' })).status, 200);
});
test('rate limit returns 429; X-Forwarded-For is ignored unless TRUST_PROXY=1', async () => {
  const plain = await startApp(2, { RATE_LIMIT_PER_MIN: '2' });
  const proxied = await startApp(3, { RATE_LIMIT_PER_MIN: '1', TRUST_PROXY: '1' });
  const hit = (app, ip) => post(app, { requestText: 'a website' }, { 'X-Forwarded-For': ip }).then(r => r.status);
  assert.deepStrictEqual([await hit(plain, '1.1.1.1'), await hit(plain, '2.2.2.2'), await hit(plain, '3.3.3.3')], [200, 200, 429]);
  assert.deepStrictEqual([await hit(proxied, '1.1.1.1'), await hit(proxied, '2.2.2.2'), await hit(proxied, '9.9.9.9, 1.1.1.1')], [200, 200, 429]);
});
test('AI success, including JSON after a preamble', async () => {
  for (const t of ['I want a website.', 'CASE_PREAMBLE I want a website.']) {
    const r = await post(aiApp, { requestText: t });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.requirements[0].status, 'Confirmed');
  }
});
test('AI failures map to the right error and attempt count', async () => {
  for (const [name, status, code, attempts] of [
    ['CASE_500', 502, 'PROVIDER_ERROR', 1], ['CASE_NULL', 502, 'INVALID_AI_OUTPUT', 1], ['CASE_SHAPE', 502, 'INVALID_AI_OUTPUT', 1],
    ['CASE_BADJSON', 502, 'INVALID_AI_OUTPUT', 2], ['CASE_CUT', 502, 'INVALID_AI_OUTPUT', 1]]) {
    calls = 0;
    const r = await post(aiApp, { requestText: name });
    assert.deepStrictEqual([r.status, r.data.error.code, calls], [status, code, attempts], name);
  }
});
test('AI timeout, before and during the reply body', { timeout: 20000 }, async () => {
  const out = await Promise.all(['CASE_HANG', 'CASE_SLOWBODY'].map(t => post(aiApp, { requestText: t })));
  assert.deepStrictEqual(out.map(r => [r.status, r.data.error.code]), [[504, 'PROVIDER_TIMEOUT'], [504, 'PROVIDER_TIMEOUT']]);
});
test('second check receives request, text and quote, and can downgrade', async () => {
  const r = await post(aiApp, { requestText: 'V_NO I want a website.' });
  assert.strictEqual(r.status, 200);
  const x = r.data.requirements[0];
  assert.deepStrictEqual([x.status, x.text, x.evidence], ['Unclear', 'Website', 'a website']);
  assert.deepStrictEqual(r.data.brief.deliverables, []);
  for (const part of ['V_NO I want a website.', '"text":"Website"', '"quote":"a website"']) assert.ok(verifyInput.includes(part), part);
});
test('second check cannot add requirements or evidence', async () => {
  const r = await post(aiApp, { requestText: 'V_INVENT I want a website.' });
  assert.deepStrictEqual(r.data.requirements.map(x => [x.text, x.evidence, x.status]), [['Website', 'a website', 'Confirmed']]);
  assert.ok(verifyCalls > 0);
});
test('second check failure never leaves anything Confirmed', { timeout: 20000 }, async () => {
  const out = await Promise.all(['V_500', 'V_HANG', 'V_BAD'].map(m => post(aiApp, { requestText: m + ' I want a website.' })));
  for (const r of out) {
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.requirements[0].status, 'Unclear');
    assert.match(r.data.requirements[0].uncertainty, /could not be completed/);
  }
});
test('no second call when everything is Missing', async () => {
  verifyCalls = 0;
  const r = await post(aiApp, { requestText: 'CASE_ONLY_MISSING' });
  assert.deepStrictEqual([r.status, verifyCalls], [200, 0]);
});
test('logs hold no request text and no API key', () => {
  assert.ok(!/CASE_|V_|I want a website|sk-test-secret/.test(aiApp.log + rulesApp.log));
});