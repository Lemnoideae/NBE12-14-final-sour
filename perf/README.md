# 성능 테스트 (k6)

```text
perf/
├── bin/
│   └── export-universities.sh  # 테스트 계정이 들어간 학교 100곳의 도메인 → data/universities.csv
├── data/                       # universities.csv, tokens.json (커밋하지 않음)
├── lib/
│   ├── config.js               # BASE_URL, 운영 보호 장치
│   ├── accounts.js             # VU → 학교·계정 이메일
│   └── clicks.js               # 클릭 시나리오 공통: 토큰 파일 검사, 한도 검사, 임계값, 요청 1번
├── scenarios/
│   └── clicks/                 # POST /api/v1/clicks
│       ├── tokens.js           # access 토큰 미리 발급 → data/tokens.json (먼저 실행)
│       ├── smoke.js            # 스크립트·계정 확인
│       ├── load.js             # 부하 테스트
│       ├── spike.js            # 스파이크 테스트
│       └── stress.js           # 스트레스 테스트 (운영 불가)
└── results/                    # 결과 JSON (커밋하지 않음)
```

## 테스트 계정

서버의 `PerfAccountInitializer`가 앱 시작 때 만든다. 공개 학교 100곳 × 학교당 `DEV_ACCOUNT_DEMO_COUNT`개다.

| 서버 환경 변수 | 의미 |
|---|---|
| `DEV_ACCOUNT_ENABLED=true` | 켜기 (운영 프로필은 기본 꺼짐) |
| `DEV_ACCOUNT_PASSWORD` | 모든 테스트 계정의 비밀번호 |
| `DEV_ACCOUNT_DEMO_COUNT` | 학교당 계정 수 (예: 50 → 5,000개) |

- 학교: 숨김 학교를 빼고, 학과·도메인이 모두 있는 공개 학교를 ID 순으로 100곳
- 이메일: 학교 도메인에서 만든다. 하위 도메인은 뺀다
  - `catholic.ac.kr` → `catholic1@catholic.ac.kr` … `catholic50@catholic.ac.kr`
  - `student.kyungnam.ac.kr` → `kyungnam1@kyungnam.ac.kr`
- 닉네임: `학교이름1`, `학교이름2` … (12자를 넘으면 학교 이름 뒤를 자른다)

## 준비

1. k6 설치: `brew install k6`. 도메인 목록을 뽑으려면 `psql`도 필요하다: `brew install libpq`
2. 대상 서버에 테스트 계정을 만든다 (위 환경 변수로 서버를 시작)
3. 그 서버의 DB에서 학교 도메인 목록을 뽑는다. 이메일이 DB의 학교 도메인으로 정해지기 때문이다

   ```bash
   DATABASE_URL='postgresql://user:password@host:5432/db' perf/bin/export-universities.sh
   ```

4. Turnstile이 꺼져 있어야 한다 (`TURNSTILE_ENABLED=false`)

비밀번호와 DB 주소는 환경 변수로만 넘기고 커밋하지 않는다.

## 실행

저장소 루트에서 실행한다.

```bash
read -s DEV_ACCOUNT_PASSWORD && export DEV_ACCOUNT_PASSWORD
```

1. 토큰을 미리 발급한다. 로그인을 10개씩만 동시에 보내 `perf/data/tokens.json`에 저장한다

   ```bash
   k6 run -e BASE_URL=http://localhost:8080 -e PER_UNIVERSITY=50 perf/scenarios/clicks/tokens.js
   ```

2. **55분 안에** 같은 `BASE_URL`, `PER_UNIVERSITY`로 클릭 시나리오를 실행한다

   ```bash
   k6 run -e BASE_URL=http://localhost:8080 -e PER_UNIVERSITY=50 --summary-export perf/results/clicks-smoke.json perf/scenarios/clicks/smoke.js
   ```

| 환경 변수 | 기본값 | 설명 |
|---|---|---|
| `BASE_URL` | `http://localhost:8080` | 대상 API 서버 |
| `DEV_ACCOUNT_PASSWORD` | 없음 | 서버와 같은 값 (`tokens.js`만 쓴다) |
| `PER_UNIVERSITY` | `50` | 학교당 계정 수. 서버의 `DEV_ACCOUNT_DEMO_COUNT`와 같게 준다 |
| `VUS` | 계정 전부 (100 × `PER_UNIVERSITY`) | `tokens.js`가 발급할 토큰 수, `load.js`·`spike.js`의 최대 VU 수 |
| `CLICK_COUNT` | `14` | 한 번에 보내는 클릭 수 (1~14) |
| `DOMAINS_FILE` | `perf/data/universities.csv` | 학교 도메인 목록 |
| `TOKENS_FILE` | `perf/data/tokens.json` | 토큰 파일 |
| `ALLOW_PROD` | 없음 | 운영 주소로 실행할 때 `1` |

### 왜 토큰을 미리 발급하나

서버의 로그인 IP 한도(`AuthIpRateLimiter`, IP당 10분 30회)는 비밀번호 확인이 끝날 때까지 **진행 중인 로그인도 실패로 센다**.
k6는 IP 하나에서 실행하므로, VU 수천 개가 각자 로그인하면 동시에 30개를 넘어 429 `AUTH_TOO_MANY_REQUESTS`가 난다.
한 번 막히면 첫 실패부터 10분이 지나야 풀린다.

클릭 시나리오는 토큰 파일이 `BASE_URL`, `PER_UNIVERSITY`와 맞지 않거나, 발급한 지 55분이 지났거나(토큰 유효 60분),
최대 VU 수보다 토큰이 적으면 시작하지 않는다. 클릭이 401이면 테스트를 멈춘다.

## 시나리오

VU 1개가 계정 1개를 쓰고 1초에 한 번 요청한다. 회원당 한도(10초 12회, 60초 900클릭)를 넘지 않기 위해서다.
그래서 **초당 요청 수 ≈ VU 수**다. 계정은 학교를 번갈아 배정한다
(VU 1 → 1번 학교 1번 계정, VU 2 → 2번 학교 1번 계정 … VU 101 → 1번 학교 2번 계정). VU가 적어도 100곳에 고르게 퍼진다.

`tokens.js`는 로그인이 한 번이라도 실패하면 바로 멈춘다(실패는 IP 한도에 10분 동안 남으므로).
비밀번호, `PER_UNIVERSITY`, 도메인 목록이 서버와 맞는지 확인한다. 계정 5,000개 발급은 몇 분 걸린다.

`PER_UNIVERSITY=50` 기준:

| 파일 | 형태 | 최대 VU |
|---|---|---|
| `smoke.js` | 5 VU(학교 5곳), 1분 | 5 |
| `load.js` | `VUS`까지 2분 동안 늘리고 → 10분 유지 | 5,000 |
| `spike.js` | `VUS`까지 10초 만에 → 1분 유지 | 5,000 |
| `stress.js` | 계정의 20% → 50% → 100%로 3분씩 늘리고 유지 | 5,000 |

순서는 `smoke.js` → `load.js` → `spike.js` → `stress.js`. 앞 단계가 통과하면 다음으로 간다.
처음에는 `-e VUS=500`처럼 작게 시작한다.

기준(처음 값, 측정 후 조정): 클릭 실패율 1% 미만, p95 300ms 미만, p99 1초 미만.
429나 403이 한 건이라도 나오면 계정이 막히기 전에 바로 멈춘다.

## 운영 보호 장치

`devcproject.cloud`와 그 하위 도메인은 운영으로 본다.

- 운영 주소는 `-e ALLOW_PROD=1`을 붙여야 실행된다
- `stress.js`는 `ALLOW_PROD=1`이어도 운영에서 실행되지 않는다
- 운영에서는 VU를 `PROD_MAX_VUS`(`lib/config.js`)개까지만 쓴다

초당 수천 건은 운영 WAS(t4g.small 1대)가 버틸 수 있는 양이 아니다. 계정 5,000개 규모는 운영과 같은 사양의 별도 환경에서,
같은 리전의 EC2에서 k6를 실행한다. 집 회선 하나로는 실행하는 쪽이 먼저 막힌다.

## 결과 보기

- k6 요약의 `http_req_duration{name:clicks}`는 네트워크를 포함한 사용자 체감 시간이다. 로그인은 `tokens.js`에서 따로 하므로 섞이지 않는다
- 서버 성능과 전후 비교는 Grafana의 서버 쪽 `http_server_requests` p95로 판단한다
- 두 값의 차이가 계속 커지면 실행하는 쪽 네트워크가 병목이다

## 알려진 한계

- 좌표를 보내지 않아 도서관 보너스 경로는 재지 않는다
- 학과는 학교마다 하나라 학과 순위 키는 학교당 하나에 몰린다
