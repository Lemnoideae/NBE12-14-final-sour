package com.back.nbe1214finalsour.domain.alliance;

import com.back.nbe1214finalsour.IntegrationTest;
import com.back.nbe1214finalsour.domain.alliance.entity.*;
import com.back.nbe1214finalsour.domain.alliance.repository.*;
import com.back.nbe1214finalsour.domain.alliance.service.*;
import com.back.nbe1214finalsour.domain.user.entity.User;
import com.back.nbe1214finalsour.domain.user.repository.UserRepository;
import com.back.nbe1214finalsour.global.crypto.EmailHasher;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.AfterEach;
import org.springframework.core.io.ClassPathResource;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import com.back.nbe1214finalsour.global.redis.RedisKey;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import java.time.OffsetDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import static org.assertj.core.api.Assertions.assertThat;

@IntegrationTest
@Transactional
class AllianceMatchFlowIntegrationTest {
    @Autowired AllianceMatchService matchService;
    @Autowired AllianceService allianceService;
    @Autowired AllianceRepository allianceRepository;
    @Autowired AllianceMatchRepository matchRepository;
    @Autowired UserRepository userRepository;
    @Autowired JdbcTemplate jdbc;
    @Autowired EmailHasher hasher;
    @Autowired PasswordEncoder encoder;
    @Autowired EntityManager em;
    @Autowired StringRedisTemplate redis;
    @Autowired AllianceMatchScoreTracking tracking;
    @Autowired AllianceMatchSettlementPreparationService preparation;
    @Autowired AllianceMatchSettlementOrchestrator orchestrator;
    @Autowired AllianceMatchSettlementRepository settlementRepository;
    private final List<String> isolatedKeys = new ArrayList<>();

    @AfterEach
    void clearTrackingKeys() {
        if (!isolatedKeys.isEmpty()) redis.delete(isolatedKeys);
    }

    record Member(Long userId, Long universityId) {}
    Member a1, a2, b1, b2;

    @BeforeEach
    void setUp() {
        a1 = createMember(); a2 = createMember();
        b1 = createMember(); b2 = createMember();
    }

    private Member createMember() {
        String key = UUID.randomUUID().toString().replace("-", "");
        Long uniId = jdbc.queryForObject("INSERT INTO university(name) VALUES(?) RETURNING id",
                Long.class, "연합대결테스트_" + key);
        Long deptId = jdbc.queryForObject("INSERT INTO department(university_id, name) VALUES (?, ?) RETURNING id",
                Long.class, uniId, "테스트학과");
        String email = "match-" + key + "@test.ac.kr";
        User user = User.create(uniId, deptId, "대결" + key.substring(0, 10),
                email, hasher.hash(email), encoder.encode("Passw0rd!"), OffsetDateTime.now());
        return new Member(userRepository.saveAndFlush(user).getId(), uniId);
    }

    private Alliance[] makePairedAlliances() {
        Alliance a = allianceService.createAlliance(a1.userId(), "대결연합A", 48);
        Alliance b = allianceService.createAlliance(b1.userId(), "대결연합B", 48);
        AllianceUniversity appA = allianceService.applyToAlliance(a2.userId(), a.getId());
        AllianceUniversity appB = allianceService.applyToAlliance(b2.userId(), b.getId());
        allianceService.approveApplication(a1.userId(), appA.getId());
        allianceService.approveApplication(b1.userId(), appB.getId());
        return new Alliance[]{a, b};
    }

    @Test
    void request_accept_persistsRealPostgresRows() {
        Alliance[] pair = makePairedAlliances();
        AllianceMatch requested = matchService.requestMatch(a1.userId(), pair[0].getId(), pair[1].getId(), 6);
        Long id = requested.getId();
        isolatedKeys.add(RedisKey.MATCH_SCORE.of(id));
        assertThat(id).isNotNull();
        AllianceMatch started = matchService.acceptMatch(b1.userId(), id);
        assertThat(started.getStatus()).isEqualTo(AllianceMatchStatus.IN_PROGRESS);
        em.flush();
        em.clear();
        AllianceMatch loaded = matchRepository.findById(id).orElseThrow();
        assertThat(loaded.getStatus()).isEqualTo(AllianceMatchStatus.IN_PROGRESS);
        assertThat(loaded.getEndedAt()).isEqualTo(loaded.getStartedAt().plusHours(6));
        assertThat(loadRoster(id)).containsExactly(a1.universityId(), a2.universityId(),
                b1.universityId(), b2.universityId());
        assertThat(allianceRepository.findById(pair[0].getId()).orElseThrow().getStatus())
                .isEqualTo(AllianceStatus.IN_MATCH);
        assertThat(allianceRepository.findById(pair[1].getId()).orElseThrow().getStatus())
                .isEqualTo(AllianceStatus.IN_MATCH);
    }

    @Test
    void scheduledMatchFreezesRosterAtActualStartOnly() {
        Alliance[] pair = makePairedAlliances();
        OffsetDateTime scheduled = OffsetDateTime.now().plusHours(1);
        Long id = matchService.requestMatch(a1.userId(), pair[0].getId(), pair[1].getId(), 6, scheduled).getId();
        isolatedKeys.add(RedisKey.MATCH_SCORE.of(id));
        assertThat(matchService.acceptMatch(b1.userId(), id).getStatus()).isEqualTo(AllianceMatchStatus.SCHEDULED);
        em.flush();
        assertThat(loadRoster(id)).containsOnlyNulls();
        matchService.startScheduledMatch(id);
        assertThat(loadRoster(id)).containsOnlyNulls();

        // 시계를 기다리지 않고 시작 워커에 마감이 지난 예약을 넘긴다.
        OffsetDateTime due = OffsetDateTime.now().minusMinutes(1);
        jdbc.update("UPDATE alliance_match SET scheduled_start_at = ? WHERE id = ?", due, id);
        em.clear();
        matchService.startScheduledMatch(id);
        em.flush();
        em.clear();

        AllianceMatch started = matchService.getMatch(id);
        OffsetDateTime actual = started.getStartedAt();
        assertThat(started.getStatus()).isEqualTo(AllianceMatchStatus.IN_PROGRESS);
        assertThat(actual).isAfter(due);
        assertThat(started.getEndedAt()).isEqualTo(actual.plusHours(6));
        assertThat(loadRoster(id)).containsExactly(a1.universityId(), a2.universityId(),
                b1.universityId(), b2.universityId());

        matchService.startScheduledMatch(id);
        em.flush();
        em.clear();
        assertThat(matchService.getMatch(id).getStartedAt()).isEqualTo(actual);
        assertThat(loadRoster(id)).containsExactly(a1.universityId(), a2.universityId(),
                b1.universityId(), b2.universityId());
    }

    @Test
    void clickAndAssistAreFrozenAndSettledWithoutDuplicatePayment() {
        Alliance[] pair = makePairedAlliances();
        Long id = matchService.requestMatch(a1.userId(), pair[0].getId(), pair[1].getId(), 6).getId();
        matchService.acceptMatch(b1.userId(), id);
        String scoreKey = RedisKey.MATCH_SCORE.of(id);
        String snapshotKey = RedisKey.MATCH_SETTLEMENT_SNAPSHOT.of(id);
        isolatedKeys.addAll(List.of(scoreKey, snapshotKey, "match:" + id + ":settled"));
        assertThat(redis.opsForHash().entries(scoreKey)).containsEntry("trackingVersion", "1")
                .containsEntry("aUniversity1Contribution", "0").containsEntry("bUniversity2Contribution", "0");
        // 클릭/지원 실제 Lua 실행. 일반 점수 키는 테스트 전용으로 격리한다.
        applyClick(id, a1, "A", 300);
        applyAssist(id, b2, "B", 60);
        applyClick(id, b1, "B", 40);
        assertThat(redis.opsForHash().entries(scoreKey)).containsEntry("A", "300").containsEntry("B", "100")
                .containsEntry("aUniversity1Contribution", "300").containsEntry("bUniversity1Contribution", "40")
                .containsEntry("bUniversity2Contribution", "60");
        assertThatThrownBy(() -> tracking.finalizeScore(id)).isInstanceOf(IllegalStateException.class);

        // 시계 대기 없이 마감 경계를 DB와 Redis 모두에 설정한다.
        OffsetDateTime end = OffsetDateTime.now().minusSeconds(1).truncatedTo(ChronoUnit.MICROS);
        em.flush();
        jdbc.update("UPDATE alliance_match SET ended_at = ?, started_at = ? WHERE id = ?", end, end.minusHours(6), id);
        em.clear();
        redis.opsForHash().put(scoreKey, "endMicros", Long.toString(end.toEpochSecond()*1_000_000L + end.getNano()/1_000));
        applyClick(id, a1, "A", 999); // 종료 이후 도착한 기존 캐시 요청
        tracking.finalizeScore(id);
        var provider = new RedisAllianceMatchSettlementSnapshotProvider(redis);
        var snapshot = provider.loadFinalSnapshot(id);
        assertThat(snapshot.aScore()).isEqualTo(300);
        assertThat(snapshot.bScore()).isEqualTo(100);
        assertThat(snapshot.bUniversity2Contribution()).isEqualTo(60);
        tracking.finalizeScore(id);
        assertThat(provider.loadFinalSnapshot(id)).isEqualTo(snapshot);
        // 승패 학교의 실제 점수는 정산 Lua가 참조하는 키에 넣는다.
        for (Member m : List.of(a1, a2, b1, b2)) redis.opsForZSet().add(RedisKey.RANK_UNIV.of(), m.universityId().toString(), 1000);
        try {
            preparation.prepare(id, snapshot);
            orchestrator.settleAndComplete(id);
            em.flush(); em.clear();
            assertThat(matchRepository.findById(id).orElseThrow().getStatus()).isEqualTo(AllianceMatchStatus.FINISHED);
            assertThat(settlementRepository.findById(id).orElseThrow().getStatus()).isEqualTo(AllianceMatchSettlementStatus.COMPLETED);
            orchestrator.settleAndComplete(id);
            assertThat(redis.opsForZSet().score(RedisKey.RANK_UNIV.of(), a1.universityId().toString())).isEqualTo(1050.0);
            assertThat(redis.opsForZSet().score(RedisKey.RANK_UNIV.of(), b2.universityId().toString())).isEqualTo(940.0);
        } finally {
            for (Member m : List.of(a1, a2, b1, b2)) {
                redis.opsForZSet().remove(RedisKey.RANK_UNIV.of(), m.universityId().toString());
                redis.opsForSet().remove(RedisKey.DIRTY_UNIV.of(), m.universityId().toString());
            }
        }
    }

    @Test
    void legacyMatchWithoutContributionsCannotBeFinalized() {
        Alliance[] pair = makePairedAlliances();
        Long id = matchService.requestMatch(a1.userId(), pair[0].getId(), pair[1].getId(), 6).getId();
        matchService.acceptMatch(b1.userId(), id);
        String scoreKey = RedisKey.MATCH_SCORE.of(id);
        String snapshotKey = RedisKey.MATCH_SETTLEMENT_SNAPSHOT.of(id);
        isolatedKeys.addAll(List.of(scoreKey, snapshotKey));
        em.flush();
        jdbc.update("""
                UPDATE alliance_match SET ended_at = now() - interval '1 second',
                    started_at = now() - interval '6 hours 1 second', a_university_1_contribution = NULL,
                    a_university_2_contribution = NULL, b_university_1_contribution = NULL,
                    b_university_2_contribution = NULL WHERE id = ?
                """, id);
        em.clear();
        redis.delete(scoreKey);
        redis.opsForHash().put(scoreKey, "A", "100");
        assertThatThrownBy(() -> tracking.finalizeScore(id)).isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("기존 대결");
        assertThat(redis.hasKey(snapshotKey)).isFalse();
    }

    private List<String> isolatedScriptKeys(long id, String kind, int size, int matchIndex) {
        List<String> keys = new ArrayList<>();
        for (int i = 0; i < size; i++) {
            String key = "test:match-flow:" + id + ":" + kind + ":" + i;
            if (i == matchIndex) key = RedisKey.MATCH_SCORE.of(id);
            else isolatedKeys.add(key);
            keys.add(key);
        }
        return keys;
    }

    private void applyClick(long id, Member member, String team, long score) {
        redis.execute(RedisScript.of(new ClassPathResource("redis/apply-click.lua"), List.class),
                isolatedScriptKeys(id, "click", 14, 9), member.universityId().toString(), "1",
                member.userId().toString(), Long.toString(score), "1", "1", team, Long.toString(id));
    }

    private void applyAssist(long id, Member target, String team, long score) {
        redis.execute(RedisScript.of(new ClassPathResource("redis/apply-assist.lua"), List.class),
                isolatedScriptKeys(id, "assist", 12, 5), target.universityId().toString(), Long.toString(score),
                "1", "200", "1", team, Long.toString(id), "1");
    }

    private List<Long> loadRoster(Long id) {
        return jdbc.queryForObject("""
                SELECT a_university_1_id, a_university_2_id, b_university_1_id, b_university_2_id
                FROM alliance_match WHERE id = ?
                """, (rs, _) -> Arrays.asList(rs.getObject(1, Long.class), rs.getObject(2, Long.class),
                rs.getObject(3, Long.class), rs.getObject(4, Long.class)), id);
    }

    @Test
    void request_cancel_then_canRequestAgain() {
        Alliance[] pair = makePairedAlliances();
        AllianceMatch first = matchService.requestMatch(a1.userId(), pair[0].getId(), pair[1].getId(), 6);
        matchService.cancelMatch(a1.userId(), first.getId());
        em.flush();
        AllianceMatch again = matchService.requestMatch(a1.userId(), pair[0].getId(), pair[1].getId(), 6);
        assertThat(again.getStatus()).isEqualTo(AllianceMatchStatus.REQUESTED);
        assertThat(again.getId()).isNotEqualTo(first.getId());
    }
}
