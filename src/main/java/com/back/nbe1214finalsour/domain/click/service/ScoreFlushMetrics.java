package com.back.nbe1214finalsour.domain.click.service;

import com.back.nbe1214finalsour.global.redis.RedisKey;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.binder.MeterBinder;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.util.Map;

/**
 * DB 반영을 기다리는 점수 대상 수를 종류별로 보여준다 ({@code score_flush_pending{kind}}).
 * 값은 dirty 세트와 반영 중인 {@code :flushing} 세트의 크기 합이다. flush가 밀리면 계속 늘어난다.
 * Prometheus가 수집할 때마다 Redis에 SCARD를 보낸다 (종류당 2번).
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ScoreFlushMetrics implements MeterBinder {

    private static final String FLUSHING = ":flushing";
    private static final Map<String, RedisKey> DIRTY_KEYS = Map.of(
            "user", RedisKey.DIRTY_USER,
            "univ", RedisKey.DIRTY_UNIV,
            "dept", RedisKey.DIRTY_DEPT,
            "clicker", RedisKey.DIRTY_CLICKER,
            "alliance", RedisKey.DIRTY_ALLIANCE,
            "match", RedisKey.DIRTY_MATCH
    );

    private final StringRedisTemplate stringRedisTemplate;

    @Override
    public void bindTo(MeterRegistry registry) {
        DIRTY_KEYS.forEach((kind, key) ->
                Gauge.builder("score.flush.pending", () -> pending(key.of()))
                        .description("DB 반영을 기다리는 점수 대상 수 (dirty + flushing)")
                        .tag("kind", kind)
                        .register(registry));
    }

    private double pending(String dirtyKey) {
        try {
            return size(dirtyKey) + size(dirtyKey + FLUSHING);
        } catch (Exception e) {
            // Redis 장애 때 수집이 실패하지 않도록 빈 값으로 둔다
            log.debug("[ScoreFlushMetrics] 대기 수 조회 실패: {}", dirtyKey, e);
            return Double.NaN;
        }
    }

    private long size(String key) {
        Long size = stringRedisTemplate.opsForSet().size(key);
        return size == null ? 0 : size;
    }
}
