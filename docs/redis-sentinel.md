# Redis Sentinel 구성과 장애 조치 연습 (2026-12-04)

단일 Redis에 replica 1대와 Sentinel 3개를 붙여 자동 장애 조치를 구성하고, 운영에서 세 번 연습했다. 그 뒤 단일 Redis로 되돌렸다.

## 요약

| 항목 | 결과 |
|---|---|
| 앱이 새 master를 따라가나 | 예. 세 번 모두 Sentinel이 알려 준 새 master로 재연결 |
| master 장애 → 승격 | 5.5~6.3초 |
| master 장애 → 앱 재연결 | 6~9.1초 |
| 500 RPS 부하 중 장애 | 에러 0건, 전부 200. 최대 응답 9.77초 |
| Slack 알림 | 장애 조치·노드 다운 알림 모두 도착 |

## 구성

| 서버 | 역할 |
|---|---|
| `sour-redis` 10.0.0.30 (AZ a) | Redis (처음 master) + Sentinel |
| `sour-redis-b` 10.0.1.30 (AZ c) | Redis (처음 replica) + Sentinel |
| `sour-monitor` 10.0.0.99 | Sentinel만 |

- **Sentinel 배치:** master 이름 `mymaster`, quorum 2. Redis 서버 하나가 죽어도 남은 Sentinel 2개로 과반을 만들 수 있게, 세 번째 Sentinel은 Redis가 없는 서버에 두었다.
- **장애 판단:** `down-after-milliseconds 5000`, `failover-timeout 60000`
- **앱 설정:** `spring.data.redis.sentinel.master` / `nodes` / `password`. Lettuce가 연결하거나 다시 연결할 때 Sentinel에 master 주소를 묻는다.
- **Terraform**
  - `envs/prod/redis_sentinel.tf`: replica 모듈, Sentinel 설치 SSM 문서, 보안 그룹 규칙
  - 모니터링 서버 사설 IP 고정
- **관측**
  - Grafana Redis 패널은 지금 master 기준으로 보여 주게 했고, 노드 역할·복제·Sentinel 패널을 추가했다.
  - Slack 알림 7개: 노드 다운, master 수, 장애 조치, 복제 끊김, 복제 지연, Sentinel 수, quorum

## 연습 결과

**1. 계획된 전환 (`SENTINEL FAILOVER mymaster`)**
- 05:23:16에 전환됐고, 05:23:26에 앱이 새 master로 재연결했다.
- 앱 에러는 없었다.

**2. master 강제 중지 (`docker stop redis`, 05:32)**

| 중지 후 | 일 |
|---|---|
| +5.1초 | Sentinel이 응답 없음으로 판단 (`+sdown`) |
| +5.2초 | 과반 동의 (`+odown`, 2/2) |
| +6.3초 | replica 승격 (`+switch-master`) |
| +9.1초 | 앱 재연결 |

- 판단 대기 5초가 대부분이다.
- 승격 뒤 앱이 붙기까지는 Lettuce 재연결 간격 때문에 0.7~2.8초가 더 걸렸다.
- 멈췄던 노드를 다시 켜면 Sentinel이 replica로 붙였다.

**3. 부하 중 master 중지 (k6 약 500 RPS, 06:06)**

| | 장애 전 | 장애 구간 | 복구 후 |
|---|---|---|---|
| 처리 RPS | 500 | 217 | 500 |
| 응답 상태 | 200 | 200 | 200 |
| Tomcat 스레드 | 41 | 200 | 200 |

- 앱이 Redis를 못 쓴 시간은 약 9.1초다.
- **에러가 없었던 이유:** Lettuce가 끊긴 동안 명령을 모아 두었다가, 재연결 후 새 master로 보냈다. 요청은 실패하지 않고 늦게 성공했다.
- **RPS가 준 이유:** k6 가상 사용자가 응답을 기다리느라 다음 요청을 못 보냈기 때문이다. 요청이 버려진 게 아니다.
- **그래서 WAS 메모리 큐는 만들지 않기로 했다.** 처음에는 장애 동안의 클릭·공격·지원 요청을 서버 메모리 큐에 담는 방안을 검토했다.

## 사용자 영향 (프론트 코드 기준, 화면 시험은 안 함)

- 장애 동안에도 탭은 막히지 않는다. 프론트 큐에 쌓이고 예상 점수가 바로 표시된다. 복구 후 1초에 최대 20번씩 보낸다.
- 응답이 60초 가까이 걸리면, 그 묶음은 확인되지 않은 클릭으로 남고 큐가 멈춘다. 장애 조치가 실패한 경우다.
- 평소 초당 13~14번 넘게 계속 탭하던 사용자는 복구 직후 클릭 수 한도(60초 900번)에 걸릴 수 있다. 그 묶음만 429로 거절되고 어뷰징 순위에 기록된다. 봇 확인은 꺼져 있어 계정이 막히지는 않는다.

## 알려진 한계

- **쓰기 유실:** 복제가 비동기라, master가 갑자기 죽으면 마지막 1초 정도의 쓰기가 사라질 수 있다.
- **스레드 점유:** 장애 동안 요청이 기다리며 Tomcat 스레드를 붙잡는다. 500 RPS에서 최대치 200에 닿았다. 약 1000 RPS에서는 시험하지 않았다.
- **시간 제한 기본값:** Redis 명령 시간 제한이 기본값 60초다. 장애 조치보다 넉넉한 10~15초로 명시하는 게 좋다.
- **중복 반영:** Lettuce는 응답을 받지 못한 명령을 다시 보낸다. 끊기는 순간에 걸린 몇 건은 두 번 반영될 수 있다.

## 운영 메모

- `sudo docker exec`에서는 `-e REDISCLI_AUTH="$REDISCLI_AUTH"`처럼 값을 직접 넘긴다. 이름만 주면 `NOAUTH` 에러가 난다.
- 꺼진 노드를 되살리는 건 Sentinel이 아니라 아래 장치들이다.
  - 컨테이너 `--restart unless-stopped`
  - 인스턴스 상태 검사 경보 → 재부팅
  - EC2 `auto_recovery`
- 사람이 `docker stop`으로 멈춘 노드는 위 장치들이 다시 켜지 않는다.

## 다시 구성하려면

[Terraform Repository(Private)](https://github.com/PHH1123/NBE12-14-final-sour-terraform/)
1. 태그에서 브랜치를 만든다: `git switch -c restore-sentinel archive/redis-sentinel`
2. Terraform을 apply한다.
3. 떠 있는 서버에 SSM 문서 `sour-redis-sentinel-setup`을 실행한다.
4. 모니터링 서버에서 `sour-monitor-reload`를 실행한다.
5. Sentinel 설정이 들어간 백엔드 이미지를 배포한다.
6. `SENTINEL FAILOVER`로 앱이 새 master를 따라가는지 확인한다.

## 캡처


- Grafana
  ![Redis Sentinel Grafana](./images/redis-sentinel-grafana.png)
- Slack 알림
  ![Redis Sentinel Slack 알림](./images/redis-sentinel-alert.png)
