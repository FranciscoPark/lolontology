// 메타 통계 상태와 개인 기록(로컬 서버 모드 전용): 불러오기, 요약 표시, 개인 기록 삭제.
import {$, app, esc, toast} from './app-state.js';
import {isStaticDemo} from './catalog.js';
import {recordStats, scopeLabel} from './meta-stats.js';

const serverMode = () => !isStaticDemo() && location.protocol !== 'file:';
let retryTimer = null;

function metaSummary(meta) {
  if (!meta || meta.status === 'empty')
    return '메타 통계: 아직 수집하지 않았습니다. 공식 데이터 확인 뒤 자동으로 모읍니다.';
  const data = meta.data,
    gate = meta.gate === 'strict' ? '응답으로 확인된 범위만 반영' : '요청 기준 반영(응답에서 지역·티어 미확인 허용)';
  const collected = data
    ? `${data.source} · ${scopeLabel()} · 카탈로그 패치 ${data.championPatch} · ${data.entries.length}개 항목 · ${new Date(data.fetchedAt).toLocaleString('ko-KR')} 수집`
    : '완료된 수집 없음';
  const progress =
    meta.status === 'collecting' && meta.progress
      ? ` · 새로 수집 중 ${meta.progress.done}/${meta.progress.total || '?'}`
      : '';
  const error = meta.error ? ` · 마지막 수집 실패: ${meta.error}` : '';
  return `메타 통계: ${collected} · ${gate}${progress}${error}`;
}

export function renderStats() {
  if (!serverMode()) return;
  $('#meta-summary').textContent = metaSummary(app.meta);
  const decided = app.records.filter(record => typeof record.win === 'boolean').length;
  $('#records-summary').textContent =
    `개인 기록(로컬 서버 .cache/personal-records.json): ${app.records.length}판 · 결과 기록 ${decided}판 · 외부로 보내지 않습니다.`;
}

async function getJson(path) {
  const response = await fetch(path, {signal: AbortSignal.timeout(5000)});
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  return response.json();
}

// onChange: 추천을 다시 그릴 때 호출한다.
export async function loadStats(onChange) {
  if (!serverMode()) return;
  clearTimeout(retryTimer);
  try {
    const [meta, records] = await Promise.all([getJson('/api/meta-stats'), getJson('/api/records')]);
    app.meta = meta;
    app.records = Array.isArray(records.records) ? records.records : [];
    app.recordStats = recordStats(app.records);
    // 수집 중이면 끝날 때까지 1분마다 다시 확인한다.
    if (meta.status === 'collecting') retryTimer = setTimeout(() => loadStats(onChange), 60_000);
  } catch {
    app.meta = null;
  }
  renderStats();
  onChange();
}

export function bindStats(onChange) {
  if (!serverMode()) {
    $('#stats-panel').hidden = true;
    return;
  }
  $('#clear-records').onclick = async () => {
    if (
      !confirm('로컬 서버에 쌓인 개인 기록(내 픽·포지션·승패)을 모두 삭제할까요? 먼저 내보내기로 백업할 수 있습니다.')
    )
      return;
    try {
      const response = await fetch('/api/records', {method: 'DELETE'});
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      toast('개인 기록을 삭제했습니다.');
    } catch (error) {
      toast(`개인 기록 삭제 실패 · ${esc(error.message)}`);
    }
    loadStats(onChange);
  };
}
