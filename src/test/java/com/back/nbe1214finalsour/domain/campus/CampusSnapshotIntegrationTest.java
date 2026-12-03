package com.back.nbe1214finalsour.domain.campus;

import com.back.nbe1214finalsour.IntegrationTest;
import com.back.nbe1214finalsour.domain.university.repository.UniversityCache;
import com.back.nbe1214finalsour.global.redis.RedisKey;
import com.back.nbe1214finalsour.global.security.AuthUser;
import com.back.nbe1214finalsour.global.security.Role;
import com.back.nbe1214finalsour.global.security.jwt.JwtProvider;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@IntegrationTest
class CampusSnapshotIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired StringRedisTemplate redis;
    @Autowired UniversityCache universityCache;
    @Autowired JwtProvider jwt;
    @Autowired ObjectMapper mapper;
    private long universityId;
    private final long userId = 987654321L;
    private String token;

    @BeforeEach
    void setUp() {
        universityId = jdbc.queryForObject("INSERT INTO university (name) VALUES ('캠퍼스통합테스트대') RETURNING id", Long.class);
        universityCache.load();
        token = "Bearer " + jwt.createAccessToken(new AuthUser(userId, universityId, null, Role.USER), null);
        redis.opsForHash().putAll(RedisKey.USER_EFFECT.of(userId), Map.of(
                "itemId", "1", "multiplier", "2.0", "expiredAt", Long.toString(Instant.now().plusSeconds(3600).toEpochMilli())));
    }

    @AfterEach
    void tearDown() {
        redis.delete(RedisKey.USER_EFFECT.of(userId));
        redis.delete(RedisKey.CACHE_UNIV_MEMBER_COUNT.of(universityId));
        jdbc.update("DELETE FROM university WHERE id = ?", universityId);
        universityCache.load();
    }

    @Test
    void matchesExistingApisWithActiveEffect() throws Exception {
        // 초 경계가 겹치면 같은 second를 얻을 때까지 재시도한다.
        JsonNode snapshot = null;
        JsonNode activity = null;
        for (int i = 0; i < 20; i++) {
            long second = Instant.now().getEpochSecond();
            for (long sec = second - 1; sec <= second + 1; sec++) {
                redis.opsForValue().set(RedisKey.CLICKS_UNIV_SECOND.of(universityId, sec), "12", Duration.ofSeconds(30));
                redis.opsForValue().set(RedisKey.ATTACKS_UNIV_SECOND.of(universityId, sec), "3", Duration.ofSeconds(30));
                redis.opsForValue().set(RedisKey.ASSISTS_UNIV_SECOND.of(universityId, sec), "7", Duration.ofSeconds(30));
            }
            snapshot = data("/api/v1/campus/me?include=activity,detail,effect");
            activity = data("/api/v1/universities/" + universityId + "/activity");
            if (snapshot.get("activity").get("second").equals(activity.get("second"))) break;
        }
        assertThat(snapshot.get("activity")).isEqualTo(activity);
        assertThat(activity.get("clicks").asLong()).isEqualTo(12L);
        assertThat(activity.get("attacks").asLong()).isEqualTo(3L);
        assertThat(activity.get("assists").asLong()).isEqualTo(7L);
        assertThat(snapshot.get("detail")).isEqualTo(data("/api/v1/universities/" + universityId));
        JsonNode actualEffect = snapshot.get("effect");
        JsonNode existingEffect = data("/api/v1/items/me/active");
        assertThat(actualEffect.isNull()).isFalse();
        // 남은 초는 두 요청 사이에 줄어들 수 있으므로 5초 이내 차이를 허용한다.
        assertThat(actualEffect.get("remainingSeconds").asLong() - existingEffect.get("remainingSeconds").asLong()).isBetween(0L, 5L);
        for (String field : new String[]{"itemId", "name", "multiplier", "expiredAt"}) {
            assertThat(actualEffect.get(field)).isEqualTo(existingEffect.get(field));
        }
        assertThat(snapshot.get("failed").isEmpty()).isTrue();
    }

    private JsonNode data(String path) throws Exception {
        String body = mvc.perform(get(path).header("Authorization", token)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return mapper.readTree(body).get("data");
    }
}
