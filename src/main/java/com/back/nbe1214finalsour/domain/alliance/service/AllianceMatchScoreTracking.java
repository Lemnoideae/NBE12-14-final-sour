package com.back.nbe1214finalsour.domain.alliance.service;

import com.back.nbe1214finalsour.domain.alliance.entity.AllianceMatch;
import com.back.nbe1214finalsour.domain.alliance.entity.AllianceMatchStatus;
import com.back.nbe1214finalsour.domain.alliance.repository.AllianceMatchRepository;
import com.back.nbe1214finalsour.global.redis.RedisKey;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.ClassPathResource;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.OffsetDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Slf4j
@Component
@RequiredArgsConstructor
public class AllianceMatchScoreTracking {
    private static final RedisScript<Long> FINALIZE = RedisScript.of(
            new ClassPathResource("redis/finalize-alliance-match.lua"), Long.class);
    private final StringRedisTemplate redis;
    private final AllianceMatchRepository matches;

    // 대결 시작 트랜잭션 안에서 초기화한다. 초기화 실패 시 시작도 롤백한다.
    // 재시도는 아직 커밋되지 않은 대결만 대상으로 하므로 점수가 누적되기 전이다.
    public void initialize(AllianceMatch match) {
        redis.opsForHash().putAll(RedisKey.MATCH_SCORE.of(match.getId()), fields(
                match.getEndedAt(), match.getAUniversity1Id(), match.getAUniversity2Id(),
                match.getBUniversity1Id(), match.getBUniversity2Id(), 0L, 0L, 0L, 0L, 0L, 0L));
        List<String> cachedMatches = List.of(match.getAUniversity1Id(), match.getAUniversity2Id(),
                match.getBUniversity1Id(), match.getBUniversity2Id()).stream().map(RedisKey.UNIV_MATCH::of).toList();
        // 커밋 전에는 DB 조회가 새 대결을 볼 수 없으므로 커밋 이후 음성 캐시를 무효화한다.
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    try {
                        redis.delete(cachedMatches);
                    } catch (RuntimeException e) {
                        log.warn("대결 시작 캐시 무효화 실패: matchId={}", match.getId(), e);
                    }
                }
            });
        }
    }

    // 기존 수동/복구 스냅샷은 변경하지 않는다. 새 스냅샷은 전체 기여도가 있어야만 생성한다.
    public void finalizeScore(Long matchId) {
        AllianceMatch match = matches.findById(matchId).orElseThrow();
        if (match.getStatus() != AllianceMatchStatus.IN_PROGRESS || match.getDeletedAt() != null
                || match.getEndedAt() == null || match.getEndedAt().isAfter(OffsetDateTime.now())) {
            throw new IllegalStateException("종료 대상 대결이 아닙니다: " + matchId);
        }
        String snapshotKey = RedisKey.MATCH_SETTLEMENT_SNAPSHOT.of(matchId);
        // DB에 고정된 참가 학교 및 종료 시각을 Lua에서 검증한다.
        if (match.getAUniversity1Contribution() == null || match.getAUniversity2Contribution() == null
                || match.getBUniversity1Contribution() == null || match.getBUniversity2Contribution() == null) {
            if ("1".equals(redis.opsForHash().get(snapshotKey, "finalized"))) return;
            throw new IllegalStateException("대결별 학교 기여도 집계가 시작되지 않은 기존 대결입니다: " + matchId);
        }
        Long result = redis.execute(FINALIZE, List.of(RedisKey.MATCH_SCORE.of(matchId), snapshotKey),
                Long.toString(epochMicros(match.getEndedAt())), match.getAUniversity1Id().toString(),
                match.getAUniversity2Id().toString(), match.getBUniversity1Id().toString(),
                match.getBUniversity2Id().toString());
        if (!Long.valueOf(1L).equals(result)) {
            throw new IllegalStateException("대결 점수 마감 조건 또는 학교별 기여도 불일치: " + matchId);
        }
    }

    public static Map<String, String> fields(OffsetDateTime end, Long a1, Long a2, Long b1, Long b2,
                                               long aScore, long bScore, long c1, long c2, long c3, long c4) {
        Map<String, String> result = new HashMap<>();
        result.put("A", Long.toString(aScore));
        result.put("B", Long.toString(bScore));
        result.put("endMicros", Long.toString(epochMicros(end)));
        result.put("member:" + a1, "aUniversity1Contribution");
        result.put("member:" + a2, "aUniversity2Contribution");
        result.put("member:" + b1, "bUniversity1Contribution");
        result.put("member:" + b2, "bUniversity2Contribution");
        result.put("aUniversity1Contribution", Long.toString(c1));
        result.put("aUniversity2Contribution", Long.toString(c2));
        result.put("bUniversity1Contribution", Long.toString(c3));
        result.put("bUniversity2Contribution", Long.toString(c4));
        result.put("trackingVersion", "1");
        result.put("finalized", "0");
        return result;
    }

    private static long epochMicros(OffsetDateTime time) {
        // PostgreSQL timestamp의 microsecond 정밀도와 일치시킨다.
        return Math.addExact(Math.multiplyExact(time.toEpochSecond(), 1_000_000L), time.getNano() / 1_000);
    }
}
