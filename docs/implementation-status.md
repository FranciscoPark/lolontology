# 1차 구현 기록

## 현재 구현

- 온톨로지 / 밴픽 / 아이템 세 페이지 내비게이션.
- 브라우저 JavaScript의 typed `Map` graph: Champion, Item, Ability, Role, Trait, Patch 노드와 역할·특성·스킬·아이템 조합·빌드 후보 관계.
- 챔피언/아이템 이름·ID 검색, 패치·역할·관계 유형 필터, 직접 연결 관계와 출처/검토 상태 표시, patch mismatch 차단. 아이템 카드는 조합 후보의 반대 방향 관계도 표시한다.
- 로컬 저장 항목·OP.GG 전송 항목 안내와 이 브라우저의 저장 데이터 전체 삭제 버튼.
- 기존 수동 밴픽, 선호도·자가평가 숙련도, 규칙 기반 픽 추천 및 아이템 초안을 세 페이지에 연결.
- 의미 프로필이 없는 챔피언은 내 챔피언 풀에 있을 때만 `데이터 부족` 후보로 표시한다. 역할 가산점·조합 규칙 없이 개인 입력만 반영하고 역할 확인 주의 문구를 붙인다.
- 그래프는 노드별 인접 인덱스로 관계를 조회한다. 관계 그래프는 이웃을 최대 24개까지 그리고 전체 개수를 함께 표시한다.
- 온톨로지 빌드 후보는 prototype/editing 템플릿임을 표시하며 patch-validated로 주장하지 않는다.
- 로컬 백엔드는 `.cache/riot-data.json`에 Data Dragon snapshot을 원자 저장한다. champion/item version ID를 독립 관리하며 시작 시·6시간마다 realm을 확인한다. 브라우저는 백엔드의 마지막 스냅샷을 읽고 수동 새로고침은 백엔드에 즉시 확인을 요청한다.
- 패시브/QWER 스킬은 champion version으로 구분해 백엔드에 챔피언별 지연 저장한다. 캐시 miss일 때만 상세 JSON을 요청하며 champion version 변경 시 스킬 캐시를 폐기한다.
- 추가 npm 의존성이나 DB는 없다. 오프라인에서는 브라우저의 마지막 정상 snapshot 또는 명시적인 예제 catalog를 사용한다.
- OP.GG 조회 기능은 기존 로컬 proxy를 유지한다. champion analysis item build는 patch scope를 모르는 별도 통계 영역에 표시하고, 픽 점수에는 반영하지 않는다.
- 웹 데모: `npm run build:pages`가 서버 없이 동작하는 `site/`를 만들고 `.github/workflows/pages.yml`이 GitHub Pages에 배포한다. 서버 전용 기능(OP.GG, 클라이언트 연동)은 숨긴다.
- 롤 클라이언트 밴픽 세션 읽기(`scripts/lcu.mjs`, `src/client-sync.js`): 로컬 서버가 `GET /lol-champ-select/v1/session`만 호출하고 챔피언 ID·포지션·밴·내 역할만 브라우저로 넘긴다. 상대 포지션은 추정으로 표시한다.
- OP.GG 상성 참고(`src/opgg-counters.js`): 상위 후보 3명의 전체 승률과 강한·약한 상대 상위 3명을 카드에 붙이고 점수에는 넣지 않는다.
- 포지션별 의미 주석(`src/role-overrides.js`)과 역할별 주력 챔피언 등록(`src/role-mains.js`).
- 메타 통계(Plans 3.1): KR·솔랭·골드·최신 패치 고정. Data Dragon 확인 뒤 OP.GG MCP(기본) 또는 Riot API(`RIOT_API_KEY`)로 모아 `.cache/meta-stats.json`에 저장하고, `META_GATE`(기본 `requested`) 기준을 통과한 것만 ±6점 근거로 쓴다.
- 개인 기록(Plans 7.7): 클라이언트 연동 중 내 픽·포지션·밴·승패를 `.cache/personal-records.json`에 쌓아 별도 근거로 쓰고, `npm run evaluate -- --records`로 Recall@K·MRR을 낸다.

## 검증 상태

- 2026-11-28 최종 (패치 16.23.1): `npm run check`, `npm test` (140 tests), `npm run smoke`, `npm run qa`(21개 흐름), `npm run validate-data`(템플릿 아이템 56개·프로필 173명), `npm run evaluate`, `npm run bench` 통과. 아래 2026-11-08 이전 항목은 당시 기록이다.
- 2026-11-28: `npm run bench`가 평가 시나리오 212개로 픽 추천과 아이템 초안 계산 시간을 잰다. Apple M4 로컬에서 두 패치 모두 그래프 생성 약 3–4ms, 픽 추천 p95 약 0.1ms, 아이템 초안 p95 0.02ms 이하였다. `docs/system-contract.md`의 랭킹 p95 300ms 목표 안이다. 화면 렌더링 시간은 포함하지 않는다.
- 2026-11-08 최종: `npm run check`(전체 JS 문법 + ESLint + Prettier), `npm test` (104 tests), `npm run build`, `npm run smoke`, `npm run qa`(17개 흐름), `npm run validate-data`, `npm run evaluate` 통과.
- 2026-11-08: 이전 `dist/index.html`은 `build.mjs`가 `graph.js`·`opgg-build.js`를 번들하지 않아 시작 직후 `createOntology is not defined`로 중단됐다. 번들러가 import 그래프를 따르도록 고쳤고 번들 계약 테스트와 headless Chrome smoke를 추가했다.
- 2026-11-08: 일반 터미널에서 `npm start`가 기동했고 KR realm 16.22.1 동기화(173 champions, 863 items), `/api/game-data`, `/api/champion-abilities`, `/api/opgg/tools` 응답을 확인했다. 아래 `listen EPERM` 기록은 2026-10-08 작업 환경의 제약이며 현재는 해소됐다.
- 2026-11-08: headless Chrome으로 서버 모드 화면의 공식 데이터 표시, 새로고침 시 로컬 상태 복원, 미주석 풀 챔피언 후보 선택→아이템 페이지 이동, 패치 노드 그래프 상한, 아이템 검색을 확인했다. 콘솔 오류는 없었다.
- 2026-11-08: `npm run qa`로 headless Chrome에서 14개 사용자 흐름을 통과했다. 역할 변경, 밴·픽 입력, 중복 방지, 추천 제외, 숙련도 반영(오리아나 41→65), 픽→아이템 이동, 새로고침 복원, 초기화, OP.GG 연결 실패 표시, 백엔드 실패 시 저장 카탈로그 유지, 저장 데이터 전체 삭제 후 reload 미복구, 온톨로지 빈 결과·미주석·패치 불일치 상태가 포함된다.
- 2026-11-08: OP.GG 실응답 fixture를 `tests/fixtures/opgg/`에 저장했다. 응답의 `class Data:` 선언 순서가 기존 파서의 고정 순서와 달라 4·5·6번째·마지막 아이템 그룹 라벨이 어긋났고, 요약 통계를 함께 요청하면 모든 그룹이 밀렸다. 파서가 선언 이름으로 매핑하도록 고쳤다. 필터별 범위 판정은 [opgg-item-build-contract.md](opgg-item-build-contract.md)에 있다.
- 2026-11-08: OP.GG 응답을 `src/meta-estimate.js`의 `MetaEstimate`로 정규화한다. 요청 범위와 응답이 밝힌 범위를 분리하고, 응답에 없는 범위는 `unknown`, 보낼 수 없는 범위는 `not-requestable`로 둔다. 요청값을 반환 범위로 복사하지 않고 없는 통계를 0으로 채우지 않는다. 모든 범위가 확인되기 전에는 `usableForRanking=false`와 차단 사유를 붙인다. 응답 텍스트는 `src/opgg-text.js`의 선언 기반 파서로만 읽는다.
- 2026-11-08: OP.GG 결과 화면은 범위 표(요청/응답/판정), 트렌드 패치 표기 주의, 라인 메타 표, 추천 미반영 사유를 표시한다. 중괄호 안 쉼표를 포함한 필드 표기가 요청에서 잘리던 문제와, 필수 게임 모드가 비어 양식 제출이 조용히 막히던 문제를 고쳤다. `npm run qa`가 실제 OP.GG 라인 메타·챔피언 분석 조회와 아이템 페이지 통계 빌드 표시까지 검사한다(16개 흐름).
- 2026-11-08: 로컬 서버를 `createServer`로 분리해 테스트한다(`tests/serve.test.js`). 정적 파일은 `index.html`과 `src/`만 제공하고 경로 탈출·숨김 파일을 403으로 막는다. API는 `127.0.0.1`·`localhost` Host와 같은 Origin만 허용하고 오류를 JSON으로 돌려준다. 입력 오류는 400/413/415, 빈도 초과는 429, 외부 장애는 502로 구분한다. OP.GG 요청 본문은 `tool`·`arguments`만 받으며 엔드포인트 등 다른 항목은 거부한다. OP.GG MCP README에는 호출 제한·약관이 없어(라이선스 MIT) 프록시를 분당 20회로 제한했다. 소환사 프로필 도구는 허용 목록에 넣지 않는다.
- 2026-11-08: `npm run validate-data`가 저장된 스냅샷에서 템플릿·상황별 아이템 43개의 존재·구매 가능 여부와 프로필 44명을 검사한다. 16.22.1에서 모두 통과했다.
- 2026-11-08: 아이템 페이지가 편집 템플릿과 OP.GG 통계 빌드를 같은 Data Dragon 아이템 패치에서만 비교한다(`src/build-compare.js`). 챔피언이나 아이템 패치가 다르면 비교하지 않는다. 템플릿 초안은 템플릿·상대 조합·개인 입력 근거를 따로 표시하고, 숙련도는 아이템 선택에 반영하지 않는다고 밝힌다. 16.22.1 실조회에서 아리 템플릿 코어 5개 중 4개가 통계 응답에 있었다.
- 2026-11-08: 상황별 대안 아이템을 엔진의 조건문 대신 온톨로지 경로로 고른다. `Effect` 노드(회복, 회복 감소, 마법 피해, 마법 저항력, 전방 내구도, 마법·방어구 관통)와 `APPLIES_EFFECT`·`MITIGATES` 관계를 편집 프로필·효과 주석에서 만들고, `counterItemCandidates`가 상대 → 위협 효과 → 대응 효과 → 아이템 경로를 따라간다. 대안 카드의 근거에 사용한 경로를 표시한다. 리팩터링 전후 `buildDraft` 결과를 2,820개 조합에서 비교해 차이가 없음을 확인했다. 순환 import를 피하려고 템플릿·구매 판정을 `src/templates.js`로 분리했다.
- 2026-11-08: 821줄이던 `src/app.js`를 공유 상태(`app-state.js`)와 페이지별 화면 모듈(`view-*.js`)로 나눴다. 진입점은 74줄이다. 긴 HTML 템플릿은 카드·행·노드 단위 함수로 나눴지만 템플릿 문자열 자체가 긴 줄은 남아 있다. 분리 후 `npm run smoke`와 `npm run qa` 17개 흐름이 통과했다.
- 2026-11-08: `npm run evaluate`가 16.20.1·16.22.1 두 패치에서 고정 12개와 시드 고정 생성 200개 시나리오를 평가한다. 두 패치 모두 제약 위반 0건이다. 근거 그룹 ablation에서 조합 규칙을 빼면 상위 3명 Jaccard가 0.55로 떨어지고, 개인 입력을 빼면 주력 챔피언 평균 순위가 1.06에서 4.74로 내려간다. Recall@K·NDCG는 실제 선택 레이블이 없어 산출하지 않는다. 결과는 [evaluation-report.md](evaluation-report.md)에 있다.
- 성능 관측(16.22.1, 로컬): 그래프 1,054 노드·6,965 관계 생성 약 4ms. 아이템 전체 검색은 인접 인덱스 도입 전 약 193ms에서 약 2ms로 줄었다.
- Data Dragon backend store tests cover independent version IDs, atomic snapshot persistence/reload, lazy ability cache, patch invalidation, and last-known-good behavior after a failed update.
- Graph tests cover ability relationships and independent champion/item patch filtering as well as existing relation, unknown-annotation, recipe/build-candidate, role filter, and result-bound behavior.
- 외부 공개 확인: [KR realm](https://ddragon.leagueoflegends.com/realms/kr.json)의 현재 Data Dragon 버전은 `16.20.1`; [해당 버전 아이템 JSON](https://ddragon.leagueoflegends.com/cdn/16.20.1/data/ko_KR/item.json)은 HTTP 200과 870개 항목을 반환하며 ID `1055`, `6655`가 존재한다. 브라우저 공개 조회 결과이며 앱의 로컬 런타임 적재 검증과는 구분한다.
- [OP.GG 공식 README](https://github.com/opgginc/opgg-mcp/blob/main/README.md)와 공개 MCP `tools/list`에서 endpoint, Streamable HTTP 및 현재 조회 schema를 확인했다. `lol_get_champion_analysis`는 `game_mode`, `champion`, `position`, `desired_output_fields`가 필수이고 `tier`는 선택이다. `lol_list_lane_meta_champions`는 `desired_output_fields`가 필수이며 포지션만 선택할 수 있다. 두 도구 모두 지역·패치 필터가 없고, 언어 설정은 지역 필터가 아니다.
- 화면의 OP.GG 조회 form은 live schema로부터 enum/필수 필드와 `desired_output_fields` 선택지를 만든다. 공개 읽기 조회로 Ahri/ranked/mid 표본의 승률·픽률·밴률과 아이템 빌드 항목의 `ids`, `play`, `win`, `pick_rate`를 확인했다. 통계 빌드는 아이템 페이지에 별도 표시하며 픽 점수에는 반영하지 않는다. 응답은 지역·패치를 명시하지 않으므로 그 통계 범위는 미확인으로 남긴다.
- (2026-10-08 기록, 2026-11-08 해소) 실제 브라우저 렌더링 및 로컬 서버 smoke test: 당시 작업 환경에서 `npm start`가 `listen EPERM`으로 거부되고 Data Dragon 요청도 `fetch failed`여서 미검증. 일반 사용자 터미널에서 서버 재시작 후 확인이 필요하다.
- 2026-10-08 공개 read-only OP.GG MCP 호출에서 champion analysis item 경로와 class-style `Data/CoreItems` 응답을 확인했다. UI는 item field paths를 요청하고 ID, pick rate, play, win을 읽어 현재 Data Dragon 아이템 ID와 상점/맵 조건으로 검증한 뒤 별도 표시한다. API 응답이 일반 JSON이 아니라 class-style text라서 adapter는 관측된 문법만 parse하며 `eval`하지 않는다. parser fixture tests cover core, boots, starter, 4/5/6th and last item groups, and omission of invalid IDs.
- OP.GG MCP tool discovery와 통계 tool call은 공개 브라우저 경로에서 성공했다. 2026-11-08 로컬 proxy의 `tools/list`와 Data Dragon backend HTTP 경로도 확인했다. 로컬 proxy를 통한 `tools/call` 화면 흐름은 `npm run qa`가 실제 OP.GG 조회로 검사한다.
- 전략적 추천 품질, 최신 패치 템플릿 적합성: 미검증.

## 현재 주장할 수 있는 결과

현재 카탈로그 규모에서는 일반 JavaScript 객체 그래프로 화면의 검색과 직접 관계 조회, 아이템 template 경로를 처리한다. 데이터베이스는 필요하지 않다. 다중 사용자 공유 상태, 영속 match history, 데이터/응답 규모의 한계가 확인되면 그래프 DB를 다시 평가한다.

## 2026-11-28 마무리

오너가 정한 완성 기준(개인용 로컬 도구, GitHub 사이드 프로젝트로 보여 줄 수 있는 상태)에 맞춰 정리했다.

### 한 것

- 문서를 실제와 맞췄다. Plans: 완성 기준과 메타 통계·개인 기록 결정, 6.7·3.1·2.5 완료, 7.5(역할별 주력 챔피언)·7.6·7.7 추가, 현재 상태·테스트 수 갱신, 5.1 범위 밖. spec: LCU 밴픽 세션 읽기(Client Integration), Meta Statistics, Personal Records를 정식 범위로 두고 Non-Goals를 게임 진행 중 상태로 좁힘. README: 낡은 원격 저장소·Pages 설정 문구 정리, 상단에 소개·스크린샷·실행 방법·환경 변수·구조 요약.
- 메타 통계 출처 조사와 3.1 구현: OP.GG(키 불필요, 요청 기준)를 기본으로, `RIOT_API_KEY`가 있을 때만 Riot API 집계. 패치 불일치·표본 부족은 순위에서 빼고 사유 표시. OP.GG 수집은 5초 간격.
- 개인 기록: 롤 클라이언트 밴픽에서 내 픽·포지션·밴·승패를 로컬 파일에 쌓고, 추천 근거·카드 표시·내보내기·삭제를 붙였다.
- 3.2 평가 경로: 개인 기록을 정답으로 Recall@K·MRR을 내는 `evaluateRecords`와 fixture 테스트.
- 랭킹 지연 측정: `docs/system-contract.md`의 "아직 벤치마크 없음"을 `npm run bench`로 해소했다(위 검증 상태).
- 온톨로지 카드가 피해 유형·빌드 계열을 내부 키(`physical`, `supporttank`)로 보이던 것을 한국어 이름으로 바꿨다.
- 이 문서의 낡은 항목(로컬 proxy `tools/call` 미확인, 끝난 "다음 필수 작업")과 사용 가이드의 저장소·데모 주소를 고쳤다.
- 스크린샷 `docs/images/banpick.png`, `items.png`, `ontology.png`를 로컬 서버(패치 16.23.1, 예시 조합)에서 찍었다.

### 하지 않은 것과 이유

| 항목 | 이유 |
|---|---|
| 챔피언 주석 초안 검토 (Plans 2.2·7.4) | 사람 검토 항목이다. 상태를 바꾸지 않았다. |
| Riot API 실제 호출 검증 | 키가 없다. 키를 요구하지 않는다는 지시에 따라 league·match 응답 fixture로만 검증했다. |
| OP.GG 메타 통계 전체 수집 1회 실행 | 약 220회 호출·20분이 걸리고, 이 PC 자원이 부족해 다른 작업과 겹치지 않게 하라는 지시가 있었다. 수집·저장·반영은 fake client 테스트와 QA fixture로 확인했다. 첫 `npm start`에서 자동으로 모인다. |
| 3.2 실제 Recall@K 수치 | 개인 기록이 아직 없다. 기록이 쌓이면 `npm run evaluate -- --records`로 낸다. |
| 메타 기여 ablation | 평가 시나리오에 시점별 메타 통계 스냅샷이 없다. |
| 스크린샷의 메타 통계 표시 | 실제 수집본이 없는 상태에서 가짜 통계를 화면에 넣어 찍지 않았다. |
| Riot 제품 등록·공개 서비스 (Plans 5.1) | 개인용 도구라 범위 밖이다. |
| 1% 픽률 포지션 추가, 혼합 피해 5건 재분류 (real-data-report) | 주석 판단이라 사람 검토 항목과 같이 다룬다. |
| 템플릿 문자열의 긴 줄 분해 (6.4 잔여) | 동작 변화가 없는 정리이고 Prettier·ESLint 기준은 통과한다. |
