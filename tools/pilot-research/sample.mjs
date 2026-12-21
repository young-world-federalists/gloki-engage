#!/usr/bin/env node
// Makes a SYNTHETIC round and synthetic records, and builds the dataset from
// them. Nobody voted. The numbers come from a seeded generator, so the same
// files come out every time.
//   node tools/pilot-research/sample.mjs <out folder>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { makeCode, recordAsText } from '../../src/services/pilot/researchCore.ts';
import { SURVEY_VERSION } from '../../src/services/pilot/survey.ts';
import { DRAFT_CONSENT_VERSION } from '../../src/services/pilot/consentText.ts';
import { buildDataset } from './dataset.mjs';

const CREDITS = 100;
const ELIGIBLE = 21;
const DECIDING = 19;
const COMPARISON = 18;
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

  const drafts = [1, 2, 4, 5, 7, 8].map((id, i) => ({
    id, title: `Synthetic draft ${'ABCDEF'[i]}`, cosigners: 1 + below(8), text: `Synthetic text of draft ${'ABCDEF'[i]}. Nobody wrote this.`,
  }));
  const appeal = drafts.map(() => random());

  const people = Array.from({ length: DECIDING }, (_, person) => {
    const liking = appeal.map((a) => a * 0.6 + random() * 0.7);
    const bar = 0.55 + random() * 0.25;
    const approval = liking.map((l) => Number(l > bar));
    // Spends credits one vote at a time on whatever is still worth its price.
    const votes = drafts.map(() => 0);
    const budget = CREDITS - below(25);
    for (;;) {
      let best = -1;
      let left = budget - votes.reduce((sum, v) => sum + v * v, 0);
      votes.forEach((v, i) => {
        const worth = (liking[i] ** 2) / (2 * v + 1);
        if (2 * v + 1 <= left && liking[i] > 0.45 && (best < 0 || worth > (liking[best] ** 2) / (2 * votes[best] + 1))) best = i;
      });
      if (best < 0) break;
      votes[best]++;
      left -= 2 * votes[best] - 1;
    }
    return { approval, quadratic: person < COMPARISON ? votes : null };
  });

  const data = {
    format: 'pilot-round-export',
    v: 1,
    synthetic: true,
    round: { id: 'SYNTHETIC-ROUND', title: 'SYNTHETIC: which made-up resolution goes forward?', decides: 'approval', credits: CREDITS, eligible: ELIGIBLE, closesAt: '2027-05-28T16:00:00Z' },
    drafts,
    ballots: {
      approval: shuffled(people.map((p) => p.approval)),
      quadratic: shuffled(people.flatMap((p) => (p.quadratic ? [p.quadratic] : []))),
    },
  };

  const scale = (centre) => Math.min(5, Math.max(1, Math.round(centre + (random() - 0.5) * 3)));
  const times = ['under-30s', '30s-2m', '2m-5m', 'over-5m'];
  const texts = shuffled(people).slice(0, RECORDS).map((person, i) => {
    const survey = {
      understood_approval: scale(4.4), express_approval: scale(3.3), understood_quadratic: scale(3.5), express_quadratic: scale(3.9),
      prefer_method: pick(['approval', 'quadratic', 'quadratic', 'none']), ease_overall: scale(3.8), app_easy: scale(3.9), trust_unseen: scale(3.7),
      accept_outcome: scale(4.1), process_fair: scale(4.2),
    };
    if (random() < 0.3) delete survey[pick(Object.keys(survey))]; // a skipped question
    return recordAsText({
      v: 1,
      code: makeCode((n) => Uint8Array.from({ length: n }, () => below(256))),
      round: data.round.id,
      consentVersion: DRAFT_CONSENT_VERSION,
      surveyVersion: SURVEY_VERSION,
      lang: pick(['en', 'en', 'fr', 'sw']),
      device: pick(['phone', 'phone', 'phone', 'desktop', 'tablet']),
      order: pick(['approval-first', 'quadratic-first']),
      interview: random() < 0.4,
      // One person shares only the survey, one only the ballots.
      ...(i === 3 ? {} : {
        ballots: {
          approval: drafts.filter((_, k) => person.approval[k]).map((d) => d.id),
          quadratic: person.quadratic && Object.fromEntries(drafts.flatMap((d, k) => (person.quadratic[k] ? [[d.id, person.quadratic[k]]] : []))),
          time: { approval: times[below(3)], ...(person.quadratic ? { quadratic: times[1 + below(3)] } : {}) },
          changes: { approval: 2 + below(6), ...(person.quadratic ? { quadratic: 6 + below(20) } : {}) },
          explainerOpened: !!person.quadratic && random() < 0.5,
        },
      }),
      ...(i === 8 ? {} : { survey }),
    });
  });

  const recordLines = texts.map((text, i) => ({ where: `records.txt, line ${i + 1}`, text }));
  const { files, report } = buildDataset(data, recordLines);
  return { data, texts, report, files: { 'round-export.json': `${JSON.stringify(data, null, 2)}\n`, 'records.txt': `${texts.join('\n')}\n`, ...files } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const outDir = process.argv[2];
  if (!outDir) {
    console.error('Usage: node tools/pilot-research/sample.mjs <out folder>');
    process.exit(1);
  }
  const { files, report } = makeSample();
  mkdirSync(outDir, { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(outDir, name), text);
  for (const line of report) console.log(line);
  console.log(`SYNTHETIC DATA written to ${outDir}: ${Object.keys(files).join(', ')}`);
}
