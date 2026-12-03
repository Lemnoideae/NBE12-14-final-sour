package com.back.nbe1214finalsour.domain.campus;

import com.back.nbe1214finalsour.IntegrationTest;
import com.back.nbe1214finalsour.domain.university.entity.Department;
import com.back.nbe1214finalsour.domain.university.repository.DepartmentRepository;
import com.back.nbe1214finalsour.domain.university.repository.UniversityCache;
import com.back.nbe1214finalsour.domain.university.repository.UniversityRepository;
import com.back.nbe1214finalsour.domain.user.entity.User;
import com.back.nbe1214finalsour.domain.user.repository.UserRepository;
import com.back.nbe1214finalsour.global.crypto.EmailHasher;
import com.back.nbe1214finalsour.global.redis.RedisKey;
import com.back.nbe1214finalsour.global.security.AuthUser;
import com.back.nbe1214finalsour.global.security.Role;
import com.back.nbe1214finalsour.global.security.jwt.JwtProvider;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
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
    @Autowired UniversityRepository universities;
    @Autowired DepartmentRepository departments;
    @Autowired UserRepository users;
    @Autowired EmailHasher emailHasher;
    @Autowired JwtProvider jwt;
    @Autowired ObjectMapper mapper;
    private long universityId;
    private long userId;
    private long firstDepartmentId;
    private long secondDepartmentId;
    private final Set<String> activityKeys = new HashSet<>();
    private String token;

    @BeforeEach
    void setUp() {
        universityId = jdbc.queryForObject("INSERT INTO university (name) VALUES ('캠퍼스통합테스트대') RETURNING id", Long.class);
        universityCache.load();
        var university = universities.findById(universityId).orElseThrow();
        firstDepartmentId = departments.saveAndFlush(new Department(university, "캠퍼스컴퓨터학과")).getId();
        secondDepartmentId = departments.saveAndFlush(new Department(university, "캠퍼스수학과")).getId();
        String email = "campus-snapshot@test.ac.kr";
        userId = users.saveAndFlush(User.create(universityId, firstDepartmentId, "캠퍼스기여자", email,
                emailHasher.hash(email), "{noop}unused", OffsetDateTime.now())).getId();
        redis.opsForZSet().add(RedisKey.RANK_UNIV.of(), Long.toString(universityId), 15000);
        redis.opsForZSet().add(RedisKey.RANK_DEPT.of(universityId), Long.toString(firstDepartmentId), 5000);
        redis.opsForZSet().add(RedisKey.RANK_DEPT.of(universityId), Long.toString(secondDepartmentId), 3000);
        redis.opsForZSet().add(RedisKey.RANK_USER.of(universityId), Long.toString(userId), 2500);
        token = "Bearer " + jwt.createAccessToken(new AuthUser(userId, universityId, firstDepartmentId, Role.USER), null);
        redis.opsForHash().putAll(RedisKey.USER_EFFECT.of(userId), Map.of(
                "itemId", "1", "multiplier", "2.0", "expiredAt", Long.toString(Instant.now().plusSeconds(3600).toEpochMilli())));
    }

    @AfterEach
    void tearDown() {
        redis.delete(RedisKey.USER_EFFECT.of(userId));
        redis.delete(RedisKey.CACHE_UNIV_MEMBER_COUNT.of(universityId));
        redis.delete(RedisKey.RANK_DEPT.of(universityId));
        redis.delete(RedisKey.RANK_USER.of(universityId));
        redis.opsForZSet().remove(RedisKey.RANK_UNIV.of(), Long.toString(universityId));
        if (!activityKeys.isEmpty()) redis.delete(activityKeys);
        jdbc.update("DELETE FROM users WHERE id = ?", userId);
        jdbc.update("DELETE FROM department WHERE university_id = ?", universityId);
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
                putActivity(RedisKey.CLICKS_UNIV_SECOND.of(universityId, sec), "12");
                putActivity(RedisKey.ATTACKS_UNIV_SECOND.of(universityId, sec), "3");
                putActivity(RedisKey.ASSISTS_UNIV_SECOND.of(universityId, sec), "7");
            }
            snapshot = data("/api/v1/campus/me?include=activity,detail,effect");
            activity = data("/api/v1/universities/" + universityId + "/activity");
            if (snapshot.get("activity").get("second").equals(activity.get("second"))) break;
        }
        assertThat(snapshot.get("activity")).isEqualTo(activity);
        assertThat(activity.get("clicks").asLong()).isEqualTo(12L);
        assertThat(activity.get("attacks").asLong()).isEqualTo(3L);
        assertThat(activity.get("assists").asLong()).isEqualTo(7L);
        JsonNode snapshotDetail = snapshot.get("detail");
        JsonNode existingDetail = data("/api/v1/universities/" + universityId);
        for (JsonNode detail : new JsonNode[]{snapshotDetail, existingDetail}) {
            assertThat(detail.get("topDepartments").size()).isEqualTo(2);
            assertThat(detail.get("topDepartments").get(0).get("id").asLong()).isEqualTo(firstDepartmentId);
            assertThat(detail.get("topDepartments").get(1).get("id").asLong()).isEqualTo(secondDepartmentId);
            assertThat(detail.get("topContributors").size()).isEqualTo(1);
            assertThat(detail.get("topContributors").get(0).get("userId").asLong()).isEqualTo(userId);
            assertThat(detail.get("rank").isNull()).isFalse();
            assertThat(detail.get("totalScore").asLong()).isEqualTo(15000L);
        }
        assertThat(snapshotDetail).isEqualTo(existingDetail);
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

    private void putActivity(String key, String value) {
        activityKeys.add(key);
        redis.opsForValue().set(key, value, Duration.ofSeconds(30));
    }

    private JsonNode data(String path) throws Exception {
        String body = mvc.perform(get(path).header("Authorization", token)).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return mapper.readTree(body).get("data");
    }
}
