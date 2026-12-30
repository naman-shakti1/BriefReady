'use strict';
// Measures evidence verification against a labelled file.
// Usage: node test/evaluate.js [dataset.json] [--verify]
// --verify also runs the second AI check (needs LLM_API_KEY; one API call per case).
const path = require('path');
const rawFor = c => ({ requirements: [{ category: 'other', text: c.text, status: 'Confirmed', evidence: c.evidence, uncertainty: null }], missingDecisions: [], vagueTerms: [], dateText: null });
function tally(data) {
  const out = { total: data.cases.length, correct: 0, falseConfirmed: [], wronglyDowngraded: [] };
  return { out, add(c, got) {
    if (got === c.expected) out.correct++;
    else (got === 'Confirmed' ? out.falseConfirmed : out.wronglyDowngraded).push(c.id);
  } };
}
function evaluate(buildResponse, data) {
  const t = tally(data);
  for (const c of data.cases) t.add(c, buildResponse(c.request, rawFor(c), 'ai:test').requirements[0].status);
  return t.out;
}
async function evaluateVerified(server, data) {
  const t = tally(data);
  t.out.verificationFailed = [];
  for (const c of data.cases) {
    await new Promise(resolve => setTimeout(resolve, 7000));
    const raw = rawFor(c);
    const check = await server.verifyRequirements(c.request, raw.requirements);
    if (check.failed) t.out.verificationFailed.push(c.id);
    t.add(c, server.buildResponse(c.request, raw, 'ai:test', check).requirements[0].status);
  }
  return t.out;
}
module.exports = { evaluate, evaluateVerified };
if (require.main === module) {
  const args = process.argv.slice(2);
  const verify = args.includes('--verify');
  const data = require(path.resolve(args.find(a => a !== '--verify') || path.join(__dirname, 'dataset.json')));
  const server = require('../BriefReady_Server.js');
  if (!verify) console.log(evaluate(server.buildResponse, data));
  else if (!process.env.LLM_API_KEY) { console.error('--verify needs LLM_API_KEY'); process.exitCode = 1; }
  else evaluateVerified(server, data).then(out => {
    console.log(out);
    if (out.verificationFailed.length) { console.error('Some checks failed, so these scores are not valid.'); process.exitCode = 1; }
  });
}