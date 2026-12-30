'use strict';
// Measures evidence verification against a labelled file. Usage: node test/evaluate.js [dataset.json]
const path = require('path');
function evaluate(buildResponse, data) {
  const out = { total: data.cases.length, correct: 0, falseConfirmed: [], wronglyDowngraded: [] };
  for (const c of data.cases) {
    const raw = { requirements: [{ category: 'other', text: c.text, status: 'Confirmed', evidence: c.evidence, uncertainty: null }], missingDecisions: [], vagueTerms: [], dateText: null };
    const got = buildResponse(c.request, raw, 'ai:test').requirements[0].status;
    if (got === c.expected) out.correct++;
    else (got === 'Confirmed' ? out.falseConfirmed : out.wronglyDowngraded).push(c.id);
  }
  return out;
}
module.exports = { evaluate };
if (require.main === module) {
  const data = require(path.resolve(process.argv[2] || path.join(__dirname, 'dataset.json')));
  console.log(evaluate(require('../BriefReady_Server.js').buildResponse, data));
}