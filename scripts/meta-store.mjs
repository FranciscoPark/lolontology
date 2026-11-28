// 메타 통계 스냅샷(.cache/meta-stats.json). Data Dragon 동기화 뒤 같은 시점에 갱신한다.
// 패치가 바뀌었거나 마지막 수집이 24시간보다 오래됐을 때만 다시 모은다. 수집 중에는 마지막 완료본을 계속 쓴다.
import {META_GATES, patchOf} from '../src/meta-stats.js';
import {readJsonFile, writeJsonFile} from './json-file.mjs';

export const META_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export class MetaStore {
  // enabled=false면 저장된 수집본만 쓰고 새로 모으지 않는다(QA·오프라인용, META_AUTO_REFRESH=0).
  constructor({file, collect, gate = 'requested', enabled = true, clock = () => Date.now(), log = console}) {
    this.file = file;
    this.collect = collect;
    this.gate = META_GATES.includes(gate) ? gate : 'requested';
    this.enabled = enabled;
    this.clock = clock;
    this.log = log;
    this.data = null;
    this.running = null;
    this.progress = null;
    this.error = null;
  }
  async load() {
    this.data = await readJsonFile(this.file);
    return this.data;
  }
  status() {
    return {
      status: this.running ? 'collecting' : this.data ? 'ready' : this.error ? 'error' : 'empty',
      gate: this.gate,
      progress: this.progress,
      error: this.error,
      // 수집 장부(matchIds)는 서버에만 둔다.
      data: this.data && {...this.data, matchIds: undefined},
    };
  }
  isFresh(patch) {
    return this.data?.championPatch === patch && this.clock() - Date.parse(this.data.fetchedAt || 0) < META_MAX_AGE_MS;
  }
  refresh(catalog, {force = false} = {}) {
    const patch = patchOf(catalog?.championVersion);
    if (!this.enabled || !patch || this.running || (!force && this.isFresh(patch)))
      return this.running || Promise.resolve(this.data);
    this.progress = {done: 0, total: 0};
    this.running = (async () => {
      const data = await this.collect({
        catalog,
        patch,
        previous: this.data,
        onProgress: (done, total) => (this.progress = {done, total}),
      });
      const snapshot = {...data, championPatch: patch, fetchedAt: new Date(this.clock()).toISOString()};
      await writeJsonFile(this.file, snapshot);
      this.data = snapshot;
      this.error = null;
      this.log.log(
        `메타 통계 갱신: ${data.source} · ${patch} · ${data.entries.length}개 항목 · 실패 ${data.failures}건`,
      );
      return snapshot;
    })()
      .catch(error => {
        this.error = error.message;
        this.log.warn(`메타 통계 갱신 실패: ${error.message}${this.data ? ' · 마지막 수집본 유지' : ''}`);
        return this.data;
      })
      .finally(() => {
        this.running = null;
        this.progress = null;
      });
    return this.running;
  }
}
