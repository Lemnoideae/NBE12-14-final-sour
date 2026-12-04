# 내 캠퍼스 조회 Before/After 부하 테스트 결과 (2026-12-03)

## 요약

- 300 VU 유지 구간에서 서버 초당 요청이 **약 353 → 294건으로 16.8% 줄었어요**. 두 회차 모두 같았고, 계획의 약 17% 감소와 맞아요.
- WAS CPU는 **21.7% → 18.7%(1회차), 20.0% → 18.2%(2회차)로 평균 약 11.5% 줄었어요**. 순서를 바꾼 두 회차 모두 After가 낮았어요.
- 요청 수만큼 CPU가 줄지는 않았어요. 통합 요청 1건이 하는 일이 많아서 요청 1건당 CPU는 약 4~9% 늘었어요. 줄어든 몫은 요청마다 드는 고정 비용이에요.
- HTTP 실패와 5xx는 0건, 통합 응답의 부분 실패도 0건이었어요. 사용자 쪽(k6) 지연은 기존 요청과 비슷하거나 조금 낮았어요.
- 별도 로컬 브라우저 고정 응답 측정에서는 캠퍼스 60초 전체 API 요청이 **79 → 67건(-15.2%)**이었어요. 운영 서버 측정과는 다른 조건이에요.

## 테스트 조건

| 항목 | 내용 |
|---|---|
| 대상 | 운영 `api.devcproject.cloud`의 내 학교 활동·상세·적용 효과 조회와 통합 조회 |
| 서버 | WAS EC2 t4g.small 1대에 nginx와 앱이 함께 있어요. 2026-12-03 클릭·공격 보고서의 구성 기준이며, 이번에 따로 확인하지는 않았어요 |
| 부하 발생 | 집 Mac 1대, `tokens.js`로 토큰을 미리 발급했어요. VU 1개가 계정 1개를 써요 |
| 사용자 모델 | 클릭 없이 내 캠퍼스만 봐요. 1초마다 활동, 5번에 1번 상세를 조회하고 효과는 첫 반복에만 조회해요 |
| Before | 첫 반복은 활동·상세·효과, 상세 차례는 활동·상세를 `http.batch`로 보내요. 그 밖에는 활동만 요청해요 |
| After | 첫 반복은 `activity,detail,effect`, 상세 차례는 `activity,detail`, 그 밖에는 `activity`를 통합 API로 요청해요 |
| 실행 형태 | 각 단계는 300 VU까지 2분 증가 → 10분 유지 → 30초 감소, 중간 5분 휴식이에요. 상세 차례는 VU마다 분산해요 |
| 실행 순서 | 1회차 Before 먼저, 2회차 `ORDER=after-first`. 2회차는 2026-12-03 23:26:23 +0900에 시작했어요 |
| 기준 | 시나리오별 HTTP 실패율 1% 미만, 요청 이름별 p95 300ms 미만. 401·403·429는 즉시 중단해요 |
| 자료 | 2회차 `perf/results/campus-load.json`, 시작 시각 `perf/results/campus-load-start.txt`. 1회차 직전 smoke는 `perf/results/campus-smoke.json`이에요 |

1회차 직전 5 VU smoke에서는 After 300건을 포함한 전체 669건의 응답 검사 실패가 0건이었어요. 이 smoke와 2회차 부하 측정은 별개예요.

## 결과

### k6 (사용자 쪽, 2회차 실행 전체)

시나리오별 초당 요청은 **전체 30분을 분모**로 한 k6 요약 값이에요. 각 시나리오의 유지 구간 초당 요청으로 해석하면 안 돼요.

| 지표 | Before | After |
|---|---:|---:|
| 요청 수 | 243,548 | 202,500 |
| 전체 실행 시간 기준 초당 요청 | 135.30 | 112.50 |
| HTTP 실패율 | 0% | 0% |

| 요청 이름 | 중앙값 | p95 | p99 |
|---|---:|---:|---:|
| `activity` | 11.82ms | 21.42ms | 38.93ms |
| `detail` | 30.96ms | 44.53ms | 60.50ms |
| `effect` | 12.98ms | 16.79ms | 31.06ms |
| `campus:activity` | 11.37ms | 18.59ms | 36.03ms |
| `campus:activity+detail` | 30.17ms | 41.27ms | 57.64ms |
| `campus:all` | 30.55ms | 40.46ms | 66.80ms |

`effect`와 `campus:all`은 VU마다 첫 요청에만 나와 표본이 작아요. 다른 이름의 지연과 같은 무게로 해석하기 어려워요.

| 실행 전체 지표 | 결과 |
|---|---:|
| 총 요청 / 완료 반복 | 446,048건 / 404,400회 |
| 반복 시간 중앙값 / p95 / p99 | 1,000.48ms / 1,001.37ms / 1,001.71ms |
| 받은 바이트 / 보낸 바이트 | 272,430,511바이트 / 19,609,607바이트 |
| `campus_partial_failure` | 0% (부분 실패 0 / After 202,500건) |
| `status 200 and data present` checks | 통과 446,048건 / 실패 0건 |

반복 시간은 요청과 나머지 대기 시간을 포함해요. 감소 구간의 즉시 종료로 완료 반복 수와 시작된 요청 수는 정확히 같지 않을 수 있어요.

#### 기준치 결과

요약 JSON의 `thresholds` 값 `false`는 **기준을 넘지 않아 통과**했다는 뜻이에요. 요청 수 기준 `count>=0`은 집계용이며 성능 목표는 아니에요.

| 기준치 | 측정값 | 결과 |
|---|---:|---|
| Before `http_req_failed` < 1% | 0% | 통과 |
| After `http_req_failed` < 1% | 0% | 통과 |
| Before `http_reqs` ≥ 0 | 243,548건 | 통과 |
| After `http_reqs` ≥ 0 | 202,500건 | 통과 |
| `activity` p95 < 300ms | 21.42ms | 통과 |
| `detail` p95 < 300ms | 44.53ms | 통과 |
| `effect` p95 < 300ms | 16.79ms | 통과 |
| `campus:activity` p95 < 300ms | 18.59ms | 통과 |
| `campus:activity+detail` p95 < 300ms | 41.27ms | 통과 |
| `campus:all` p95 < 300ms | 40.46ms | 통과 |

### Grafana (서버 쪽, 10분 유지 구간)

`perf/bin/grafana_campus.py`로 앱 개요 대시보드(`monitoring/grafana/dashboards/app-overview.json`)와 같은 쿼리를 아래 구간에 실행했어요. 값은 15초 간격 41개 점의 평균(괄호는 최대)이에요. 모든 시각은 2026-12-03 KST예요.

| 회차 | 순서 | Before 유지 | After 유지 |
|---|---|---|---|
| 1 | before-first | 22:30:51~22:40:51 | 22:48:21~22:58:21 |
| 2 | after-first | 23:45:53~23:55:53 | 23:28:23~23:38:23 |

| 지표 | 1회차 Before | 1회차 After | 2회차 Before | 2회차 After |
|---|---|---|---|---|
| 초당 요청 | 353.4 | 294.2 | 353.1 | 293.9 |
| 10분 요청 수 | 215,853 (활동 179,877 + 상세 35,975) | 179,897 (통합 179,880) | 215,930 (활동 179,934 + 상세 35,989) | 179,933 (통합 179,932) |
| 서버 p95 (10분 전체) | 활동 7ms, 상세 35ms | 통합 25ms | 활동 7ms, 상세 31ms | 통합 24ms |
| WAS CPU | 21.7% (28.7%) | 18.7% (20.7%) | 20.0% (21.1%) | 18.2% (19.1%) |
| 프로세스 CPU | 20.0% (29.1%) | 17.1% (19.2%) | 18.3% (19.4%) | 16.5% (17.4%) |
| 부하 / vCPU | 0.77 (1.72) | 0.36 (1.09) | 0.53 (1.67) | 0.42 (1.15) |
| GC 정지 (초당) | 4.2ms | 3.4ms | 4.1ms | 3.5ms |
| 힙 사용 | 105MiB | 112MiB | 124MiB | 116MiB |
| Tomcat 처리 중 스레드 | 3.3 (28) | 2.2 (16) | 1.3 (10) | 2.2 (15) |
| Hikari 사용 / 대기 | 0.9 (10) / 0.07 (3) | 0.6 (3) / 0 | 0.3 (5) / 0 | 0.6 (9) / 0 |
| Hikari 획득 시간 | 0ms | 0ms | 0ms | 0ms |
| Redis 초당 명령 | 1,376 | 1,317 | 1,375 | 1,315 |
| 5xx 비율 | 0% | 0% | 0% | 0% |
| RDS CPU | 대시보드에 없어 확인하지 않음 | | | |

## Before/After 비교

### 요청 수

- 실제 변화: `(202,500 - 243,548) / 243,548 × 100 = -16.85%`, 41,048건 감소했어요.
- **추정**: 반복당 Before는 활동 1 + 상세 약 1/5 + VU별 첫 효과, After는 1건이에요. 첫 요청 효과를 무시한 긴 구간의 예상 감소는 `(1 / 1.2 - 1) × 100 = -16.67%`로 계획의 약 -17%와 같아요. 300 VU 유지 구간에서는 각각 약 360 → 300건/초를 예상했고, Grafana 실측은 353 → 294건/초(두 회차 모두 -16.8%)였어요. 10분 요청 수로도 -16.7%예요.
- **추정**: 두 시나리오의 반복 수가 비슷하다고 보고 After 202,500건을 기준으로 잡으면 Before 예상은 `202,500 × 1.2 + 첫 효과 최대 300 = 약 243,300건`이에요. 실제 243,548건과 248건 차이예요. 첫 상세가 주기와 별개로 들어가고 경계에서 반복이 중단될 수 있어 정확히 일치하는 모델은 아니에요. 요약에는 시나리오별 반복 수가 없어 반복 수가 같은지는 확인할 수 없어요.

### 서버 부하

| 지표 | 1회차 (Before 먼저) | 2회차 (After 먼저) |
|---|---:|---:|
| 초당 요청 | -16.75% | -16.76% |
| WAS CPU | 21.7 → 18.7% (-13.6%) | 20.0 → 18.2% (-9.2%) |
| 프로세스 CPU | 20.0 → 17.1% (-14.6%) | 18.3 → 16.5% (-9.7%) |
| Redis 초당 명령 | 1,376 → 1,317 (-4.3%) | 1,375 → 1,315 (-4.3%) |
| GC 정지 (초당) | 4.2 → 3.4ms | 4.1 → 3.5ms |
| 요청 1건당 WAS CPU | +3.7% | +9.1% |

- CPU는 순서와 관계없이 After가 낮았어요. 두 회차 평균으로 WAS CPU -11.5%, 프로세스 CPU -12.3%예요.
- 요청 1건당 CPU는 `WAS CPU ÷ 초당 요청`으로 계산했어요. 통합 요청은 상세를 함께 조회하는 등 1건이 하는 일이 많아 1건당 CPU가 늘었어요. 그래도 요청 수가 17% 줄어 전체 CPU가 줄었어요.
- **추정**: Redis 명령 감소량(약 60건/초)이 요청 감소량(약 59건/초)과 거의 같아요. 요청 1건마다 Redis 명령이 약 1번 고정으로 나가고, 학교 활동·상세 조회 자체의 Redis 명령은 그대로라고 봐요. 어떤 명령인지는 확인하지 않았어요.
- 힙 사용은 시간 순서(1B 105 → 1A 112 → 2A 116 → 2B 124MiB)대로 늘었어요. Before/After 차이가 아니라 실행 시간에 따른 증가로 봐요.
- 1회차 Before에서 Hikari 사용이 순간 10개, 대기가 3까지 올랐어요. 평균은 0.9개·0.07이고 다른 구간에는 없어서 조회와 무관한 일시적인 작업으로 보이지만 원인은 확인하지 않았어요.
- 서버 p95는 통합 요청(24~25ms)이 활동 단독(7ms)보다 높아요. 통합 요청의 20%가 상세(31~35ms)를 함께 조회해서 p95가 그 요청들에 걸리기 때문이에요. 같은 일을 하는 요청끼리의 비교는 아래 k6 이름별 지연을 봐요.

### 지연

| 비교 | 중앙값 Before → After | p95 Before → After | p99 Before → After |
|---|---:|---:|---:|
| `activity` ↔ `campus:activity` | 11.82 → 11.37ms | 21.42 → 18.59ms | 38.93 → 36.03ms |
| `detail` ↔ `campus:activity+detail` | 30.96 → 30.17ms | 44.53 → 41.27ms | 60.50 → 57.64ms |

After의 상세 포함 응답에는 활동도 함께 들어가요. 각 지표는 서로 다른 시각의 요청 분포라 개별 요청을 짝지은 비교는 아니에요.

## 브라우저 요청 수 (클라이언트)

### 조건

| 항목 | 내용 |
|---|---|
| 대상 | 로컬 Vite API 모드, Before `upstream/dev` `f13f26b9`, After 프론트 `5d09b12b`. 실제 서버가 아닌 Playwright `page.route` 고정 응답이에요 |
| 브라우저 | Chromium 157, 데스크톱 1440×900. 클릭 없이 캠퍼스를 본 뒤 프로필의 **내 정보** 화면으로 이동했어요 |
| 구간 | 로드에서 첫 응답 묶음까지와 캠퍼스 60초·화면 전환·내 정보 60초를 나눴어요. 각 60초에는 해당 구간에 시작한 요청만 세요 |
| 응답 | 내 정보, 1위 학과가 있는 상세, 활동, 효과 없음 `null`, `include`에 맞춘 통합 응답 등을 고정했어요. 활동의 `second`만 현재 시각에 맞춰 갱신해요 |
| 격리 | 모든 API는 브라우저 라우트가 응답해요. 외부 글꼴 요청은 라우트에서 차단했고 서비스 워커와 웹소켓도 막았어요. 운영·원격 서버로 요청하지 않았어요 |
| 재현 | Before를 두 번 측정한 뒤 상세 합승 규칙 적용 후 After를 두 번 측정했어요. After의 첫 로딩·60초 구간·전환 요청 수는 두 실행에서 같았어요 |

### 60초 요청 수

숫자 ID는 `{id}`로 정규화했고, 표는 인증 재발급을 포함한 모든 `/api/v1/` 요청을 세요. `include`는 통합 요청의 하위 유형이며 별도 요청이 아니에요.

| 캠퍼스 화면의 API | Before | After |
|---|---:|---:|
| `GET /universities/{id}/activity` | 30 | 0 |
| `GET /universities/{id}` | 12 | 0 |
| `GET /campus/me?include=activity` | 0 | 20 |
| `GET /campus/me?include=activity,detail` | 0 | 10 |
| `GET /campus/me?include=detail` | 0 | 0 |
| `GET /items/me/active` | 19 | 19 |
| `GET /map/universities` | 12 | 12 |
| `GET /alliances/me` | 4 | 4 |
| `GET /rankings/universities` | 2 | 2 |
| **합계** | **79** | **67** |

전체는 `(67 - 79) / 79 = -15.2%`예요. 활동·상세와 통합 요청만 비교하면 42 → 30건(-28.6%)이에요. 이전 5초 단독 상세 방식의 42 → 36건(-14.3%)과 비교하면 해당 요청의 감소폭이 6건에서 12건으로 두 배가 됐어요. 기존 상세 API 단독과 `include=detail` 단독 요청은 이번 유휴 캠퍼스 측정에서 모두 0건이었어요.

| 내 정보 화면의 API | Before | After |
|---|---:|---:|
| `GET /universities/{id}` | 12 | 12 |
| `GET /rankings/universities` | 2 | 2 |
| **합계** | **14** | **14** |

캠퍼스가 사라진 뒤 상세 5초 폴링이 복귀했고, 변화율은 0%예요. 표에 없는 API의 해당 구간 요청은 0건이에요. 화면 전환은 합계에 넣지 않았어요. 첫 실행에서 양쪽 모두 내 정보·효과 각 1건이었어요.

### 첫 로딩 요청

| API | Before | After |
|---|---:|---:|
| `POST /auth/reissue` | 1 | 1 |
| `GET /users/me` | 1 | 1 |
| `GET /universities/{id}` | 2 | 1 |
| `GET /campus/me?include=activity,detail,effect` | 0 | 1 |
| `GET /items/me/active` | 1 | 1 |
| `GET /items`, `/clickers`, `/alliances/me`, `/map/universities`, `/rankings/universities` | 각 1 | 각 1 |
| **합계** | **10** | **10** |

After에서도 최초 효과 단독 조회와 초기 상세 단독 조회가 각각 1건 있었어요. 위 표의 합계는 묶은 다섯 항목을 각각 1건으로 계산했어요.

### 기대값과의 차이

- 계획의 단순 예상은 60초에 Before 활동 약 60 + 상세 약 12, After 통합 약 60이었어요. 실제로 양쪽 활동 포함 요청은 30건, After 상세 포함 통합 요청은 10건이었어요.
- **추론:** 활동 응답을 받은 뒤 1초 동안 허브가 신선하다고 판정해 다음 tick을 대개 건너뛰어요. 원 기록에서 활동 포함 요청은 약 2초 간격이에요. 양쪽에 공통인 기존 동작이며 이번 상세 주기 변경과 무관해요. 후속으로 응답 지연과 tick 경계에서의 동작을 확인할 필요가 있어요.
- 사용자 결정 B안은 상세 요청 시작 후 5초가 지나면 다음 활동 요청에 상세를 얹어요. 활동이 계속 신선하면 6초에 상세만 요청하는 안전장치가 있어요. 이번 유휴 측정의 상세 포함 간격은 약 5.978~6.001초였고 스크립트는 4.8~6.6초 범위를 검사해요.
- 이전의 5초 독립 상세 방식보다 이번 측정에서 상세 계산은 12 → 10회, 활동·상세 관련 요청 감소량은 6 → 12건이에요. **판단:** 상세는 캠퍼스 간판의 1위 학과 표시를 위한 것이므로 약 1초 늦어지는 영향은 작다고 보고 요청 수 감소를 선택했어요. 실제 응답 지연과 사용 패턴에서는 주기가 달라질 수 있어요.
- 효과 조회는 양쪽 모두 19건이었어요. 캠퍼스에 열려 있는 패널의 기존 3초 갱신 동작이며 이번 상세 주기 변경과 무관해요. 효과 없음에서도 갱신할 필요가 있는지는 후속 확인이 필요해요.
- 캠퍼스 외 화면에도 순위 요청이 2건 있어 상세 12건만 나올 것이라는 단순 기대와 달랐어요. 캠퍼스 화면의 효과·지도·연합·순위 요청도 전체 합계에 포함했어요. 이 고정 응답 측정은 서버 CPU나 실제 사용자 지연을 재는 실험이 아니에요.
- 백그라운드 탭은 측정하지 않았어요. 이 실험은 표시 중인 탭에서 했고, 숨김 상태 규칙은 프론트 단위 테스트에서 따로 다뤄요.

### 재실행

저장소 루트에서 시작해요. 프론트 의존성, Python Playwright와 Chromium을 미리 준비하고 `python3 -c 'import playwright'`로 확인해요. Chromium 경로는 환경에 맞게 바꿔요. `systemd-run --user` 사용이 가능한 Linux에서는 아래처럼 메모리 제한을 적용해요. 다른 환경에서는 같은 환경 변수로 Vite와 스크립트를 직접 실행할 수 있어요. `page.route`는 모든 API에 고정 응답하고 다른 원격 리소스는 차단해요.

터미널 1: Before worktree를 만들고 서버를 실행해요. 이미 같은 경로가 있으면 다른 경로를 골라요.

```bash
BEFORE="/tmp/campus-before-$USER"
git worktree add "$BEFORE" f13f26b9
ln -s "$PWD/frontend/node_modules" "$BEFORE/frontend/node_modules"
cd "$BEFORE/frontend"
systemd-run --user --scope --quiet -p MemoryMax=4G -p MemorySwapMax=0 -p OOMPolicy=kill timeout 900 \
  env DISABLE_HMR=true VITE_API_ORIGIN= VITE_API_MODE=api API_PROXY_TARGET=http://127.0.0.1:9 \
  node ./node_modules/vite/bin/vite.js --port 4321 --strictPort --host 127.0.0.1 --mode api
```

터미널 2: 현재 브랜치의 저장소 루트에서 After 서버를 실행해요.

```bash
cd frontend
systemd-run --user --scope --quiet -p MemoryMax=4G -p MemorySwapMax=0 -p OOMPolicy=kill timeout 900 \
  env DISABLE_HMR=true VITE_API_ORIGIN= VITE_API_MODE=api API_PROXY_TARGET=http://127.0.0.1:9 \
  node ./node_modules/vite/bin/vite.js --port 4322 --strictPort --host 127.0.0.1 --mode api
```

터미널 3: 두 서버가 준비되면 저장소 루트에서 측정해요. 필요하면 동일 명령의 출력 파일 이름만 바꿔 재실행해요.

```bash
systemd-run --user --scope --quiet -p MemoryMax=4G -p MemorySwapMax=0 -p OOMPolicy=kill timeout 240 \
  python3 frontend/tests/e2e/campus-request-count.py http://127.0.0.1:4321/ \
  --variant before --chromium /usr/bin/chromium --out /tmp/campus-requests-before.json
systemd-run --user --scope --quiet -p MemoryMax=4G -p MemorySwapMax=0 -p OOMPolicy=kill timeout 240 \
  python3 frontend/tests/e2e/campus-request-count.py http://127.0.0.1:4322/ \
  --variant after --chromium /usr/bin/chromium --out /tmp/campus-requests-after.json
```

두 서버를 Ctrl+C로 종료한 뒤 저장소 루트에서 `unlink "/tmp/campus-before-$USER/frontend/node_modules"`와 `git worktree remove "/tmp/campus-before-$USER"`를 실행해요. 원 기록 JSON은 커밋하지 않았어요.

## 측정 중 발견한 문제

| 증상 | 원인 | 조치 |
|---|---|---|
| 1회차 종료 후 k6 요약 파일 미저장 | 종료 요약에서 init의 토큰 시간 검사가 재실행돼 실패했어요. 수정 전 k6는 요약 실패에도 exit 0이었어요 | PR #309 (`0e644c72`)에서 검사를 `setup()`으로 옮긴 뒤 2회차에 요약 저장을 확인했어요 |
| 첫 smoke의 After가 404 | 새 API가 아직 배포되지 않았어요. 배포는 `main` push에서만 이뤄져요 | PR #307 머지·배포 후 smoke를 다시 실행했어요 |
| fish에서 load가 시작되지 않음 | `read ... _`가 읽기 전용 변수 오류로 실패했어요 | smoke 뒤 확인 단계를 빼고 load 명령을 따로 실행했어요 |

1회차는 22:28:51~22:58:51에 404,400회 반복을 끝냈고 401·403·429 중단은 없었어요. 요약 미저장으로 1회차 k6 지표는 남지 않았어요. 1회차 실행 시각과 위 문제는 터미널 출력 기록을 기준으로 적었어요.

## 한계와 다음 단계

- 집 회선 1개에서 측정해 k6 지연에는 네트워크 시간이 포함돼요. 서버 지연은 Grafana의 서버 p95로 봐요.
- 1회차 k6 요약이 없어 k6 수치는 2회차 한 번의 결과예요. 서버 지표는 두 회차 모두 있어요.
- RDS CPU는 앱 개요 대시보드에 없어 확인하지 않았어요. Hikari 사용이 평균 1개 미만이라 DB가 병목은 아니에요.
- CPU 감소폭이 회차마다 9~15%로 달라요. 측정이 두 번뿐이라 정확한 값보다 "약 10% 안팎 감소"로 봐요.
- 위 운영 k6 측정은 실제 프론트가 아닌 시나리오로 요청 모양을 비교한 결과예요. 프론트 전환 후의 로컬 브라우저 요청 수는 별도 절에 기록했어요.
- 서버 지표 원자료: `perf/results/campus-grafana.json` (git 제외). 다시 뽑으려면 `GRAFANA_TOKEN`을 설정하고 `python3 perf/bin/grafana_campus.py`를 실행해요.
- 프론트 전환 브랜치의 독립 리뷰와 실제 배포 후 확인은 별도로 진행해요.
