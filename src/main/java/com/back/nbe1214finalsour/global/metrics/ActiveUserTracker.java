package com.back.nbe1214finalsour.global.metrics;

import com.back.nbe1214finalsour.global.redis.RedisKey;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.binder.MeterBinder;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 최근 5분 안에 로그인한 상태로 API를 호출한 사용자 수를 센다 ({@code users_active}).
 * JWT라 서버에 접속 세션이 없어서, 마지막 요청 시각을 Redis ZSET에 남겨 "접속자"로 본다.
 * 서버가 여러 대여도 같은 키를 쓰므로 한 사용자는 한 번만 센다.
 *
 * <p>요청마다 Redis에 쓰지 않도록, 이 서버에서 같은 사용자를 30초 안에 이미 기록했으면 건너뛴다.
 * 그래서 마지막 활동 시각은 최대 30초 늦게 반영된다.
 */
@Slf4j
@Component
public class ActiveUserTracker implements MeterBinder {

    static final Duration WINDOW = Duration.ofMinutes(5);
    private static final long THROTTLE_MILLIS = Duration.ofSeconds(30).toMillis();

    private final StringRedisTemplate stringRedisTemplate;
    private final Clock clock;
    private final Map<Long, Long> lastRecordedMillis = new ConcurrentHashMap<>();

    public ActiveUserTracker(StringRedisTemplate stringRedisTemplate, Clock clock) {
        this.stringRedisTemplate = stringRedisTemplate;
        this.clock = clock;
    }

    /** 사용자의 마지막 활동 시각을 남긴다. 지표 기록 실패는 요청에 영향을 주지 않는다 */
    public void record(long userId) {
        long now = clock.millis();
        Long last = lastRecordedMillis.get(userId);
        if (last != null && now - last < THROTTLE_MILLIS) {
            return;
        }
        lastRecordedMillis.put(userId, now);
        try {
            stringRedisTemplate.opsForZSet().add(RedisKey.ACTIVE_USERS.of(), String.valueOf(userId), now);
        } catch (Exception e) {
            lastRecordedMillis.remove(userId);
            log.debug("[ActiveUser] 활동 기록 실패: userId={}", userId, e);
        }
    }

    /** 최근 5분 안에 활동한 사용자 수 */
    public long countActive() {
        Long count = stringRedisTemplate.opsForZSet()
                .count(RedisKey.ACTIVE_USERS.of(), windowStart(), Double.POSITIVE_INFINITY);
        return count == null ? 0 : count;
    }

    /** 5분 지난 기록을 Redis와 이 서버의 메모리에서 지운다 */
    @Scheduled(initialDelayString = "PT1M", fixedDelayString = "PT1M")
    public void prune() {
        double windowStart = windowStart();
        lastRecordedMillis.values().removeIf(millis -> millis < windowStart);
        try {
            stringRedisTemplate.opsForZSet()
                    .removeRangeByScore(RedisKey.ACTIVE_USERS.of(), Double.NEGATIVE_INFINITY, windowStart - 1);
        } catch (Exception e) {
            log.warn("[ActiveUser] 오래된 활동 기록 정리 실패", e);
        }
    }

    @Override
    public void bindTo(MeterRegistry registry) {
        Gauge.builder("users.active", this::activeOrNaN)
                .description("최근 5분 안에 로그인한 상태로 API를 호출한 사용자 수")
                .register(registry);
    }

    private double activeOrNaN() {
        try {
            return countActive();
        } catch (Exception e) {
            // Redis 장애 때 수집이 실패하지 않도록 빈 값으로 둔다
            log.debug("[ActiveUser] 활동 사용자 수 조회 실패", e);
            return Double.NaN;
        }
    }

    private double windowStart() {
        return clock.millis() - WINDOW.toMillis();
    }
}
