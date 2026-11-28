import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {
  META_MIN_PLAY,
  metaContribution,
  metaGate,
  patchOf,
  recordContribution,
  recordStats,
} from '../src/meta-stats.js';
import {emptyState, normalizeState, recommendPicks} from '../src/engine.js';

const catalog = JSON.parse(await readFile(new URL('./fixtures/ddragon/catalog-16.22.1.json', import.meta.url), 'utf8'));

const opggData = (entries, overrides = {}) => ({
  source: 'OP.GG MCP',
  requestedScope: {region: 'not-requestable', queue: 'RANKED_SOLO_5x5', tier: 'GOLD', patch: 'not-requestable'},
  returnedScope: {region: 'unknown', queue: 'unknown', tier: 'unknown'},
  entries,
  ...overrides,
});
const entry = (championId, role, winRate, play = 50_000, patch = '16.22') => ({championId, role, winRate, play, patch});

test('patch labels compare by major.minor only', () => {
  assert.equal(patchOf('16.22.1'), '16.22');
  assert.equal(patchOf('16.22.512.1234'), '16.22');
  assert.equal(patchOf(undefined), null);
});

test('requested gate trusts requested region, queue and tier but still checks the patch', () => {
  const data = opggData([]);
  const ok = metaGate(data, entry('Ahri', 'MID', 0.52), '16.22', 'requested');
  assert.equal(ok.usable, true);
  assert.deepEqual(ok.unconfirmed, ['지역', '큐', '티어']);
  const stale = metaGate(data, entry('Ahri', 'MID', 0.52, 50_000, '16.21'), '16.22', 'requested');
  assert.equal(stale.usable, false);
  assert.match(stale.reasons.join(), /패치 16.21 ≠ 16.22/);
  const noPatch = metaGate(data, {...entry('Ahri', 'MID', 0.52), patch: null}, '16.22', 'requested');
  assert.match(noPatch.reasons.join(), /패치 응답 미확인/);
});

test('strict gate requires every scope to be confirmed by the response', () => {
  const opgg = metaGate(opggData([]), entry('Ahri', 'MID', 0.52), '16.22', 'strict');
  assert.equal(opgg.usable, false);
  assert.match(opgg.reasons.join(), /지역 응답 미확인/);
  const riot = opggData([], {
    source: 'Riot API',
    requestedScope: {region: 'KR', queue: 'RANKED_SOLO_5x5', tier: 'GOLD', patch: '16.22'},
    returnedScope: {region: 'KR', queue: 'RANKED_SOLO_5x5', tier: 'GOLD'},
  });
  assert.equal(metaGate(riot, entry('Ahri', 'MID', 0.52), '16.22', 'strict').usable, true);
  const wrongTier = opggData([], {requestedScope: {...riot.requestedScope, tier: 'ALL'}});
  assert.match(metaGate(wrongTier, entry('Ahri', 'MID', 0.52), '16.22').reasons.join(), /티어 요청 ALL ≠ GOLD/);
});

test('meta points are bounded, shrink small samples and exclude thin ones', () => {
  const meta = {gate: 'requested', data: opggData([entry('Ahri', 'MID', 0.6), entry('Zed', 'MID', 0.4)])};
  assert.equal(metaContribution(meta, 'Ahri', 'MID', '16.22').points, 6);
  assert.equal(metaContribution(meta, 'Zed', 'MID', '16.22').points, -6);
  assert.match(metaContribution(meta, 'Ahri', 'MID', '16.22').text, /요청 기준\(응답에서 지역·큐·티어 미확인\)/);
  const small = {gate: 'requested', data: opggData([entry('Ahri', 'MID', 0.6, 60)])};
  assert.ok(Math.abs(metaContribution(small, 'Ahri', 'MID', '16.22').points) < 3);
  const thin = {gate: 'requested', data: opggData([entry('Ahri', 'MID', 0.6, META_MIN_PLAY - 1)])};
  assert.equal(metaContribution(thin, 'Ahri', 'MID', '16.22').usable, false);
  assert.equal(metaContribution(meta, 'Ahri', 'TOP', '16.22'), null);
});

test('records count games per champion and position and add bounded points', () => {
  const records = [
    ...Array.from({length: 6}, () => ({champion: 'Ahri', role: 'MID', win: true})),
    {champion: 'Ahri', role: 'MID', win: false},
    {champion: 'Ahri', role: 'MID', win: null},
    {champion: 'Ahri', role: 'SUPPORT', win: true},
  ];
  const stats = recordStats(records);
  assert.deepEqual(stats['Ahri:MID'], {champion: 'Ahri', role: 'MID', games: 8, wins: 6, losses: 1});
  const mid = recordContribution(stats, 'Ahri', 'MID');
  assert.ok(mid.points > 2 && mid.points <= 8);
  assert.match(mid.text, /내 기록\(미드\) 8판 · 6승 1패/);
  assert.equal(recordContribution(stats, 'Ahri', 'SUPPORT').points, 0);
  assert.equal(recordContribution(stats, 'Zed', 'MID'), null);
});

test('engine keeps meta and record contributions separate and reports excluded meta without points', () => {
  const state = normalizeState({...emptyState(), role: 'MID'}, catalog);
  const meta = {
    gate: 'requested',
    data: opggData([entry('Ahri', 'MID', 0.56), entry('Syndra', 'MID', 0.56, 50_000, '16.21')]),
  };
  const records = recordStats(Array.from({length: 6}, () => ({champion: 'Orianna', role: 'MID', win: true})));
  const base = recommendPicks(state, catalog);
  const picks = recommendPicks(state, catalog, {meta, records});
  const ahri = picks.find(pick => pick.id === 'Ahri'),
    syndra = picks.find(pick => pick.id === 'Syndra'),
    orianna = picks.find(pick => pick.id === 'Orianna');
  assert.equal(ahri.reasons.find(reason => reason.rule === 'meta').points, 6);
  assert.equal(ahri.score, base.find(pick => pick.id === 'Ahri').score + 6);
  assert.equal(
    syndra.reasons.some(reason => reason.rule === 'meta'),
    false,
  );
  assert.match(syndra.metaExcluded, /순위 제외 .*패치 16.21 ≠ 16.22/);
  assert.ok(orianna.reasons.find(reason => reason.rule === 'record').points > 0);
  for (const pick of picks)
    assert.equal(
      pick.score,
      pick.reasons.reduce((sum, reason) => sum + reason.points, 0),
    );
  const withoutMeta = recommendPicks(state, catalog, {meta, records, exclude: ['meta', 'record']});
  assert.deepEqual(
    withoutMeta.map(pick => [pick.id, pick.score]),
    base.map(pick => [pick.id, pick.score]),
  );
});
