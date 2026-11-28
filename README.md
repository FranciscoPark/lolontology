# Rift Draft

리그 오브 레전드 밴픽 단계에서 **다음 픽 후보**와 **아이템 초안**을 보여 주는 개인용 로컬 도구.

지금 입력된 아군·상대 조합, 내 챔피언 풀·선호도·자가평가 숙련도, 롤 클라이언트에서 쌓은 내 기록, 최신 패치 메타 통계(KR·솔로 랭크·골드)를 근거별로 나눠 점수를 매기고, 각 후보가 왜 올라왔는지 함께 보여 준다. 픽과 구매는 사용자가 정한다.

- 웹 데모(서버 기능 없음): https://franciscopark.github.io/lolontology/
- 처음 쓴다면 [사용 가이드](docs/user-guide.md)부터 보세요.

![밴픽 페이지: 현재 밴·픽 보드와 근거가 펼쳐진 다음 픽 후보](docs/images/banpick.png)

| 아이템 초안 | 온톨로지 탐색 |
|---|---|
| ![선택한 챔피언의 아이템 초안과 상황별 대안](docs/images/items.png) | ![챔피언·아이템 관계 그래프](docs/images/ontology.png) |

스크린샷은 2026-11-28 로컬 실행판(패치 16.23.1, 예시 조합)에서 찍었다. 메타 통계를 아직 모으지 않은 상태라 후보 카드에 메타 기여가 없다.

## 무엇을 하나

- **밴픽 추천:** 역할 프로필, 챔피언 풀·선호도·숙련도, 조합 보완(전방·이니시·보호·웨이브 정리·피해 유형), 맞라인 성향, 내 기록, 메타 통계를 항목별 점수로 더한다. 점수는 조합 적합 점수이며 승률 예측이 아니다.
- **아이템 초안:** 챔피언·포지션별 빌드 유형 템플릿과 상대 조합에 따른 신발·상황별 대안. 대안은 온톨로지 경로(상대 효과 → 대응 효과 → 아이템)로 고르고 그 경로를 보여 준다.
- **온톨로지 탐색:** Data Dragon 카탈로그와 편집 주석을 JavaScript 객체 그래프로 만들어 챔피언·아이템·역할·효과 관계를 검색하고 그래프로 본다.
- **롤 클라이언트 연동(로컬):** 밴픽 세션을 읽기 전용으로 받아 보드를 채우고, 내 픽·포지션·승패를 이 PC에만 기록한다.
- **메타 통계(로컬):** 최신 패치의 KR·솔로 랭크·골드 통계를 Data Dragon 동기화 때 함께 모은다. 기본 출처는 OP.GG MCP이고, `RIOT_API_KEY`가 있으면 Riot API로 직접 집계한다.

## 실행

Node.js 20.11 이상. 실행에는 외부 npm 의존성이나 데이터베이스가 필요 없다.

```sh
git clone https://github.com/FranciscoPark/lolontology.git
cd lolontology
npm start            # http://127.0.0.1:4173
```

로컬 서버만 수신한다. Data Dragon 동기화, OP.GG 조회, 메타 통계 수집, 롤 클라이언트 연동은 이 서버가 담당한다. 개발 도구(ESLint, Prettier)는 `npm install`로 설치한다. GitHub Actions CI(`.github/workflows/ci.yml`)가 PR·push마다 검사·테스트·평가·빌드·smoke를 실행한다.

### 메타 통계와 개인 기록 설정

| 환경 변수 | 기본값 | 내용 |
|---|---|---|
| `RIOT_API_KEY` | 없음 | 있으면 메타 통계를 Riot API(league-v4 골드 솔로 랭크 → match-v5)로 집계한다. 키는 요청 헤더에만 쓰고 저장·출력하지 않는다. 개발 키는 24시간마다 만료된다. |
| `RIOT_PLAYERS_PER_DIVISION` · `RIOT_MATCHES_PER_PLAYER` | 25 · 10 | Riot 집계 표본 크기. 같은 패치 안에서는 다음 수집 때 표본을 이어서 쌓는다. |
| `META_GATE` | `requested` | `requested`: 응답이 지역·큐·티어를 밝히지 않아도 요청 범위가 KR·솔랭·골드면 순위에 넣는다(2026-11-28 오너 결정). `strict`: 응답으로 확인된 범위만 넣는다. 패치는 두 방식 모두 Data Dragon과 같아야 한다. |
| `META_AUTO_REFRESH` | `1` | `0`이면 저장된 수집본만 쓰고 새로 모으지 않는다. |
| `RIFT_LOCAL_DIR` | `.cache` | 메타 통계·개인 기록 파일 위치. |
| `LOL_LOCKFILE` | 설치 경로 자동 탐색 | 롤 클라이언트 `lockfile` 경로. |

OP.GG 수집은 챔피언·포지션마다 5초 간격으로 약 220회 호출해 20분 안팎이 걸린다. 패치가 바뀌었거나 마지막 수집이 24시간보다 오래됐을 때만 다시 모으며, 그동안은 마지막 수집본을 쓴다.

## 구조 요약

```text
브라우저 (index.html + src/*.js, 번들러 없이 ES 모듈)
  온톨로지 / 밴픽 / 아이템 페이지 ── engine.js(점수·아이템 초안) ── graph.js(객체 그래프) ── ontology.js·champion-drafts.js(편집 주석)
        │ fetch /api/*
로컬 서버 (scripts/serve.mjs, 127.0.0.1 전용)
  Data Dragon 스냅샷 ─ meta-store(OP.GG MCP / Riot API) ─ records-store(개인 기록) ─ lcu.mjs(롤 클라이언트 읽기 전용)
        │ .cache/*.json (이 PC에만 저장)
```

파일별 설명은 아래 [구조](#구조)에 있다.

## 웹 데모 (GitHub Pages)

`npm run build:pages`는 서버 없이 볼 수 있는 데모를 `site/`에 만든다. `site/`는 단일 HTML과, 빌드할 때 받은 Data Dragon 카탈로그(`game-data.json`)로 이루어진다.

| 기능 | 웹 데모 |
|---|---|
| 밴픽 추천·아이템 초안·온톨로지 그래프 | 동작 (배포 시점 공식 카탈로그) |
| 챔피언 스킬 | 브라우저가 Data Dragon에서 직접 받음 |
| OP.GG 조회·메타 통계·클라이언트 연동·개인 기록 | 꺼짐. 로컬 서버가 필요하므로 `npm start`로만 사용 |

`.github/workflows/pages.yml`이 `main`에 push할 때, 매주 월요일(새 패치 반영), 수동 실행할 때 다시 빌드·배포한다. `npm run smoke:site`는 `site/`를 정적 HTTP로 열어 데모 모드를 확인한다.

### 고지와 정책

개인용 비상업 사이드 프로젝트다. Riot 제품 등록과 공개 서비스 운영은 범위 밖이다. 화면 푸터에 다음 고지를 넣었다.
- Riot Games 표준 비보증 문구 (영문 원문과 한글 번역)
- 비상업 팬 프로젝트이며 광고·결제가 없다는 안내
- 추천은 참고용 초안이며 결과를 보장하지 않는다는 안내
- 계정·소환사 정보를 받지 않고, 입력은 브라우저와 이 PC에만 저장된다는 안내
- 데이터 출처(Riot Data Dragon, © Riot Games)
- OP.GG와 제휴 관계가 없다는 안내

웹 데모는 Riot API 키 없이 공개 정적 데이터(Data Dragon)만 쓴다. 소환사 조회 도구는 개인정보 때문에 허용 목록에서 뺐다. `RIOT_API_KEY`는 로컬 실행판에서 사용자가 직접 넣을 때만 쓴다.

## JavaScript 온톨로지

온톨로지는 `src/graph.js`에서 현재 Data Dragon 카탈로그와 검토 상태가 기록된 편집 프로필을 노드·관계로 조립한다. 검색과 관계 탐색, 아이템 빌드 후보 조회는 모두 브라우저의 JavaScript에서 처리한다. 고정된 소규모 카탈로그와 개인 밴픽에는 DB 서버·자격 증명·시드 절차가 필요 없다.

전체 champion/item 데이터는 로컬 백엔드가 KR realm을 확인해 자동으로 갱신하고 `.cache/riot-data.json`에 저장한다. Champion과 Item Data Dragon 버전 ID는 따로 추적하며, 서버 시작 때와 6시간 간격으로 버전을 확인한다. 브라우저는 실행 시 백엔드의 마지막 정상 스냅샷을 읽고, 버튼을 누르면 서버가 즉시 Riot 버전을 확인한다. 챔피언 스킬은 champion 버전으로 관리하고, 브라우저나 백엔드에 캐시되지 않은 챔피언을 열 때만 상세 데이터를 요청한다. 패치가 바뀌면 백엔드가 이전 스킬 캐시를 폐기하고 새 버전의 스킬을 필요 시 다시 가져온다. 오프라인에서는 마지막 브라우저 저장본 또는 예제 데이터로 동작한다. OP.GG 조회도 로컬 서버 proxy를 사용한다.

추후 데이터량, 다중 사용자 공유, 서버 측 이력·통계 질의가 커지면 동일한 노드/관계 계약을 그래프 DB로 옮길 수 있다. 지금은 Neo4j를 선택하지 않는다.

서버 없이 화면을 여는 방법:

```sh
npm run build
open dist/index.html
```

`dist/index.html`은 서버 없이 실행하는 수동 추천용 단일 파일이며, 백엔드 기반 최신 공식 데이터와 OP.GG 조회는 `npm start`가 필요하다. 네트워크가 없으면 외부 글꼴·공식 데이터·아이콘 대신 기본 글꼴과 예제 또는 마지막 브라우저 저장 데이터로 동작한다.

## 사용 흐름

1. 내 역할을 선택하고 아군·상대 픽, 밴한 챔피언을 입력한다.
2. **내 챔피언 풀 · 편집**에서 플레이할 챔피언을 추가하고 선호도·숙련도·플레이 역할을 개별 설정한다. 플레이 역할을 지정하면 그 챔피언은 지정한 역할에서만 후보가 된다.
3. 선호도는 보통/선호/최선호, 숙련도는 미입력/연습 중/기본 가능/익숙함/주력으로 구분한다. 숙련도는 자가평가이며 Riot mastery 점수로 위장하지 않는다.
4. 후보의 근거와 한계를 확인한 뒤 **이 픽 선택**을 누른다. 앱의 내 역할 슬롯에 반영되며 게임 클라이언트를 조작하지 않는다.
5. 시작·신발·코어 후보와 상대 회복/피해 성향에 따른 교체 후보를 비교한다.
6. 백엔드는 KR realm의 챔피언·아이템 버전을 따로 확인하고 최신 카탈로그를 저장한다. 화면의 **최신 데이터 새로고침**은 백엔드에 즉시 확인을 요청한다. 현재 적용된 두 버전과 마지막 저장 시각을 화면에서 확인한다.

초기화는 밴·픽만 지우며 챔피언 풀·선호도·숙련도·조회 조건은 유지한다. **예시 조합**은 시연을 위해 예시 챔피언 풀과 자가평가도 함께 채운다.

## 추천 범위

- 의미 프로필: 현재 카탈로그 173명 전원. 44명은 prototype, 129명은 사람 검토 전 초안(`src/champion-drafts.js`, `editorial-draft-v1`)이다. 이후 새로 출시돼 의미 주석이 없는 챔피언은 사용자가 내 챔피언 풀에 넣었을 때만 `데이터 부족` 후보로 표시한다. 이때 역할 가산점과 조합 규칙은 적용하지 않고 풀·선호도·숙련도만 반영하며, 해당 역할에서 플레이하는 챔피언인지 사용자가 확인해야 한다. 아이템 초안은 포지션·Data Dragon 태그 기반 일반 템플릿으로 제한해 표시한다.
- 온톨로지 페이지는 전체 Champion/Item catalog를 검색하고 패치, 역할, 관계 유형으로 필터링한다. 역할·효과 같은 의미 관계는 prototype·초안 프로필에서 생성하며 검토 상태를 함께 표시한다. 메타 통계는 온톨로지에 넣지 않고 추천 점수의 별도 근거로만 쓴다.
- 픽 점수 = 역할 기본값 + 챔피언 풀 + 선호도 + 자가평가 숙련도 + 조합 보완·맞라인 규칙 + 내 기록(0~+8) + 메타 통계(−6~+6). 승률 예측이나 학습된 가치 함수가 아니다.
- 메타 통계 기여는 승률을 500게임 분량의 50% 사전값으로 당긴 뒤 ±6점으로 제한한다. 패치가 Data Dragon과 다르거나 표본이 30게임 미만이면 0점으로 채우지 않고 순위에서 빼며 카드에 사유를 표시한다. OP.GG 출처는 '요청 기준(응답에서 지역·큐·티어 미확인)'으로 표시한다.
- 내 기록 기여는 같은 챔피언·포지션 판수(3판마다 +1, 최대 +4)와, 결과를 아는 경기가 5판 이상일 때 승률(−4~+4)이다.
- 게임 진행 중 골드·아이템·경기 상태의 수집은 없다.
- 기본 아이템 초안은 유형별 예제 템플릿이다. OP.GG 챔피언 분석을 수동 조회하면 응답된 아이템 조합·픽률·표본 수를 별도 표시하고, 아이템 ID는 현재 Data Dragon 패치에서 구매 가능한지 확인한다. OP.GG 응답은 통계 패치를 검증하지 않으므로 챔피언별 최신 최적 빌드로 주장하지 않는다.
- 공식 모드에서는 소환사의 협곡 사용 여부·구매 가능·상점 노출·챔피언 조건으로 후보를 제한한다. 예제 모드의 아이템은 최신 가격·효과·합법성 미검증으로 표시한다.
- 상황별 대안 아이템은 온톨로지 경로(상대 챔피언의 효과 → 그 효과를 상쇄하는 효과 → 아이템)를 따라 고르고, 카드에 사용한 경로를 표시한다. 효과·상쇄 관계는 검토 전 편집 주석이다.
- 정글 시작 아이템은 동료 선택을 임의 확정하지 않고 생략한다. 대안 목록은 기존 코어에 모두 추가하라는 지시가 아니다.

## 포지션별 주석

한 챔피언이 여러 포지션에 서면 포지션마다 역할이 다를 수 있다. 예를 들어 서포터 갈리오는 탱커 서포터 빌드를 쓰고, 미드 말파이트는 주문력 빌드를 쓴다.
- 기본 프로필(`src/ontology.js`, `src/champion-drafts.js`)에는 공통값을 둔다.
- `src/role-overrides.js`의 `ROLE_OVERRIDES`에는 그 포지션에서만 달라지는 피해 성향·빌드 계열·특성만 적는다.
- 흔한 부 포지션은 `EXTRA_ROLES`로 기본 프로필에 붙인다.

아군·상대 슬롯은 포지션 순서이므로, 각 챔피언은 자기 슬롯 포지션의 프로필로 평가된다.
- 조합 평가, 후보 점수, 아이템 초안 빌드 유형, 상황별 대안의 위협 판단이 모두 슬롯 포지션의 프로필을 쓴다.
- 그래프의 특성·효과 관계는 일부 포지션에서만 성립하면 그 포지션을 함께 표시한다.
- 프로필에 없는 포지션 슬롯(예: 미드에 둔 소라카)은 기본값으로 평가한다.

## 게임 중 사용 (로컬 실행판)

- **클라이언트 연동:** 롤 클라이언트를 켠 PC에서 `npm start`를 실행하고 밴픽 페이지의 **클라이언트 연동**을 누른다.
  - 2초마다 밴픽 세션을 읽어 내 역할, 아군·상대 픽, 밴을 채운다.
  - 클라이언트 위치는 설치 폴더의 `lockfile`이나 실행 중인 프로세스 인자로 찾는다. 다른 경로에 설치했다면 `LOL_LOCKFILE`로 지정한다.
  - 읽기 전용이다. 픽·밴을 대신 하지 않고, 소환사 이름·PUUID는 브라우저로 넘기지 않는다.
  - 랭크 게임에서 상대 포지션은 클라이언트가 알려주지 않는다. 그래서 주석의 주 역할로 추정 배치하고, 화면에 "추정"이라고 표시한다.
- **개인 기록:** 연동을 켜 둔 채 게임을 하면 내 픽 차례의 보드, 확정한 챔피언·포지션·밴을 기록하고, 결과 화면까지 연동이 켜져 있으면 승패를 붙인다.
  - 닷지로 끝난 밴픽은 기록하지 않는다. 소환사 이름·PUUID는 받지 않는다.
  - `.cache/personal-records.json`에만 저장하고 외부로 보내지 않는다. 상단 저장 데이터 안내에서 내보내기·삭제할 수 있다.
  - `npm run evaluate -- --records .cache/personal-records.json`으로 추천 상위 K 안에 실제 픽이 있었는지(Recall@K·MRR) 본다.
- **OP.GG 상성 보기:** 상위 후보 3명의 전체 승률과 강한·약한 상대 상위 3명을 후보 카드에 붙인다.
  - 지금 상대 팀이 그 목록에 있으면 강조한다.
  - 상성은 추천 점수에 넣지 않는 참고 정보다.

## OP.GG MCP

사용자가 제안한 [OP.GG MCP](https://op.gg/open-source/opgg-mcp)의 [공식 저장소](https://github.com/opgginc/opgg-mcp)가 공개한 Streamable HTTP 엔드포인트 `https://mcp-api.op.gg/mcp`를 사용하도록 연결 코드를 구현했다.

현재 구현:

- MCP initialize → initialized notification → tools/list → tools/call.
- 읽기 도구 `lol_get_champion_analysis`, `lol_list_lane_meta_champions`만 허용.
- 연결 시 실제 input schema를 읽고 서버가 지원하는 필드·enum으로 조회 UI 생성.
- 내 티어와 `EMERALD_PLUS` 같은 통계 범위를 자동으로 동일시하지 않음.
- 희망 패치·티어를 지원하지 않는 도구에는 해당 조건을 무시하고 호출하지 않음.
- 요청 조건·조회 시각·응답을 함께 표시. 텍스트 응답은 실행하지 않고 이스케이프하여 표시.
- 응답의 `class Data:` 필드 선언으로 아이템 그룹 이름을 붙인다. 선언이 없으면 추측하지 않고 미표시한다.
- OP.GG champion analysis의 item build 응답은 별도 통계 영역에 표시한다. 픽 추천 점수와 편집 템플릿에 합산하지 않는다. 추천 점수의 메타 통계는 위 수동 조회와 별개로 서버가 고정 범위로 모은다.

실행 환경에서 OP.GG 공식 MCP endpoint의 공개 read-only `initialize`, `tools/list`, `lol_get_champion_analysis`를 확인했다. 아이템 build 경로와 class-style 응답을 fixture로 고정하고 adapter를 구현했다. 사용자가 `desired_output_fields`를 별도로 지정하지 않아도 관측된 아이템 빌드 필드를 기본 요청한다. 로컬 서버 proxy를 통한 실조회 화면은 `npm run qa`가 검사한다. 2026-11-28 실측에서 `lol_get_champion_analysis`는 `tier`(예: `gold`)와 `game_mode`(`ranked`/`flex`)를 받지만 지역·패치 파라미터는 없고, 응답은 지역·큐·티어를 되돌려 주지 않으며 패치는 `trends.*.version`으로만 나온다. 자세한 계약은 [OP.GG item build contract](docs/opgg-item-build-contract.md)에 기록했다.

연결을 바꿀 때 확인할 것: 도구 스키마 저장, 요청·응답의 patch/region/tier/role 범위 일치, 통계 단위·표본 수, 챔피언 숫자 ID 매핑, 빌드 아이템 ID와 Data Dragon 버전 일치. 웹사이트의 패치 필터 존재만으로 MCP의 과거 패치 지원을 가정하지 않는다.

## 검증

```sh
npm install      # 개발 도구(Prettier) 설치, 최초 1회
npm test         # 단위·계약 테스트
npm run check    # 모든 JS 문법 검사 + ESLint + Prettier 포맷 검사
npm run format   # Prettier 적용
npm run smoke    # dist 빌드 후 headless Chrome에서 콘솔 오류·첫 화면 렌더링 확인
npm run qa       # 로컬 서버 + headless Chrome으로 사용자 흐름 21개 검사 (Node 22+, OP.GG 장애 시 SKIP)
npm run validate-data  # 저장된 패치 데이터에서 템플릿 아이템·프로필 유효성 검사
npm run evaluate       # 두 패치·212개 시나리오 제약 위반·ablation 평가 (docs/evaluation-report.md)
npm run evaluate -- --records .cache/personal-records.json  # 개인 기록으로 Recall@K·MRR
npm run bench          # 픽 추천·아이템 초안 계산 시간 (p95 목표 300ms)
npm run real-check     # OP.GG 실제 통계로 역할·피해 유형·아이템·조합·맞라인 규칙 점검 (docs/real-data-report.md, 약 4분)
```

추천 제약·개인화·조합 반응·아이템 적합성·그래프 인덱스와 이웃 상한·MCP 허용 도구·입력 검증·JSON/SSE 처리·단일 HTML 번들 계약 테스트 포함. 실제 밸런스 품질이나 승률 개선을 검증한 테스트가 아니다. `npm run smoke`는 Chrome이 필요하며 `CHROME_PATH`로 경로를 지정할 수 있다.

`npm run qa`는 역할 변경, 밴·픽 입력과 중복 방지, 추천 제외, 숙련도 반영, 픽→아이템 이동, 새로고침 복원, 초기화, OP.GG 연결 실패, 백엔드 실패 시 캐시 유지, 저장 데이터 삭제, 온톨로지 빈 결과·미주석·패치 불일치 상태, 가짜 롤 클라이언트 연동, 메타 통계·개인 기록 표시와 삭제를 실제 Chrome에서 검사한다. 메타 통계 자동 수집은 끄고 임시 폴더의 fixture를 쓴다. 공식 데이터 단계는 인터넷 연결이 필요하다.

서버는 `127.0.0.1`·`localhost` Host와 같은 Origin의 API 요청만 허용한다. OP.GG 프록시는 분당 20회로 제한한다.

## 구조

```text
src/ontology.js            편집한 챔피언 역할·효과 관계
src/champion-drafts.js     검토 전 초안 챔피언 주석 129명
src/role-overrides.js      포지션별 주석 차이와 부 포지션
src/role-mains.js          역할별 주력 챔피언 등록
src/meta-stats.js          메타 통계 범위·순위 반영 기준·개인 기록 집계와 점수
src/engine.js              후보 제약, 개인화·조합 점수, 빌드 초안
src/templates.js           역할·피해 유형별 아이템 템플릿과 구매 가능 판정
src/build-compare.js       템플릿과 OP.GG 통계 빌드 비교
src/catalog.js             Data Dragon 로더와 명시적 예제 데이터
src/graph.js               JavaScript 온톨로지 객체(인접 인덱스)와 검색·이웃·아이템 관계 조회
src/opgg-ui.js             OP.GG 필터 분류·응답 표시 보조
src/opgg-build.js          OP.GG 아이템 빌드 응답 파서·현재 패치 구매 검증
src/app.js                 진입점: 세션 복원, 화면 연결, 데이터 새로고침·삭제
src/app-state.js           화면 공유 상태·브라우저 저장소·DOM 헬퍼
src/view-ontology.js       온톨로지 페이지(검색 카드·관계 그래프)
src/view-draft.js          밴픽 페이지·챔피언 선택·개인 설정
src/view-items.js          아이템 페이지(템플릿·통계 빌드·비교·그래프 후보)
src/view-opgg.js           OP.GG 연결·조회 양식
src/view-nav.js            페이지 전환
src/view-data.js           데이터 상태 표시줄
src/view-stats.js          메타 통계 상태·개인 기록 요약·삭제
src/view-client.js         클라이언트 연동 버튼·폴링
src/client-sync.js         밴픽 세션을 앱 상태에 반영
src/opgg-counters.js       OP.GG 상성 참고 파서·표시
scripts/serve.mjs          로컬 정적 서버·Data Dragon API·고정 OP.GG 프록시
scripts/data-dragon-store.mjs  Data Dragon 스냅샷 동기화·원자 저장·스킬 지연 캐시
scripts/opgg.mjs           읽기 전용 MCP 전송·인자 검증
scripts/lcu.mjs            롤 클라이언트(LCU) 읽기 전용 연동
scripts/meta-sources.mjs   메타 통계 수집기(OP.GG MCP · Riot API)
scripts/meta-store.mjs     메타 통계 스냅샷 갱신·저장
scripts/records-store.mjs  개인 기록 저장·결과 연결
scripts/json-file.mjs      로컬 JSON 원자 저장
scripts/build.mjs          app.js의 import 그래프를 따라 단일 HTML 번들 생성
scripts/check.mjs          전체 JS 문법 검사
scripts/smoke-dist.mjs     headless Chrome dist smoke 검사
scripts/qa-browser.mjs     headless Chrome 사용자 흐름 QA
scripts/validate-data.mjs  패치별 편집 데이터 유효성 검사
scripts/evaluate.mjs       추천 제약·패치 분리·근거 ablation 평가, 개인 기록 Recall@K
scripts/bench.mjs          픽 추천·아이템 초안 지연 측정
scripts/real-data-check.mjs  OP.GG 실제 통계로 주석·규칙 점검
scripts/build-pages.mjs    GitHub Pages 웹 데모 빌드
src/opgg-text.js           OP.GG class-style 응답 선언 기반 파서
src/meta-estimate.js       OP.GG 통계 MetaEstimate 정규화·추천 반영 gate
src/opgg-view.js           OP.GG 범위 표·메타 표 렌더링
tests/                     오프라인 기능·전송·번들 계약 테스트
tests/fixtures/opgg/       2026-11-08 OP.GG MCP 실응답 fixture
tests/fixtures/ddragon/    평가용 16.20.1·16.22.1 축약 카탈로그
tests/fixtures/eval/       고정 평가 시나리오
tests/fixtures/lcu/        롤 클라이언트 밴픽 세션 fixture
tests/fixtures/riot/       Riot API league·match 축약 fixture
tests/fixtures/records/    개인 기록 fixture
docs/                      조사, 시스템 계약, 검증 기록
Plans.md                   구현 작업·의존성·완료 기준
```
