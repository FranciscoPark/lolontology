// 평가 시나리오로 픽 추천과 아이템 초안 계산 시간을 잰다(docs/system-contract.md의 랭킹 p95 300ms 목표 확인).
// 사용: npm run bench  · 로컬 기기 측정값이며 화면 렌더링·네트워크 시간은 포함하지 않는다.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import {ROLES} from '../src/ontology.js';
import {assign, buildDraft, emptyState, normalizeState, recommendPicks} from '../src/engine.js';
import {createOntology} from '../src/graph.js';
import {EVAL_PATCHES, generatedScenarios, loadCatalog} from './evaluate.mjs';

const TARGET_P95_MS = 300;
const fixed = JSON.parse(
  readFileSync(resolve(import.meta.dirname, '..', 'tests', 'fixtures', 'eval', 'scenarios.json'), 'utf8'),
).scenarios;
const scenarios = [...fixed, ...generatedScenarios()];
const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
const ms = value => `${value.toFixed(2)}ms`;

let failed = false;
for (const version of EVAL_PATCHES) {
  const catalog = loadCatalog(version);
  let started = performance.now();
  const graph = createOntology(catalog);
  const graphMs = performance.now() - started;
  const timings = {rank: [], draft: []};
  // 첫 바퀴는 JIT 예열로 버리고 두 번째 바퀴만 기록한다.
  for (const round of [0, 1])
    for (const scenario of scenarios) {
      const state = normalizeState({...emptyState(), ...scenario}, catalog);
      started = performance.now();
      const picks = recommendPicks(state, catalog);
      const rankMs = performance.now() - started;
      if (!picks.length) continue;
      const drafted = assign(state, 'allies', ROLES.indexOf(state.role), picks[0].id, catalog);
      started = performance.now();
      buildDraft(drafted, catalog, graph);
      const draftMs = performance.now() - started;
      if (round) {
        timings.rank.push(rankMs);
        timings.draft.push(draftMs);
      }
    }
  const rank = timings.rank.sort((a, b) => a - b),
    draft = timings.draft.sort((a, b) => a - b);
  const p95 = percentile(rank, 95);
  if (p95 > TARGET_P95_MS) failed = true;
  console.log(
    `${version} · 그래프 생성 ${ms(graphMs)} · 픽 추천 p50 ${ms(percentile(rank, 50))} / p95 ${ms(p95)} / 최대 ${ms(rank.at(-1))} · 아이템 초안 p50 ${ms(percentile(draft, 50))} / p95 ${ms(percentile(draft, 95))} (${rank.length}개 시나리오)`,
  );
}
console.log(failed ? `픽 추천 p95가 목표 ${TARGET_P95_MS}ms를 넘었습니다` : `픽 추천 p95 목표 ${TARGET_P95_MS}ms 이내`);
process.exit(failed ? 1 : 0);
