import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {RecordsStore} from '../scripts/records-store.mjs';
import {LcuClient, normalizeChampSelect} from '../scripts/lcu.mjs';
import {evaluateRecords, renderRecordsReport} from '../scripts/evaluate.mjs';

const fixture = name => readFile(new URL(`./fixtures/${name}`, import.meta.url), 'utf8').then(JSON.parse);
const catalog = await fixture('ddragon/catalog-16.22.1.json');

async function withStore(run) {
  const dir = await mkdtemp(join(tmpdir(), 'records-'));
  try {
    await run(
      new RecordsStore({file: join(dir, 'records.json'), clock: () => Date.parse('2026-11-28T10:00:00Z')}),
      dir,
    );
  } finally {
    await rm(dir, {recursive: true, force: true});
  }
}
const lcuWith = (phase, result = null) => ({gameflowPhase: async () => phase, endOfGame: async () => result});

test('champ select session exposes the locked pick and the client returns the game id separately', async () => {
  const raw = await fixture('lcu/champ-select.json');
  assert.equal(normalizeChampSelect(raw, catalog.champions).myPick, null);
  const locked = structuredClone(raw);
  locked.actions[1][0].completed = true;
  assert.equal(normalizeChampSelect(locked, catalog.champions).myPick, 'Orianna');
  const client = new LcuClient({
    find: async () => ({port: 1, password: 'x'}),
    get: async (_, path) =>
      path.includes('champ-select')
        ? {status: 200, body: JSON.stringify({...raw, gameId: 99})}
        : path.includes('gameflow')
          ? {status: 200, body: '"EndOfGame"'}
          : {status: 200, body: JSON.stringify({gameId: 99, teams: [{isPlayerTeam: true, isWinningTeam: false}]})},
  });
  const result = await client.champSelect(catalog.champions);
  assert.equal(result.gameId, 99);
  assert.equal('gameId' in result.session, false);
  assert.equal(await client.gameflowPhase(), 'EndOfGame');
  assert.deepEqual(await client.endOfGame(), {gameId: 99, win: false});
});

test('a locked pick is recorded once the game starts, with the board from my pick turn, then gets its result', () =>
  withStore(async (store, dir) => {
    const session = normalizeChampSelect(await fixture('lcu/champ-select.json'), catalog.champions);
    store.observe(42, session, '16.22');
    store.observe(
      42,
      {...session, myTurn: null, myPick: 'Orianna', allies: ['Garen', 'LeeSin', 'Orianna', 'Jinx', 'Leona']},
      '16.22',
    );
    assert.equal(await store.afterDraft(lcuWith('ChampSelect')), false);
    assert.equal(await store.afterDraft(lcuWith('InProgress')), true);
    const [record] = store.records;
    assert.equal(record.champion, 'Orianna');
    assert.equal(record.role, 'MID');
    assert.deepEqual(record.before.allies, ['Garen', 'LeeSin', null, 'Jinx', null]);
    assert.equal(record.win, null);
    assert.equal(await store.afterDraft(lcuWith('EndOfGame', {gameId: 42, win: true})), true);
    assert.equal(store.records[0].win, true);
    const saved = JSON.parse(await readFile(join(dir, 'records.json'), 'utf8'));
    assert.equal(saved.records.length, 1);
    assert.doesNotMatch(JSON.stringify(saved), /should-not-leak|secret|summoner/i);
    await store.clear();
    assert.deepEqual(JSON.parse(await readFile(join(dir, 'records.json'), 'utf8')).records, []);
  }));

test('a dodged champ select is dropped and sessions without a game id are ignored', () =>
  withStore(async store => {
    const session = normalizeChampSelect(await fixture('lcu/champ-select.json'), catalog.champions);
    store.observe(null, {...session, myPick: 'Orianna'}, '16.22');
    assert.equal(store.pending, null);
    store.observe(43, {...session, myPick: 'Orianna'}, '16.22');
    assert.equal(await store.afterDraft(lcuWith('Lobby')), false);
    assert.equal(store.pending, null);
    assert.equal(store.records.length, 0);
  }));

test('records evaluate as Recall@K with only earlier records feeding personal history', async () => {
  const {records} = await fixture('records/records.json');
  const result = evaluateRecords(records, catalog);
  assert.equal(result.total, 4);
  assert.equal(result.evaluated, 3);
  assert.deepEqual(result.skipped, {'내 픽 차례 보드 없음': 1});
  const full = result.variants['전체 근거'];
  assert.ok(full.hits[5] >= full.hits[3] && full.hits[3] >= full.hits[1]);
  assert.equal(full.missing, 0);
  // 첫 기록을 평가할 때는 그 이전 기록이 없으므로 개인 기록 근거가 순위를 바꾸지 않는다.
  const first = evaluateRecords(records.slice(0, 1), catalog);
  assert.deepEqual(first.variants['전체 근거'], first.variants['개인 기록 제외']);
  const withPool = evaluateRecords(records, catalog, {
    pool: ['Viktor'],
    personal: {Viktor: {preference: 2, mastery: 3}},
  });
  assert.ok(withPool.variants['전체 근거'].hits[1] >= full.hits[1]);
  const report = renderRecordsReport(result);
  assert.match(report, /\| 전체 근거 \|/);
  assert.match(report, /Recall@3/);
});
