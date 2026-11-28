// 개인 기록(.cache/personal-records.json): 롤 클라이언트 밴픽 연동 중 내 픽·포지션·밴과 경기 결과를 이 PC에만 쌓는다.
// - 내 픽 차례가 처음 왔을 때의 보드를 before로 남긴다(추천 평가 Plans 3.2의 입력).
// - 내 픽이 확정되고 게임이 실제로 시작되면 기록한다. 닷지로 밴픽이 끝나면 버린다.
// - 결과 화면(eog-stats-block)의 gameId가 같으면 승패를 붙인다.
// 소환사 이름·PUUID는 받지 않는다. 외부로 보내지 않으며 내보내기·전체 삭제를 제공한다.
import {ROLES} from '../src/ontology.js';
import {readJsonFile, writeJsonFile} from './json-file.mjs';

const IN_GAME = new Set(['GameStart', 'InProgress', 'Reconnect', 'WaitingForStats', 'PreEndOfGame', 'EndOfGame']);
const RESULT_WINDOW_MS = 6 * 60 * 60 * 1000;

export class RecordsStore {
  constructor({file, clock = () => Date.now()}) {
    this.file = file;
    this.clock = clock;
    this.records = [];
    this.pending = null;
  }
  async load() {
    const saved = await readJsonFile(this.file);
    this.records = Array.isArray(saved?.records) ? saved.records : [];
    return this.records;
  }
  save() {
    return writeJsonFile(this.file, {version: 1, records: this.records});
  }
  // 밴픽 세션 한 번 관찰. session은 normalizeChampSelect 결과다.
  observe(gameId, session, patch) {
    if (!gameId || !session?.role) return;
    if (this.pending?.gameId !== gameId) this.pending = {gameId, role: session.role, before: null};
    const own = ROLES.indexOf(session.role);
    if (session.myTurn === 'pick' && !this.pending.before)
      this.pending.before = {
        allies: session.allies.map((id, index) => (index === own ? null : id)),
        enemies: session.enemies,
        bans: session.bans,
      };
    if (session.myPick)
      Object.assign(this.pending, {
        role: session.role,
        champion: session.myPick,
        allies: session.allies,
        enemies: session.enemies,
        bans: session.bans,
        patch: patch || null,
      });
  }
  // 밴픽 화면이 아닐 때 호출한다. 확정된 픽은 게임이 시작됐을 때만 기록하고, 결과 화면이면 승패를 붙인다.
  async afterDraft(lcu) {
    const awaiting = this.records.some(
      record => record.win === null && this.clock() - Date.parse(record.at) < RESULT_WINDOW_MS,
    );
    if (!this.pending && !awaiting) return false;
    const phase = await lcu.gameflowPhase();
    let changed = false;
    if (this.pending) {
      if (this.pending.champion && IN_GAME.has(phase)) {
        const {gameId, ...draft} = this.pending;
        if (!this.records.some(record => record.gameId === gameId)) {
          this.records.push({gameId, at: new Date(this.clock()).toISOString(), ...draft, win: null});
          changed = true;
        }
        this.pending = null;
      } else if (phase && !IN_GAME.has(phase) && phase !== 'ChampSelect') this.pending = null;
    }
    if (phase === 'EndOfGame') {
      const result = await lcu.endOfGame();
      const record = result && this.records.find(row => row.gameId === result.gameId && row.win === null);
      if (record) {
        record.win = result.win;
        changed = true;
      }
    }
    if (changed) await this.save();
    return changed;
  }
  async clear() {
    this.records = [];
    this.pending = null;
    await this.save();
  }
}
