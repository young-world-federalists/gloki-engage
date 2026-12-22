#!/usr/bin/env node
// Makes the SYNTHETIC sample: the finished sample round of the app's demo
// (demo-round.mjs) and synthetic records for some of its voters. Nobody voted.
// The records come from a seeded generator, so the same files come out every time.
//   node tools/pilot-research/sample.mjs [out folder]     (default: sample/ beside this file)
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeCode, recordAsText } from '../../src/services/pilot/researchCore.ts';
import { SURVEY_VERSION } from '../../src/services/pilot/survey.ts';
import { DRAFT_CONSENT_VERSION } from '../../src/services/pilot/consentText.ts';
import { buildDataset } from './dataset.mjs';
import { demoRound } from './demo-round.mjs';

const RECORDS = 14;

/** mulberry32: a small seeded generator, for made-up data only. */
function generator(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeSample(seed = 20270528) {
  const random = generator(seed);
  const below = (n) => Math.floor(random() * n);
  const pick = (list) => list[below(list.length)];
  const shuffled = (list) => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) { const j = below(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  };

  const { data, voters } = demoRound();
  // Each method on its own: the export gives no hint which two ballots are one person's.
  data.ballots = { approval: shuffled(data.ballots.approval), quadratic: shuffled(data.ballots.quadratic) };

  const scale = (centre, points = 5) => Math.min(points, Math.max(1, Math.round(centre + (random() - 0.5) * 3)));
  const times = ['under-30s', '30s-2m', '2m-5m', 'over-5m'];
  const texts = shuffled(voters).slice(0, RECORDS).map((person, i) => {
    const top = person.quadratic && Object.entries(person.quadratic).sort((a, b) => b[1] - a[1])[0]?.[0];
    const survey = {
      knows_approval: pick(['one', 'one', 'one', 'third', 'not_sure']), express_approval: scale(3.3), effort_approval: scale(3, 9),
      knows_quadratic: pick(['nine', 'nine', 'nine', 'three', 'not_sure']), express_quadratic: scale(3.9), effort_quadratic: scale(5.5, 9),
      prefer_method: pick(['approval', 'quadratic', 'quadratic', 'none']), most_wanted: top ? Number(top) : 'none',
      app_needs: scale(5.2, 7), app_easy: scale(5.5, 7), trust_unseen: scale(3.7), trust_count: scale(4),
      accept_outcome: scale(4.1), support_outcome: scale(3.9), fair_voice: scale(4), fair_equal: scale(4.2),
      prefer_method_after: pick(['approval', 'quadratic', 'quadratic', 'none']),
    };
    if (random() < 0.3) delete survey[pick(Object.keys(survey))]; // a skipped question
    return recordAsText({
      v: 2,
      code: makeCode((n) => Uint8Array.from({ length: n }, () => below(256))),
      round: data.round.id,
      consentVersion: DRAFT_CONSENT_VERSION,
      surveyVersion: SURVEY_VERSION,
      lang: pick(['en', 'en', 'fr', 'sw']),
      order: pick(['approval-first', 'quadratic-first']),
      // One person shares only the survey, one only the ballots.
      ...(i === 3 ? {} : {
        ballots: {
          approval: person.approval,
          quadratic: person.quadratic,
          time: { approval: times[below(3)], ...(person.quadratic ? { quadratic: times[1 + below(3)] } : {}) },
          returns: { approval: below(2), ...(person.quadratic ? { quadratic: below(3) } : {}) },
          edited: { approval: random() < 0.2, ...(person.quadratic ? { quadratic: random() < 0.3 } : {}) },
          explainerOpened: !!person.quadratic && random() < 0.5,
        },
      }),
      ...(i === 8 ? {} : { survey }),
    });
  });

  const { files, report } = buildDataset(data, [{ name: 'records.txt', text: `${texts.join('\n')}\n` }]);
  return { data, texts, report, files: { 'round-export.json': `${JSON.stringify(data, null, 2)}\n`, 'records.txt': `${texts.join('\n')}\n`, ...files } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const outDir = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), 'sample');
  const { files, report } = makeSample();
  mkdirSync(outDir, { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(outDir, name), text);
  for (const line of report) console.log(line);
  console.log(`SYNTHETIC DATA written to ${outDir}: ${Object.keys(files).join(', ')}`);
}
