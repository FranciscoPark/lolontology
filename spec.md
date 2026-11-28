# Rift Draft 제품 명세

상태: 2026-10-08 1차 범위, 2026-11-28 갱신. Rift Draft는 **개인용 로컬 도구**다(2026-11-28 오너 결정). 공개 서비스 운영과 Riot 제품 등록은 범위 밖이며, 이 문서는 출시 승인을 뜻하지 않는다.

## Purpose

LoL 밴픽과 픽 조합을 사용자가 직접 입력하거나 롤 클라이언트에서 읽어, 사용자 선호·숙련도·개인 기록을 고려한 픽 후보와 선택 픽의 아이템 초안을 보여준다. 최신 패치의 KR·솔로 랭크·골드 메타 통계가 후보를 보완한다.

## Application Structure

The UI has three primary pages that share the same patch-aware ontology and profile:

1. **Ontology** — search champions and items, inspect their typed relationships and evidence, and filter by patch, role, or relation. This is a read-only exploration surface with no arbitrary query language.
2. **Ban-pick** — manually enter bans and both teams' picks, set the user's role, and receive next-pick candidates based on available slots, draft context, champion pool, preference, mastery, and only verified meta statistics. The user chooses the pick.
3. **Items** — choose a champion and draft context to view a patch-valid item build draft, component paths, situational alternatives, and recommendation evidence. Item selection or purchase is never automated.

Navigation, patch/data status, and profile preferences are shared across pages. The app runs as a local web application (`npm start`); a static web demo without server features is also built. In the local version the ban-pick page can read the League client's champ-select session read-only (see **Client Integration**). In-game state (gold, inventory, timers) remains out of scope.

## Architecture

- Build an in-memory JavaScript graph from the currently loaded Data Dragon catalog and reviewed-state editorial annotations. Nodes have typed IDs; relationships are explicit objects with source, patch, and review status where applicable.
- Keep the first version client-side: ontology search, direct-neighbor lookup, draft scoring, and item-template traversal are deterministic JavaScript operations over a bounded catalog. No database, server credentials, import service, or deployment dependency is required.
- Preserve a stable, storage-independent graph contract so a graph database can be added later if shared data, persistent match history, or query volume justifies it. Revisit Neo4j Community Edition or another OSS option at that point, including license and operations review.

## Users And Workflows

1. 메타 통계 범위는 KR·솔로 랭크·골드·최신 패치로 고정돼 있다(아래 Meta Statistics). 수동 OP.GG 조회 양식에서는 다른 조건으로 비교용 조회를 할 수 있다.
2. 밴과 아군·상대의 공개 픽을 수동 입력하고 자신의 역할을 선택한다.
3. 챔피언 풀, 선호도, 자가평가 숙련도를 설정한다.
4. 앱은 아직 픽·밴되지 않고 해당 역할에서 선택할 수 있는 후보를 보여준다. 조합 적합도, 개인 선호, 숙련도, 통계가 반영된 항목과 신뢰 정도를 구별한다.
5. 사용자가 픽을 선택하면 같은 패치의 아이템 정보와 조합을 고려한 아이템 빌드 초안과 상황별 대안을 본다.
6. 메타 통계의 패치가 Data Dragon 최신 패치와 다르거나 표본이 부족하면 추천에 반영하지 않고 그 사유를 표시한다. 수동 OP.GG 조회 결과는 비교용이며 추천에 넣지 않는다.

## Core Rules

- 픽·밴·아이템 구매는 사용자가 결정한다. 수동 입력과 조회가 기본이며, 로컬 실행판은 롤 클라이언트의 밴픽 세션을 읽기 전용으로 받아 입력을 채울 수 있다. 자동 픽·밴·구매와 게임 진행 중 상태 연결은 하지 않는다.
- 챔피언 풀 포함, 선호도, 자가평가 숙련도, 팀 조합, 개인 기록, 메타 통계는 서로 다른 추천 근거로 표시한다. 미입력을 0점 숙련으로 추정하지 않는다.
- 정적 사실, 사람이 작성한 의미 주석, OP.GG 통계, 추천 점수를 각각 출처·버전과 함께 추적한다.
- 메타 통계는 아래 Meta Statistics의 순위 반영 기준을 통과한 것만 반영한다. 응답에서 확인되지 않은 범위를 확인된 것처럼 표시하지 않는다.
- 챔피언/아이템 정보와 구매 제약은 동일한 Data Dragon 버전에서 읽는다. Riot 데이터 버전과 OP.GG 패치 표기는 별도로 보존하고 명시적인 매핑 없이는 비교하지 않는다.
- 표본 수·정의·불확실성이 충분히 확인되지 않은 통계는 승률 개선이나 인과 효과로 표현하지 않는다.
- 알 수 없는 챔피언·효과·통계 범위는 `unknown`으로 표시하며 부재나 0으로 간주하지 않는다.

## Client Integration (LCU, read-only)

로컬 실행판의 밴픽 페이지는 사용자가 **클라이언트 연동**을 켰을 때 같은 PC의 롤 클라이언트(LCU)에서 밴픽 세션을 읽는다.

- 로컬 서버만 클라이언트에 접속한다. 접속 정보는 클라이언트 설치 폴더의 `lockfile`(또는 `LOL_LOCKFILE`)이나 실행 중인 클라이언트 프로세스 인자에서 찾는다.
- 호출은 `GET /lol-champ-select/v1/session`, 개인 기록용 `GET /lol-gameflow/v1/gameflow-phase`와 `GET /lol-end-of-game/v1/eog-stats-block`뿐이다. 픽·밴·채팅 등 클라이언트에 쓰는 API는 호출하지 않는다.
- 브라우저는 로컬 서버의 `/api/lcu/champ-select`를 2초마다 조회한다. 서버는 세션을 챔피언 ID·포지션·밴·내 역할·진행 단계로 줄여 넘기며, 소환사 이름·PUUID 같은 식별 정보는 브라우저로 보내지 않는다.
- 클라이언트가 상대 포지션을 공개하지 않으면 의미 프로필의 주 역할로 추정 배치하고 화면에 "추정"으로 표시한다. 사용자가 고친 슬롯은 세션이 바뀔 때까지 유지한다.
- 클라이언트가 없거나 밴픽 화면이 아니면 오류 대신 상태를 표시하고, 수동 입력은 계속 쓸 수 있다. 웹 데모에서는 이 기능을 숨긴다.

## Meta Statistics

2026-11-28 오너 결정으로 범위와 반영 기준을 고정한다.

- 범위: 지역 KR, 큐 솔로 랭크(`RANKED_SOLO_5x5`), 티어 골드, 패치는 Data Dragon 최신 champion 버전의 major.minor.
- 갱신: 로컬 서버가 Data Dragon을 확인한 직후 같은 패치로 갱신한다. 패치가 바뀌었거나 마지막 수집이 24시간보다 오래됐을 때만 다시 모으고, 수집 중이나 실패 시에는 마지막 완료본을 쓴다.
- 출처: `RIOT_API_KEY`가 있으면 Riot API(league-v4 골드 I~IV 솔로 랭크 플레이어 → match-v5 솔로 랭크 경기)를 직접 집계해 지역(platformId)·큐(queueId)·패치(gameVersion)를 응답으로 확인한다. 티어는 표본 플레이어 기준이다. 키가 없으면 OP.GG MCP `lol_get_champion_analysis`에 `game_mode=ranked`, `tier=gold`로 챔피언·포지션마다 천천히 요청한다. OP.GG는 지역을 보낼 수 없고 응답이 지역·큐·티어를 밝히지 않으며, 패치는 `trends.win.version`으로 확인한다.
- 순위 반영 기준(`META_GATE`): 기본 `requested`는 지역·큐·티어가 응답에서 확인되지 않아도 요청 범위가 위와 같으면 반영하고, 카드에 "요청 기준(응답에서 지역·큐·티어 미확인)"을 표시한다. `strict`는 네 범위가 모두 응답으로 확인돼야 반영한다. 두 방식 모두 패치는 응답으로 확인되고 Data Dragon과 같아야 한다.
- 점수: 표본 30게임 이상만 쓴다. 승률을 500게임 분량의 50% 사전값으로 당긴 뒤 (값 − 0.5) × 200을 ±6점으로 제한한다. 기준에서 빠진 통계는 0점으로 채우지 않고 순위에서 빼며 사유를 표시한다.
- 키는 요청 헤더에만 쓰고 저장·출력·브라우저 전송하지 않는다. 앱은 키를 요구하지 않는다.

## Personal Records

- 로컬 실행판에서 클라이언트 연동이 켜져 있으면, 내 픽 차례가 처음 왔을 때의 보드(아군·상대·밴)와 확정한 챔피언·포지션·최종 보드·패치를 기록한다. 게임이 실제로 시작됐을 때만 저장하고(닷지 제외), 결과 화면의 같은 gameId에서 승패를 붙인다.
- 로컬 파일 `.cache/personal-records.json`에만 저장한다. 소환사 이름·PUUID는 받지 않고 외부로 보내지 않는다. 화면에서 내보내기(JSON)와 전체 삭제를 제공한다.
- 추천 점수에는 같은 챔피언·포지션의 판수(3판마다 +1, 최대 +4)와, 결과를 아는 경기가 5판 이상일 때 승률(−4~+4)을 메타 통계와 별개의 근거로 더한다.
- 평가(Plans 3.2): 기록의 내 픽 차례 보드로 추천을 다시 계산해 실제 픽의 순위로 Recall@K·MRR을 낸다. 개인 기록 근거는 그 경기 이전 기록만 써서 정답이 새지 않게 한다.

## Data And Contracts

- 정적 게임 데이터: Data Dragon의 지역 realm과 같은 패치에서 읽은 champion/item 데이터.
- 온톨로지: JavaScript `Map` 기반 `Champion`, `Role`, `Trait`, `Item`, `Patch`, `Ability`, `Effect` 노드와 `PLAYS_ROLE`, `HAS_TRAIT`, `BUILDS_FROM`, `HAS_BUILD_CANDIDATE`, `AVAILABLE_IN`, `HAS_ABILITY`, `APPLIES_EFFECT`, `MITIGATES` 관계. 상황별 대안 아이템은 상대 챔피언 → 효과 → 대응 효과 → 아이템 경로 탐색으로 고른다. Graph identity is stable within an entity type; patch-specific facts and estimates retain their own version/scope.
- Graph access: typed pure functions for ontology search/neighborhood and role-specific item candidates. Bound result count and relationship depth; validate entity type, IDs, and patch against the loaded catalog.
- OP.GG 외부 응답: 허용된 MCP 읽기 도구만 호출한다. 내부 통계 객체에 source, fetchedAt, requestedScope, returnedScope, statisticDefinition, sampleSize, providerVersion을 보존한다. 실제 응답에 없는 값은 추측해 채우지 않는다.
- 사용자 로컬 설정: 밴픽 상태, 역할, 선택 챔피언 풀, 선호도, 자가평가 숙련도 및 조회 조건(브라우저). 개인 기록과 메타 통계(로컬 서버 `.cache`). 저장 항목과 OP.GG로 보내는 조회 필드를 화면에 알리고 사용자가 모두 지울 수 있게 한다.
- 추천 출력: 후보 챔피언/아이템, 근거별 기여, 패치/통계 범위, 데이터 신선도, 한계와 대안.

## Non-Goals

- 게임 진행 중 상태(골드·인벤토리·타이머) 연동, 라이브 오버레이. 클라이언트 연동은 위의 밴픽 세션 읽기로 한정한다.
- 게임 클라이언트에 행동을 쓰거나 사용자를 대신한 픽·밴·구매.
- Riot 계정 로그인/개인 프로필 수집, 숨겨진 상대 정보 또는 계정 추적.
- 공개 서비스 운영, Riot 개발자 포털 제품 등록, 유료화·광고. 개인용 로컬 도구이며 웹 데모는 API 키 없이 공개 정적 데이터만 쓰는 비상업 시연이다.
- 학습 모델이나 추천이 승률을 높인다는 주장.
- 수동 검토 없이 LLM이 생성한 효과·상성 주석을 사실로 채택하는 기능.

## Open Decisions

- Riot API 개인 키 발급 여부(오너). 키가 없으면 OP.GG 요청 기준으로 동작한다.
- 챔피언 주석 초안(129명)과 포지션별 차이의 사람 검토.
- 현재 규모에서 클라이언트 메모리 그래프가 충분한지 사용성·성능으로 확인한다(2026-11-28 `npm run bench`: 픽 추천 p95 1ms 미만). 공유 상태/다중 사용자 요구가 생길 때 DB 도입을 다시 결정한다.

## Links

- [Riot LoL Developer Docs](https://developer.riotgames.com/docs/lol)
- [OP.GG MCP](https://op.gg/open-source/opgg-mcp)
- [현재 구현/검증 기록](docs/implementation-status.md)
- [구현 계획](Plans.md)
