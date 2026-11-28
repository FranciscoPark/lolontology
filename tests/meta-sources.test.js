import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {collectOpgg, collectRiot, metaTargets, riotFetcher} from '../scripts/meta-sources.mjs';
import {MetaStore} from '../scripts/meta-store.mjs';

const fixture = name => readFile(new URL(`./fixtures/${name}`, import.meta.url), 'utf8').then(JSON.parse);
const catalog = await fixture('ddragon/catalog-16.22.1.json');
const small = {...catalog, champions: catalog.champions.filter(c => ['Ahri', 'Orianna'].includes(c.id))};
const noSleep = async () => {};

const opggText = (play, winRate, version) =>
  `class LolGetChampionAnalysis: data\nclass Data: summary,trends\nclass Summary: average_stats\nclass AverageStats: play,win_rate,pick_rate\nclass Trends: win\nclass Win: version\n\nLolGetChampionAnalysis(Data(Summary(AverageStats(${play},${winRate},0.1)),Trends(Win("${version}"))))`;

test('meta targets follow profile roles only', () => {
  const targets = metaTargets(small);
  assert.ok(targets.some(t => t.champion.id === 'Ahri' && t.role === 'MID'));
  assert.ok(targets.every(t => t.role));
});

test('OP.GG collector requests ranked gold per champion and position and keeps the returned trend patch', async () => {
  const calls = [];
  const client = {
    call: async (tool, args) => {
      calls.push({tool, args});
      if (args.champion === 'Orianna') throw Error('OP.GG HTTP 500');
      return {result: {content: [{type: 'text', text: opggText(173812, 0.51, '16.22')}]}};
    },
  };
  const progress = [];
  const data = await collectOpgg({client, catalog: small, sleep: noSleep, onProgress: (d, t) => progress.push([d, t])});
  assert.ok(calls.every(call => call.tool === 'lol_get_champion_analysis'));
  assert.ok(calls.every(call => call.args.game_mode === 'ranked' && call.args.tier === 'gold'));
  assert.equal(data.requestedScope.region, 'not-requestable');
  assert.equal(data.returnedScope.tier, 'unknown');
  const ahri = data.entries.find(row => row.championId === 'Ahri' && row.role === 'MID');
  assert.deepEqual([ahri.play, ahri.winRate, ahri.patch], [173812, 0.51, '16.22']);
  assert.equal(
    data.entries.some(row => row.championId === 'Orianna'),
    false,
  );
  assert.ok(data.failures >= 1);
  assert.deepEqual(progress.at(-1), [calls.length, calls.length]);
});

test('OP.GG collector fails instead of saving an empty snapshot', async () => {
  const client = {
    call: async () => {
      throw Error('down');
    },
  };
  await assert.rejects(collectOpgg({client, catalog: small, sleep: noSleep}), /하나도 받지 못했습니다/);
});

async function riotGet() {
  const league = await fixture('riot/league-gold.json'),
    matches = await fixture('riot/matches.json');
  const urls = [];
  const get = async url => {
    urls.push(url);
    if (url.includes('/league/v4/')) return league;
    if (url.includes('/by-puuid/')) return url.includes('p-1') ? ['KR_1', 'KR_2', 'KR_3'] : ['KR_2', 'KR_4'];
    return matches[url.split('/').pop()];
  };
  return {get, urls};
}

test('Riot collector counts only KR solo queue games of the current patch and confirms the scope', async () => {
  const {get, urls} = await riotGet();
  const data = await collectRiot({get, catalog, patch: '16.22'});
  assert.equal(urls.filter(url => url.includes('/matches/KR_')).length, 4);
  assert.ok(urls.some(url => url.includes('/entries/RANKED_SOLO_5x5/GOLD/IV')));
  assert.ok(urls.every(url => !url.includes('api_key')));
  assert.equal(data.matches, 2);
  assert.equal(data.failures, 2);
  assert.deepEqual(data.returnedScope, {region: 'KR', queue: 'RANKED_SOLO_5x5', tier: 'GOLD'});
  const ahri = data.entries.find(row => row.championId === 'Ahri' && row.role === 'MID');
  assert.deepEqual([ahri.play, ahri.win, ahri.winRate, ahri.patch], [2, 1, 0.5, '16.22']);
  assert.ok(data.entries.find(row => row.championId === 'Thresh' && row.role === 'SUPPORT'));
  assert.doesNotMatch(JSON.stringify(data), /should-not-be-stored/);

  // 같은 패치의 다음 수집은 이미 본 경기를 다시 받지 않고 표본을 이어서 쌓는다.
  const next = await riotGet();
  const again = await collectRiot({get: next.get, catalog, patch: '16.22', previous: data});
  assert.equal(next.urls.filter(url => url.includes('/matches/KR_')).length, 0);
  assert.equal(again.matches, 2);
  assert.equal(again.entries.find(row => row.championId === 'Ahri' && row.role === 'MID').play, 2);
  await assert.rejects(
    collectRiot({get: next.get, catalog, patch: '16.23'}),
    /16.23 패치 KR 솔로 랭크 경기를 찾지 못했습니다/,
  );
});

test('Riot fetcher sends the key only as a header, waits on 429 and explains a rejected key', async () => {
  const seen = [],
    waits = [];
  const responses = [
    {status: 429, ok: false, headers: new Headers({'retry-after': '2'})},
    {status: 200, ok: true, headers: new Headers(), json: async () => ['ok']},
  ];
  const fetcher = async (url, options) => {
    seen.push({url, token: options.headers['X-Riot-Token']});
    return responses.shift();
  };
  const get = riotFetcher({key: 'RGAPI-test', fetcher, sleep: async ms => waits.push(ms), spacingMs: 0});
  assert.deepEqual(await get('https://kr.api.riotgames.com/x'), ['ok']);
  assert.deepEqual(waits, [2000]);
  assert.ok(seen.every(call => call.token === 'RGAPI-test' && !call.url.includes('RGAPI')));
  const rejected = riotFetcher({key: 'k', fetcher: async () => ({status: 403, ok: false}), sleep: noSleep});
  await assert.rejects(rejected('https://kr.api.riotgames.com/x'), /키가 거부되었습니다/);
});

test('meta store refreshes per patch, keeps the last snapshot on failure and can be switched off', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'meta-store-'));
  const file = join(dir, 'meta.json'),
    log = {log() {}, warn() {}};
  let now = Date.parse('2026-11-28T00:00:00Z'),
    calls = 0,
    fail = false;
  const collect = async ({patch, onProgress}) => {
    calls++;
    onProgress(1, 1);
    if (fail) throw Error('OP.GG down');
    return {source: 'OP.GG MCP', entries: [{championId: 'Ahri', role: 'MID', patch}], failures: 0, matchIds: ['x']};
  };
  try {
    const store = new MetaStore({file, collect, clock: () => now, log});
    await store.refresh({championVersion: '16.22.1'});
    await store.refresh({championVersion: '16.22.1'});
    assert.equal(calls, 1);
    assert.equal(store.status().status, 'ready');
    assert.equal(store.status().data.matchIds, undefined);
    assert.equal(JSON.parse(await readFile(file, 'utf8')).championPatch, '16.22');
    fail = true;
    now += 25 * 60 * 60 * 1000;
    await store.refresh({championVersion: '16.22.1'});
    assert.equal(calls, 2);
    assert.equal(store.status().error, 'OP.GG down');
    assert.equal(store.status().data.championPatch, '16.22');
    const reloaded = new MetaStore({file, collect, gate: 'nonsense', enabled: false, log});
    await reloaded.load();
    await reloaded.refresh({championVersion: '16.23.1'}, {force: true});
    assert.equal(calls, 2);
    assert.equal(reloaded.gate, 'requested');
    assert.equal(reloaded.status().data.championPatch, '16.22');
  } finally {
    await rm(dir, {recursive: true, force: true});
  }
});
