#!/usr/bin/env bash
# 격리 환경 DB에서 테스트 계정 학교별 공개 공격 대상을 뽑는다.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL이 필요합니다 (격리된 테스트 환경 DB)}"
: "${MIXED_TEST_ENV:?격리 환경인지 확인하고 MIXED_TEST_ENV=1을 설정하세요.}"
[[ "$MIXED_TEST_ENV" == 1 ]] || exit 1

out="$(cd "$(dirname "$0")/.." && pwd)/data/attack-targets.csv"
tmp=$(mktemp "${out}.XXXXXX")
trap 'rm -f "$tmp"' EXIT

psql "$DATABASE_URL" --no-psqlrc -At -F ',' -v ON_ERROR_STOP=1 > "$tmp" <<'SQL'
WITH test_schools AS (
    -- PerfAccountInitializer 및 export-universities.sh와 같은 학교 목록.
    SELECT u.id
    FROM university u
    WHERE u.hidden = false
      AND EXISTS (SELECT 1 FROM department d WHERE d.university_id = u.id)
      AND EXISTS (SELECT 1 FROM uni_domain d WHERE d.university_id = u.id)
    ORDER BY u.id
    LIMIT 100
)
SELECT source.id, target.id
FROM test_schools source
CROSS JOIN LATERAL (
    SELECT candidate.id
    FROM test_schools candidate
    WHERE candidate.id <> source.id
      -- AllianceUniversityRepository.existsCurrentAllyPair와 같은 현재 동맹 조건.
      AND NOT EXISTS (
        SELECT 1
        FROM alliance a
        JOIN alliance_university mine ON mine.alliance_id = a.id
        JOIN alliance_university other ON other.alliance_id = a.id
        WHERE mine.university_id = source.id AND other.university_id = candidate.id
          AND mine.status = 'ACCEPTED' AND other.status = 'ACCEPTED'
          AND mine.deleted_at IS NULL AND other.deleted_at IS NULL
          AND a.deleted_at IS NULL AND a.status <> 'EXPIRED' AND a.expired_at > CURRENT_TIMESTAMP
      )
    -- 다음 유효한 학교를 고르고, 마지막에서는 처음으로 돌아가 대상을 분산한다.
    ORDER BY (candidate.id < source.id), candidate.id
    LIMIT 1
) target
ORDER BY source.id;
SQL

if [[ ! -s "$tmp" ]]; then
  echo '공격 가능한 대상 학교가 없습니다.' >&2
  exit 1
fi
mv "$tmp" "$out"
printf '%s개 학교의 공격 대상 → %s\n' "$(wc -l < "$out" | tr -d ' ')" "$out"
