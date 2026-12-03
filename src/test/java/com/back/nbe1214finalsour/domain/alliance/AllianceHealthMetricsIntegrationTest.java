package com.back.nbe1214finalsour.domain.alliance;

import com.back.nbe1214finalsour.IntegrationTest;
import com.back.nbe1214finalsour.domain.alliance.entity.Alliance;
import com.back.nbe1214finalsour.domain.alliance.entity.AllianceMatch;
import com.back.nbe1214finalsour.domain.alliance.repository.AllianceMatchRepository;
import com.back.nbe1214finalsour.domain.alliance.repository.AllianceRepository;
import com.back.nbe1214finalsour.domain.alliance.service.AllianceHealthMetrics;
import io.micrometer.core.instrument.MeterRegistry;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

import java.time.OffsetDateTime;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@IntegrationTest
@Transactional
class AllianceHealthMetricsIntegrationTest {

    @Autowired
    private AllianceHealthMetrics allianceHealthMetrics;
    @Autowired
    private MeterRegistry meterRegistry;
    @Autowired
    private AllianceRepository allianceRepository;
    @Autowired
    private AllianceMatchRepository allianceMatchRepository;
    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    @DisplayName("만료 시각이 5분 넘게 지났는데 EXPIRED가 아닌 연합만 센다")
    void countsOverdueAlliances() {
        // given
        allianceHealthMetrics.refresh();
        double before = gauge("alliance.overdue");
        createAllianceExpiredAgo("1 hour");
        createAllianceExpiredAgo("2 minutes"); // 아직 유예 시간 안
        allianceRepository.saveAndFlush(Alliance.create(name(), 72, OffsetDateTime.now())); // 진행 중

        // when
        allianceHealthMetrics.refresh();

        // then
        assertThat(gauge("alliance.overdue")).isEqualTo(before + 1);
    }

    @Test
    @DisplayName("끝날 시각이 5분 넘게 지났는데 IN_PROGRESS인 대결을 센다")
    void countsOverdueInProgressMatches() {
        // given
        allianceHealthMetrics.refresh();
        double before = gauge("alliance.match.overdue", "in_progress");
        OffsetDateTime now = OffsetDateTime.now();
        createInProgressMatch(now, now.minusHours(7)); // 6시간 대결, 1시간 전 종료 예정
        createInProgressMatch(now, now.minusHours(2)); // 아직 진행 중

        // when
        allianceHealthMetrics.refresh();

        // then
        assertThat(gauge("alliance.match.overdue", "in_progress")).isEqualTo(before + 1);
    }

    @Test
    @DisplayName("자동 정산 설정이 없으면 0을 내보낸다")
    void exposesAutoSettlementDisabled() {
        assertThat(gauge("alliance.settlement.auto.enabled")).isZero();
    }

    private void createAllianceExpiredAgo(String interval) {
        Alliance alliance = allianceRepository.saveAndFlush(Alliance.create(name(), 6, OffsetDateTime.now()));
        jdbcTemplate.update("UPDATE alliance SET created_at = now() - interval '1 day', expired_at = now() - ?::interval WHERE id = ?",
                interval, alliance.getId());
    }

    private void createInProgressMatch(OffsetDateTime now, OffsetDateTime startedAt) {
        Alliance a = allianceRepository.save(Alliance.create(name(), 72, now.minusHours(8)));
        Alliance b = allianceRepository.save(Alliance.create(name(), 72, now.minusHours(8)));
        AllianceMatch match = AllianceMatch.request(a.getId(), b.getId(), 6, now.plusHours(1));
        match.accept(startedAt);
        allianceMatchRepository.saveAndFlush(match);
    }

    private double gauge(String name) {
        return meterRegistry.get(name).gauge().value();
    }

    private double gauge(String name, String state) {
        return meterRegistry.get(name).tag("state", state).gauge().value();
    }

    private static String name() {
        return "M_" + UUID.randomUUID().toString().substring(0, 8);
    }
}
