package com.back.nbe1214finalsour.domain.alliance.dto;

import com.back.nbe1214finalsour.domain.alliance.entity.AllianceMatch;
import com.back.nbe1214finalsour.domain.alliance.entity.AllianceMatchStatus;

import java.time.OffsetDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;

public record AllianceMatchResponse(
        Long id, Long allianceAId, Long allianceBId, Long winnerAllianceId,
        AllianceMatchStatus status, Integer durationHours,
        OffsetDateTime requestExpiredAt, OffsetDateTime scheduledStartAt,
        OffsetDateTime startedAt, OffsetDateTime endedAt,
        Long aScore, Long bScore, List<Contribution> contributions
) {
    /** 대결 참가 학교의 점수 기여. 순서는 A1, A2, B1, B2다. */
    public record Contribution(Long allianceId, Long universityId, String universityName, Long score) {}

    public AllianceMatchResponse(Long id, Long allianceAId, Long allianceBId, Long winnerAllianceId,
                                 AllianceMatchStatus status, Integer durationHours,
                                 OffsetDateTime requestExpiredAt, OffsetDateTime scheduledStartAt,
                                 OffsetDateTime startedAt, OffsetDateTime endedAt, Long aScore, Long bScore) {
        this(id, allianceAId, allianceBId, winnerAllianceId, status, durationHours, requestExpiredAt,
                scheduledStartAt, startedAt, endedAt, aScore, bScore, List.of());
    }

    /** 신청·수락·취소 응답. 학교 이름을 읽지 않으므로 기여는 대결 상세 조회에서만 채운다. */
    public AllianceMatchResponse(AllianceMatch match) {
        this(match, List.of());
    }

    /** 대결 상세 응답. 학교 ID와 기여가 모두 있을 때만 기여를 채운다. */
    public AllianceMatchResponse(AllianceMatch match, Map<Long, String> names) {
        this(match, contributions(match, names));
    }

    private AllianceMatchResponse(AllianceMatch match, List<Contribution> contributions) {
        this(match.getId(), match.getAllianceAId(), match.getAllianceBId(), match.getWinnerAllianceId(),
                match.getStatus(), match.getDurationHours(), match.getRequestExpiredAt(), match.getScheduledStartAt(),
                match.getStartedAt(), match.getEndedAt(), match.getAScore(), match.getBScore(), contributions);
    }

    private static List<Contribution> contributions(AllianceMatch match, Map<Long, String> names) {
        List<Long> ids = Arrays.asList(match.getAUniversity1Id(), match.getAUniversity2Id(),
                match.getBUniversity1Id(), match.getBUniversity2Id());
        List<Long> scores = Arrays.asList(match.getAUniversity1Contribution(), match.getAUniversity2Contribution(),
                match.getBUniversity1Contribution(), match.getBUniversity2Contribution());
        if (ids.contains(null) || scores.contains(null)) return List.of();
        return IntStream.range(0, 4).mapToObj(i -> new Contribution(
                i < 2 ? match.getAllianceAId() : match.getAllianceBId(),
                ids.get(i), names.get(ids.get(i)), scores.get(i))).toList();
    }

    /**
     * 진행 중 점수를 Redis 값으로 바꾼다. 기여는 같은 해시에서 읽은 네 값이 있을 때만 바꾸고,
     * 없으면 DB 기여와 Redis 점수를 섞지 않도록 비운다.
     */
    public AllianceMatchResponse withScores(long aScore, long bScore, List<Long> scores) {
        List<Contribution> updated = scores.size() == 4 && contributions.size() == 4
                ? IntStream.range(0, 4).mapToObj(i -> {
                    Contribution c = contributions.get(i);
                    return new Contribution(c.allianceId(), c.universityId(), c.universityName(), scores.get(i));
                }).toList()
                : List.of();
        return new AllianceMatchResponse(id, allianceAId, allianceBId, winnerAllianceId, status, durationHours,
                requestExpiredAt, scheduledStartAt, startedAt, endedAt, aScore, bScore, updated);
    }
}
