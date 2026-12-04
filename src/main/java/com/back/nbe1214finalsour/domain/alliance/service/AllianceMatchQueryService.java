package com.back.nbe1214finalsour.domain.alliance.service;

import com.back.nbe1214finalsour.domain.alliance.dto.AllianceMatchResponse;
import com.back.nbe1214finalsour.domain.alliance.entity.AllianceMatchStatus;
import com.back.nbe1214finalsour.global.redis.RedisKey;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class AllianceMatchQueryService {
    private final AllianceListService lists;
    private final StringRedisTemplate redis;

    public AllianceMatchResponse match(long matchId, @Nullable Long school) {
        AllianceMatchResponse response = lists.match(matchId, school);
        if (response.status() == AllianceMatchStatus.IN_PROGRESS) {
            Map<Object, Object> scores = redis.opsForHash().entries(RedisKey.MATCH_SCORE.of(matchId));
            if (!scores.isEmpty()) {
                List<String> fields = List.of("aUniversity1Contribution", "aUniversity2Contribution",
                        "bUniversity1Contribution", "bUniversity2Contribution");
                List<Long> contributions = "1".equals(String.valueOf(scores.get("trackingVersion")))
                        && fields.stream().allMatch(scores::containsKey)
                        ? fields.stream().map(field -> Long.parseLong(scores.get(field).toString())).toList()
                        : List.of();
                return response.withScores(
                        Long.parseLong(scores.getOrDefault("A", "0").toString()),
                        Long.parseLong(scores.getOrDefault("B", "0").toString()), contributions);
            }
        }
        return response;
    }
}
