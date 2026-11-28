// 메타 통계와 개인 기록을 추천 점수 근거로 바꾼다. 브라우저·서버 공용 순수 함수.
//
// 메타 통계 범위(2026-11-28 오너 결정): 지역 KR, 솔로 랭크, 골드, Data Dragon 최신 패치.
// - gate 'requested'(기본): 응답이 지역·큐·티어를 밝히지 않아도 요청한 범위가 위와 같으면 믿는다.
//   지역은 OP.GG에 보낼 수 없지만 오너 결정으로 요청 기준에 포함한다. 패치는 응답으로 확인되고 같아야 한다.
// - gate 'strict': 네 범위가 모두 응답으로 확인되고 같아야 한다.
// 범위가 어긋나거나 표본이 부족한 통계는 0점으로 채우지 않고 순위에서 빼며 사유를 남긴다.
import {NOT_REQUESTABLE, UNKNOWN} from './meta-estimate.js';
import {ROLE_NAMES} from './ontology.js';

export const META_SCOPE = {region: 'KR', queue: 'RANKED_SOLO_5x5', tier: 'GOLD'};
export const META_SCOPE_KEYS = ['region', 'queue', 'tier', 'patch'];
export const META_GATES = ['requested', 'strict'];
// 표본 하한은 낮게 두고, 승률은 500게임 분량의 50% 사전값으로 당겨 작은 표본의 영향을 줄인다.
export const META_MIN_PLAY = 30;
const META_PRIOR_GAMES = 500,
  META_MAX_POINTS = 6;
const SCOPE_NAMES = {region: '지역', queue: '큐', tier: '티어', patch: '패치'};

// '16.23.1' · '16.23.512.1234' → '16.23'
export function patchOf(version) {
  return /^(\d+\.\d+)/.exec(String(version ?? ''))?.[1] ?? null;
}

const clampPoints = (value, limit) => Math.max(-limit, Math.min(limit, value));
// 표본이 적을수록 50%로 끌어당긴 승률.
const shrunkRate = (winRate, play, prior) => (winRate * play + 0.5 * prior) / (play + prior);
const metaPercent = value => `${(value * 100).toFixed(1)}%`;

// 범위는 고정이므로 요청값이 아니라 목표 범위로 표시한다. 확인 여부는 metaGate가 따로 알린다.
export function scopeLabel() {
  return `${META_SCOPE.region}·솔랭·골드`;
}

export function metaGate(data, entry, currentPatch, gate = 'requested') {
  const reasons = [],
    unconfirmed = [];
  const target = {...META_SCOPE, patch: currentPatch};
  for (const key of META_SCOPE_KEYS) {
    const returned = key === 'patch' ? (entry.patch ?? UNKNOWN) : (data.returnedScope?.[key] ?? UNKNOWN),
      requested = data.requestedScope?.[key] ?? UNKNOWN;
    if (!target[key]) reasons.push(`현재 ${SCOPE_NAMES[key]} 미확인`);
    else if (returned !== UNKNOWN) {
      if (returned !== target[key]) reasons.push(`${SCOPE_NAMES[key]} ${returned} ≠ ${target[key]}`);
    } else if (key === 'patch' || gate === 'strict') reasons.push(`${SCOPE_NAMES[key]} 응답 미확인`);
    else if (requested === target[key] || requested === NOT_REQUESTABLE) unconfirmed.push(SCOPE_NAMES[key]);
    else reasons.push(`${SCOPE_NAMES[key]} 요청 ${requested} ≠ ${target[key]}`);
  }
  if (!Number.isInteger(entry.play) || entry.play < META_MIN_PLAY)
    reasons.push(`표본 ${entry.play ?? '미확인'}게임 < ${META_MIN_PLAY}`);
  if (!(entry.winRate >= 0 && entry.winRate <= 1)) reasons.push('승률 없음');
  return {usable: reasons.length === 0, reasons, unconfirmed};
}

// 후보 하나의 메타 근거. 통계가 없으면 null, 있으면 반영 점수 또는 제외 사유.
export function metaContribution(meta, championId, role, currentPatch) {
  const data = meta?.data;
  const entry = data?.entries?.find(row => row.championId === championId && row.role === role);
  if (!entry) return null;
  const check = metaGate(data, entry, currentPatch, meta.gate);
  const basis = check.unconfirmed.length ? ` · 요청 기준(응답에서 ${check.unconfirmed.join('·')} 미확인)` : '';
  const summary = `${data.source} ${scopeLabel()} ${entry.patch ?? '패치 미확인'}: 승률 ${entry.winRate >= 0 ? metaPercent(entry.winRate) : '없음'} · ${entry.play?.toLocaleString() ?? '?'}게임`;
  if (!check.usable) return {usable: false, text: `메타 통계 순위 제외 · ${summary} · ${check.reasons.join(', ')}`};
  const points = clampPoints(
    Math.round((shrunkRate(entry.winRate, entry.play, META_PRIOR_GAMES) - 0.5) * 200),
    META_MAX_POINTS,
  );
  return {usable: true, points, text: `메타 통계 ${summary}${basis}`};
}

// 개인 기록(롤 클라이언트 밴픽에서 쌓은 내 픽)을 챔피언·포지션별로 센다. 결과를 모르는 경기는 판수에만 넣는다.
export function recordStats(records = []) {
  const stats = {};
  for (const record of records) {
    if (!record?.champion || !record.role) continue;
    const row = (stats[`${record.champion}:${record.role}`] ||= {
      champion: record.champion,
      role: record.role,
      games: 0,
      wins: 0,
      losses: 0,
    });
    row.games++;
    if (record.win === true) row.wins++;
    if (record.win === false) row.losses++;
  }
  return stats;
}

// 판수는 3판마다 +1(최대 +4), 결과를 아는 경기가 5판 이상이면 승률을 -4~+4로 더한다.
export function recordContribution(stats, championId, role) {
  const row = stats?.[`${championId}:${role}`];
  if (!row) return null;
  const decided = row.wins + row.losses;
  let points = Math.min(4, Math.floor(row.games / 3));
  if (decided >= 5) points += clampPoints(Math.round((shrunkRate(row.wins / decided, decided, 10) - 0.5) * 40), 4);
  const result = decided ? ` · ${row.wins}승 ${row.losses}패 (${metaPercent(row.wins / decided)})` : ' · 결과 미기록';
  return {points, text: `내 기록(${ROLE_NAMES[role] || role}) ${row.games}판${result}`};
}
