# 클릭 API 부하 테스트 결과 (2026-12-01)

## 요약

- **운영 서버의 클릭 처리 한계는 초당 약 500건이에요.** 초당 약 5,900클릭에 해당해요.
- 목표는 초당 5,000건(5,000명이 1초에 한 번씩)이라 **약 10배 차이**가 나요.
- 병목은 **앱(JVM)이 CPU 2개를 모두 쓴 것**이었어요.
- CPU의 **약 27%가 관측(Micrometer Observation)** 에 쓰였고, 클릭 로직 자체는 1.2%뿐이었어요.

## 테스트 조건

| 항목 | 내용 |
|---|---|
| 대상 | `POST /api/v1/clicks` (운영 `api.devcproject.cloud`) |
| 서버 | WAS EC2 t4g.small 1대 (vCPU 2개). nginx 1.27 컨테이너와 앱 컨테이너가 함께 있어요 |
| 계정 | 공개 학교 100곳 × 학교당 50개 = 5,000개 (`PerfAccountInitializer`) |
| 시나리오 | `perf/scenarios/clicks/load.js`<br>2분 동안 VU를 0에서 5,000까지 늘리고 10분 유지<br>VU 1개가 계정 1개로 1초에 한 번 12클릭 |
| 부하 발생 | 집 Mac 1대 (IP 1개). 로그인은 `tokens.js`로 미리 해 둠 |

## 진행 과정과 발견한 문제

| # | 증상 | 원인 (근거) | 조치 |
|---|---|---|---|
| 1 | 로그인 429 `AUTH_TOO_MANY_REQUESTS` | IP 로그인 한도(10분 30회)가 **처리 중인 로그인도** 실패로 셈 (`AuthIpRateLimiter`) | 토큰을 동시 10개씩 미리 발급하도록 바꿈 (`tokens.js`) |
| 2 | 시작 29초(VU 약 1,200)에 `connection reset by peer` | nginx 연결 한도 초과. 로그에 `1024 worker_connections are not enough` | `worker_connections 16384`, `nofile 65535`로 올림 (Terraform `app_server` + 운영 WAS에 직접 반영) |
| 3 | 시작 94초(VU 약 3,900)에 `dial: i/o timeout` | 앱 CPU 포화로 nginx가 새 연결을 꺼내지 못해 대기열이 넘침.<br>`ListenOverflows` 12,192건, load average 9.2 | 서버 처리 한계. 아래 결과 참고 |

## 결과 (Grafana, 3번 실행)

| 지표 | 값 |
|---|---|
| 초당 요청 | 최대 **495** → 과부하 뒤 295로 떨어짐 → 끊김 |
| `/api/v1/clicks` p95 | 18ms → **444ms** |
| 앱 CPU | 9분 30초에 100% |
| GC 정지 시간 | 8분 45초에 초당 67.5ms (1초 중 약 7%) |
| 앱 재시작·메모리 부족 | 없음 |
| DB | 클릭 경로에서 거의 사용 안 함 (커넥션은 스케줄러 때문) |

과부하 뒤에는 처리량이 오히려 떨어졌어요(495 → 295). 쌓인 요청 때문에 GC와 스레드 전환 비용이 늘어서 그래요.

## 원인 분석 (JFR 프로파일링)

로컬에서 500 VU 부하를 주며 JFR로 60초를 기록했어요. CPU 샘플은 1,143개예요.

| CPU를 쓴 곳 | 비중 |
|---|---|
| **Micrometer 관측** | **27.4%** |
| ├ Spring Security 필터 관측 (필터마다 관측을 시작·종료) | 약 12% |
| ├ Redis(Lettuce) 명령 관측 (명령마다 span 생성) | 약 12% |
| └ HTTP 요청 관측 (Grafana 지표용, 유지) | 약 3% |
| Redis 통신 (Lettuce + Netty) | 20.9% |
| Tomcat | 13.9% |
| JSON, JWT, 그 외 Spring | 약 20% |
| 클릭 로직 (앱 코드) | 1.2% |

메모리 할당도 관측 쪽이 가장 많았어요. 1위가 `KeyValues.merge`(14.8%)이고, Spring Security 관측 관련 항목을 합치면 약 13%예요. GC가 늘어난 원인으로 보여요.

함께 발견한 것: 클릭할 때마다 연합 정보를 DB에서 조회해요.
```text
ClickService.click → AllianceStandingResolver.resolve → AllianceRepository.findCurrentByUniversityId
```

## 개선안

| 우선순위 | 개선안 | 기대 효과 |
|---|---|---|
| 1 | Spring Security 관측 끄기 (`SecurityObservationSettings.noObservations()`) | CPU 약 12% 감소, 할당 감소 |
| 1 | Redis 명령 관측 끄기 (`LettuceObservationAutoConfiguration` 제외) | CPU 약 12% 감소 |
| 2 | 클릭 경로의 연합 정보 조회를 캐시 | 클릭마다 나가던 DB 쿼리 제거 |
| 2 | nginx → 앱 upstream keepalive | 요청마다 새 연결을 맺는 비용 감소 |
| 3 | 서버를 키우거나 늘리기 | 목표 10배는 설정만으로는 어려움 |

1번 두 가지를 적용하면 초당 약 500건이 650건 안팎이 될 것으로 봐요. 다시 측정해서 확인해야 해요.

## 한계와 다음 단계

- 운영 서버에서 측정했어요. 테스트하는 동안 실제 사용자도 느려졌어요. 이후 전후 비교는 **운영과 같은 사양의 별도 환경**에서 해요.
- 부하를 집 회선과 IP 하나에서 보냈어요. 정확한 측정은 **같은 리전의 EC2에서 k6를 실행**해야 해요.
- 개선안을 적용한 뒤 같은 시나리오로 다시 측정해서, 초당 요청과 p95를 이 보고서와 비교해요.
- 다음 측정부터는 k6 웹 대시보드(`K6_WEB_DASHBOARD=true`)로 VU 수와 p95를 한 시간축에 남겨요.
