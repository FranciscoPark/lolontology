// 메타 통계 수집기. 범위(KR·솔로 랭크·골드·최신 패치)는 src/meta-stats.js의 META_SCOPE로 고정한다.
// - OP.GG MCP(키 불필요): 챔피언·포지션마다 game_mode=ranked, tier=gold로 5초 간격으로 요청한다(약 220회, 20분 안팎). 응답은 지역·큐·티어를 밝히지 않고
//   패치는 trends.win.version으로만 확인된다.
// - Riot API(RIOT_API_KEY가 있을 때만): league-v4 골드 솔로 랭크 플레이어 → match-v5 경기를 직접 집계한다.
//   지역(platformId)·큐(queueId)·패치(gameVersion)가 응답으로 확인된다. 티어는 표본 플레이어의 티어다.
// 키는 요청 헤더에만 쓰고 기록·브라우저 전송·저장하지 않는다.
import {parseOpggText} from '../src/opgg-text.js';
import {resultText} from '../src/opgg-ui.js';
import {NOT_REQUESTABLE, UNKNOWN} from '../src/meta-estimate.js';
import {META_SCOPE, patchOf} from '../src/meta-stats.js';
import {PROFILES} from '../src/ontology.js';

const OPGG_POSITIONS = {TOP: 'top', JUNGLE: 'jungle', MID: 'mid', ADC: 'adc', SUPPORT: 'support'};
export const OPGG_META_FIELDS = ['data.summary.average_stats.{play,win_rate,pick_rate}', 'data.trends.win.{version}'];
const RIOT_POSITIONS = {TOP: 'TOP', JUNGLE: 'JUNGLE', MIDDLE: 'MID', BOTTOM: 'ADC', UTILITY: 'SUPPORT'};
const SOLO_QUEUE_ID = 420;
const sleepFor = ms => new Promise(done => setTimeout(done, ms));
const isRate = value => Number.isFinite(value) && value >= 0 && value <= 1;

// 의미 프로필의 포지션마다 한 번씩 조회한다. 프로필이 없는 챔피언은 추천 후보 역할을 모르므로 조회하지 않는다.
export function metaTargets(catalog) {
  return catalog.champions.flatMap(champion => (PROFILES[champion.id]?.roles || []).map(role => ({champion, role})));
}

export async function collectOpgg({client, catalog, sleep = sleepFor, delayMs = 5000, onProgress = () => {}}) {
  const targets = metaTargets(catalog),
    entries = [];
  let failures = 0;
  for (const [index, {champion, role}] of targets.entries()) {
    try {
      const call = await client.call('lol_get_champion_analysis', {
        game_mode: 'ranked',
        tier: 'gold',
        champion: champion.id,
        position: OPGG_POSITIONS[role],
        desired_output_fields: OPGG_META_FIELDS,
      });
      const data = parseOpggText(resultText(call.result || {}))?.data;
      const stats = data?.summary?.average_stats,
        version = data?.trends?.win?.version;
      if (Number.isInteger(stats?.play) && isRate(stats.win_rate))
        entries.push({
          championId: champion.id,
          role,
          play: stats.play,
          win: null,
          winRate: stats.win_rate,
          pickRate: isRate(stats.pick_rate) ? stats.pick_rate : null,
          patch: typeof version === 'string' && /^\d+\.\d+$/.test(version) ? version : null,
        });
      else failures++;
    } catch {
      failures++;
    }
    onProgress(index + 1, targets.length);
    if (index < targets.length - 1) await sleep(delayMs);
  }
  if (!entries.length) throw Error(`OP.GG 메타 통계를 하나도 받지 못했습니다 (${failures}건 실패)`);
  return {
    source: 'OP.GG MCP',
    // 큐는 game_mode=ranked(자유 랭크는 flex로 따로 있다), 티어는 tier=gold로 보냈다. 지역·패치는 보낼 수 없다.
    requestedScope: {region: NOT_REQUESTABLE, queue: META_SCOPE.queue, tier: META_SCOPE.tier, patch: NOT_REQUESTABLE},
    returnedScope: {region: UNKNOWN, queue: UNKNOWN, tier: UNKNOWN},
    note: '패치는 응답의 trends.win.version으로 확인. 지역·큐·티어는 응답에 없어 요청 기준.',
    entries,
    failures,
  };
}

// 개발 키 한도(1초 20회·2분 100회) 안에 들도록 요청 간격을 1.25초로 두고, 429는 Retry-After만큼 기다린 뒤 다시 시도한다.
export function riotFetcher({key, fetcher = fetch, sleep = sleepFor, spacingMs = 1250}) {
  let last = 0;
  return async url => {
    for (let attempt = 0; attempt < 4; attempt++) {
      const wait = last + spacingMs - Date.now();
      if (wait > 0) await sleep(wait);
      last = Date.now();
      const response = await fetcher(url, {headers: {'X-Riot-Token': key}, signal: AbortSignal.timeout(20000)});
      if (response.status === 429) {
        await sleep((Number(response.headers.get('retry-after')) || 10) * 1000);
        continue;
      }
      if (response.status === 401 || response.status === 403)
        throw Error('Riot API 키가 거부되었습니다. 만료(개발 키는 24시간)나 권한을 확인하세요.');
      if (!response.ok) throw Error(`Riot API HTTP ${response.status}`);
      return response.json();
    }
    throw Error('Riot API 호출 한도 초과가 계속됩니다');
  };
}

// previous: 같은 패치의 이전 Riot 집계. 이미 센 경기는 건너뛰고 표본을 이어서 쌓는다.
export async function collectRiot({
  get,
  catalog,
  patch,
  previous = null,
  playersPerDivision = 25,
  matchesPerPlayer = 10,
  onProgress = () => {},
}) {
  const byKey = new Map(catalog.champions.map(champion => [String(champion.key), champion.id]));
  const carry = previous?.source === 'Riot API' && previous.entries?.[0]?.patch === patch ? previous : null;
  const seen = new Set(carry?.matchIds || []);
  const counts = new Map((carry?.entries || []).map(row => [`${row.championId}:${row.role}`, {...row}]));
  const leagueScope = {tiers: new Set(), queues: new Set()},
    matchScope = {platforms: new Set(carry ? ['KR'] : []), queues: new Set(carry ? [SOLO_QUEUE_ID] : [])};
  let used = carry?.matches || 0,
    skipped = 0;

  const puuids = [];
  for (const division of ['I', 'II', 'III', 'IV']) {
    const rows = await get(
      `https://kr.api.riotgames.com/lol/league/v4/entries/RANKED_SOLO_5x5/GOLD/${division}?page=1`,
    );
    for (const row of (Array.isArray(rows) ? rows : []).slice(0, playersPerDivision)) {
      if (!row?.puuid) continue;
      leagueScope.tiers.add(row.tier);
      leagueScope.queues.add(row.queueType);
      puuids.push(row.puuid);
    }
  }
  const matchIds = new Set();
  for (const puuid of puuids) {
    const ids = await get(
      `https://asia.api.riotgames.com/lol/match/v5/matches/by-puuid/${encodeURIComponent(puuid)}/ids?queue=${SOLO_QUEUE_ID}&type=ranked&start=0&count=${matchesPerPlayer}`,
    );
    for (const id of Array.isArray(ids) ? ids : []) if (!seen.has(id)) matchIds.add(id);
  }
  let done = 0;
  for (const id of matchIds) {
    const info = (await get(`https://asia.api.riotgames.com/lol/match/v5/matches/${encodeURIComponent(id)}`))?.info;
    onProgress(++done, matchIds.size);
    // 다른 패치·큐·지역 경기는 세지 않는다. 다음 수집에서 다시 받지 않도록 본 경기로 남긴다.
    seen.add(id);
    if (!info || patchOf(info.gameVersion) !== patch || info.queueId !== SOLO_QUEUE_ID || info.platformId !== 'KR') {
      skipped++;
      continue;
    }
    matchScope.platforms.add(info.platformId);
    matchScope.queues.add(info.queueId);
    used++;
    for (const player of info.participants || []) {
      const championId = byKey.get(String(player.championId)),
        role = RIOT_POSITIONS[player.teamPosition];
      if (!championId || !role) continue;
      const key = `${championId}:${role}`;
      if (!counts.has(key)) counts.set(key, {championId, role, play: 0, win: 0, patch});
      const row = counts.get(key);
      row.play++;
      if (player.win === true) row.win++;
    }
  }
  if (!used) throw Error(`Riot API에서 ${patch} 패치 KR 솔로 랭크 경기를 찾지 못했습니다 (건너뜀 ${skipped}건)`);
  const only = (set, value) => (set.size === 1 && set.has(value) ? true : set.size ? false : null);
  const scopeValue = (check, value) => (check === true ? value : check === false ? 'mixed' : UNKNOWN);
  return {
    source: 'Riot API',
    requestedScope: {region: META_SCOPE.region, queue: META_SCOPE.queue, tier: META_SCOPE.tier, patch},
    returnedScope: {
      region: scopeValue(only(matchScope.platforms, 'KR'), META_SCOPE.region),
      queue: scopeValue(only(matchScope.queues, SOLO_QUEUE_ID), META_SCOPE.queue),
      tier:
        carry?.returnedScope?.tier ||
        scopeValue(only(leagueScope.tiers, 'GOLD') && only(leagueScope.queues, 'RANKED_SOLO_5x5'), META_SCOPE.tier),
    },
    note: '티어는 표본 플레이어(league-v4 골드 I~IV) 기준. 같은 경기의 다른 참가자 티어는 확인하지 않는다.',
    entries: [...counts.values()].map(row => ({
      ...row,
      winRate: row.play ? row.win / row.play : null,
      pickRate: used ? row.play / used : null,
    })),
    matches: used,
    matchIds: [...seen],
    failures: skipped,
  };
}
