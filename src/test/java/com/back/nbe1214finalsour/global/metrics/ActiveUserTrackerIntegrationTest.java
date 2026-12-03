package com.back.nbe1214finalsour.global.metrics;

import com.back.nbe1214finalsour.IntegrationTest;
import com.back.nbe1214finalsour.global.redis.RedisKey;
import com.back.nbe1214finalsour.global.security.AuthUser;
import com.back.nbe1214finalsour.global.security.Role;
import com.back.nbe1214finalsour.global.security.jwt.JwtProvider;
import io.micrometer.core.instrument.MeterRegistry;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

@IntegrationTest
class ActiveUserTrackerIntegrationTest {

    private static final String KEY = RedisKey.ACTIVE_USERS.of();

    @Autowired
    private StringRedisTemplate stringRedisTemplate;
    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private JwtProvider jwtProvider;
    @Autowired
    private MeterRegistry meterRegistry;

    private final MutableClock clock = new MutableClock(Instant.parse("2026-12-03T00:00:00Z"));
    private ActiveUserTracker tracker;

    @BeforeEach
    void setUp() {
        stringRedisTemplate.delete(KEY);
        tracker = new ActiveUserTracker(stringRedisTemplate, clock);
    }

    @Test
    @DisplayName("같은 사용자가 여러 번 요청해도 한 명으로 센다")
    void countsDistinctUsers() {
        tracker.record(1L);
        tracker.record(1L);
        clock.advance(Duration.ofMinutes(1));
        tracker.record(1L);
        tracker.record(2L);

        assertThat(tracker.countActive()).isEqualTo(2);
    }

    @Test
    @DisplayName("마지막 요청이 5분보다 오래된 사용자는 세지 않고, 정리하면 Redis에서도 지운다")
    void excludesUsersInactiveForFiveMinutes() {
        tracker.record(1L);
        clock.advance(Duration.ofMinutes(4));
        tracker.record(2L);
        clock.advance(Duration.ofMinutes(2)); // 1번은 6분, 2번은 2분 전

        assertThat(tracker.countActive()).isEqualTo(1);

        tracker.prune();
        assertThat(stringRedisTemplate.opsForZSet().zCard(KEY)).isEqualTo(1);
    }

    @Test
    @DisplayName("30초 안에 다시 요청하면 Redis에 다시 쓰지 않지만, 그 뒤 요청은 마지막 활동 시각을 갱신한다")
    void refreshesLastSeenAfterThrottle() {
        tracker.record(1L);
        clock.advance(Duration.ofSeconds(10));
        tracker.record(1L); // 30초 안: 갱신하지 않음
        clock.advance(Duration.ofMinutes(1));
        tracker.record(1L); // 갱신
        clock.advance(Duration.ofMinutes(4).plusSeconds(30)); // 처음 기록에서 5분 40초, 마지막 갱신에서 4분 30초

        assertThat(tracker.countActive()).isEqualTo(1);
    }

    @Test
    @DisplayName("로그인한 사용자의 API 요청은 활동 사용자 지표에 잡히고, 비로그인 요청은 잡히지 않는다")
    void authenticatedRequestIsCounted() throws Exception {
        double before = activeUsersGauge();

        mockMvc.perform(get("/api/v1/alliances/me"));
        assertThat(activeUsersGauge()).isEqualTo(before);

        String token = jwtProvider.createAccessToken(new AuthUser(987_654L, 1L, 1L, Role.USER), null);
        mockMvc.perform(get("/api/v1/alliances/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + token));
        assertThat(activeUsersGauge()).isEqualTo(before + 1);
    }

    private double activeUsersGauge() {
        return meterRegistry.get("users.active").gauge().value();
    }

    private static final class MutableClock extends Clock {
        private Instant now;

        MutableClock(Instant now) {
            this.now = now;
        }

        void advance(Duration duration) {
            now = now.plus(duration);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }
}
