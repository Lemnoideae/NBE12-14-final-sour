package com.back.nbe1214finalsour.domain.click;

import com.back.nbe1214finalsour.IntegrationTest;
import com.back.nbe1214finalsour.global.redis.RedisKey;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;

import java.time.Duration;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * {@code zincrby-with-ttl.lua}를 실제 Redis(Testcontainers)에 돌려 확인한다.
 */
@IntegrationTest
class ZincrbyWithTtlScriptTest {

    private static final RedisScript<Long> ZINCRBY_WITH_TTL =
            RedisScript.of(new ClassPathResource("redis/zincrby-with-ttl.lua"), Long.class);

    private static final int ABUSE_RANK_SECONDS = 60 * 60 * 72;
    private static final String DAY = "20000102";

    private static final long USER_ID = 900_411L;
    private static final long OTHER_USER_ID = 900_412L;

    @Autowired
    private StringRedisTemplate redis;

    @BeforeEach
    @AfterEach
    void cleanUp() {
        redis.delete(RedisKey.RANK_USER_ABUSE.of(DAY));
    }

    @Test
    @DisplayName("처음 기록하면 점수를 1 올리고 순위 키에 72시간 만료를 건다")
    void recordsScoreAndSetsTtl() {
        // given
        String key = RedisKey.RANK_USER_ABUSE.of(DAY);

        // when
        Long result = record(USER_ID);

        // then
        assertThat(result).isEqualTo(1L);
        assertThat(abuseCount(USER_ID)).isEqualTo(1.0);
        assertThat(redis.getExpire(key)).isPositive().isLessThanOrEqualTo(ABUSE_RANK_SECONDS);
    }

    @Test
    @DisplayName("이미 만료가 걸린 순위 키는 다시 기록해도 만료를 늘리지 않는다")
    void accumulatesScoreWithoutExtendingExistingTtl() {
        // given
        String key = RedisKey.RANK_USER_ABUSE.of(DAY);
        record(USER_ID);
        redis.expire(key, Duration.ofSeconds(100));

        // when
        record(USER_ID);

        // then
        assertThat(abuseCount(USER_ID)).isEqualTo(2.0);
        assertThat(redis.getExpire(key)).isPositive().isLessThanOrEqualTo(100L);
    }

    @Test
    @DisplayName("기존 키에 TTL이 없으면 점수를 누적하면서 72시간 만료를 건다")
    void setsTtlWhenExistingKeyHasNoTtl() {
        // given
        String key = RedisKey.RANK_USER_ABUSE.of(DAY);
        redis.opsForZSet().incrementScore(key, String.valueOf(USER_ID), 1);
        assertThat(redis.getExpire(key)).isEqualTo(-1L);

        // when
        record(USER_ID);

        // then
        assertThat(abuseCount(USER_ID)).isEqualTo(2.0);
        assertThat(redis.getExpire(key)).isPositive().isLessThanOrEqualTo(ABUSE_RANK_SECONDS);
    }

    @Test
    @DisplayName("회원마다 따로 기록되고, member는 평문 userId다")
    void recordsPerUserSeparately() {
        // given & when
        record(USER_ID);
        record(OTHER_USER_ID);

        // then
        assertThat(redis.opsForZSet().range(RedisKey.RANK_USER_ABUSE.of(DAY), 0, -1))
                .containsExactlyInAnyOrder(String.valueOf(USER_ID), String.valueOf(OTHER_USER_ID));
        assertThat(abuseCount(USER_ID)).isEqualTo(1.0);
        assertThat(abuseCount(OTHER_USER_ID)).isEqualTo(1.0);
    }

    private Long record(long userId) {
        return redis.execute(
                ZINCRBY_WITH_TTL,
                List.of(RedisKey.RANK_USER_ABUSE.of(DAY)),
                "1",
                String.valueOf(userId),
                String.valueOf(ABUSE_RANK_SECONDS));
    }

    private Double abuseCount(long userId) {
        return redis.opsForZSet().score(RedisKey.RANK_USER_ABUSE.of(DAY), String.valueOf(userId));
    }
}
