#!/usr/bin/env bash
# 부하 테스트 계정이 들어간 학교 100곳의 도메인을 perf/data/universities.csv로 뽑는다.
# PerfAccountInitializer와 같은 규칙: 숨김 학교 제외, 학과·도메인이 모두 있는 공개 학교를 ID 순으로 100곳, 도메인은 먼저 넣은 것.
#
#   DATABASE_URL='postgresql://user:password@host:5432/db' perf/bin/export-universities.sh
#
# psql이 없으면 Docker의 postgres:17 이미지로 실행한다. 이때 localhost는 호스트를 가리키도록 바꾼다.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL이 필요합니다 (계정이 만들어진 테스트 환경 DB)}"
out="$(cd "$(dirname "$0")/.." && pwd)/data/universities.csv"

run_psql() {
  if command -v psql >/dev/null 2>&1; then
    psql "$DATABASE_URL" "$@"
  elif command -v docker >/dev/null 2>&1; then
    local url
    url=$(printf '%s' "$DATABASE_URL" | sed -E 's#@(localhost|127\.0\.0\.1)([:/])#@host.docker.internal\2#')
    docker run --rm -i --add-host=host.docker.internal:host-gateway postgres:17 psql "$url" "$@"
  else
    echo "psql이나 docker가 필요합니다 (brew install libpq)" >&2
    exit 1
  fi
}

run_psql --no-psqlrc -At -v ON_ERROR_STOP=1 > "$out" <<'SQL'
SELECT d.domain
FROM university u
JOIN LATERAL (
    SELECT domain FROM uni_domain WHERE university_id = u.id ORDER BY id LIMIT 1
) d ON true
WHERE u.hidden = false
  AND EXISTS (SELECT 1 FROM department WHERE university_id = u.id)
ORDER BY u.id
LIMIT 100;
SQL

echo "$(wc -l < "$out" | tr -d ' ')개 학교 도메인 → $out"
