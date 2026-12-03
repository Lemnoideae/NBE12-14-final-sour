package com.back.nbe1214finalsour.domain.click;

import com.back.nbe1214finalsour.IntegrationTest;
import com.back.nbe1214finalsour.global.redis.RedisKey;
import io.micrometer.core.instrument.MeterRegistry;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;

import static org.assertj.core.api.Assertions.assertThat;

@IntegrationTest
class ScoreFlushMetricsIntegrationTest {

    private static final String DIRTY_KEY = RedisKey.DIRTY_UNIV.of();
    private static final String FLUSHING_KEY = DIRTY_KEY + ":flushing";

    @Autowired
    private MeterRegistry meterRegistry;
    @Autowired
    private StringRedisTemplate stringRedisTemplate;

    @AfterEach
    void cleanUp() {
        stringRedisTemplate.opsForSet().remove(DIRTY_KEY, "metrics-test-1", "metrics-test-2");
        stringRedisTemplate.opsForSet().remove(FLUSHING_KEY, "metrics-test-3");
    }

    @Test
    @DisplayName("반영 대기 수는 dirty 세트와 flushing 세트 크기의 합이다")
    void pendingCountsDirtyAndFlushing() {
        // given
        double before = pendingUniv();

        // when
        stringRedisTemplate.opsForSet().add(DIRTY_KEY, "metrics-test-1", "metrics-test-2");
        stringRedisTemplate.opsForSet().add(FLUSHING_KEY, "metrics-test-3");

        // then
        assertThat(pendingUniv()).isEqualTo(before + 3);
    }

    private double pendingUniv() {
        return meterRegistry.get("score.flush.pending").tag("kind", "univ").gauge().value();
    }
}
