package com.back.nbe1214finalsour.domain.campus.service;

import com.back.nbe1214finalsour.domain.campus.dto.CampusSnapshotResponse;
import com.back.nbe1214finalsour.domain.click.dto.UniversityActivityResponse;
import com.back.nbe1214finalsour.domain.click.service.ClickActivityService;
import com.back.nbe1214finalsour.domain.item.dto.ActiveEffectResponse;
import com.back.nbe1214finalsour.domain.item.service.ActiveEffectService;
import com.back.nbe1214finalsour.domain.university.dto.UniversityDetailResponse;
import com.back.nbe1214finalsour.domain.university.service.UniversityQueryService;
import com.back.nbe1214finalsour.global.exception.BusinessException;
import com.back.nbe1214finalsour.global.exception.ErrorCode;
import com.back.nbe1214finalsour.global.security.AuthUser;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Locale;
import java.util.function.Supplier;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

@Slf4j
@Service
@RequiredArgsConstructor
public class CampusSnapshotService {
    private final ClickActivityService clickActivityService;
    private final UniversityQueryService universityQueryService;
    private final ActiveEffectService activeEffectService;

    private enum Part { ACTIVITY, DETAIL, EFFECT }

    public CampusSnapshotResponse getSnapshot(AuthUser user, String include) {
        EnumSet<Part> parts = parse(include);
        SnapshotCollector collector = new SnapshotCollector(user);
        UniversityActivityResponse activity = parts.contains(Part.ACTIVITY)
                ? collector.fetch("activity", () -> clickActivityService.getActivity(user.universityId())) : null;
        UniversityDetailResponse detail = parts.contains(Part.DETAIL)
                ? collector.fetch("detail", () -> universityQueryService.getUniversityDetail(user.universityId(), user.universityId())) : null;
        ActiveEffectResponse effect = parts.contains(Part.EFFECT)
                ? collector.fetch("effect", () -> activeEffectService.findActive(user.userId()).map(ActiveEffectResponse::from).orElse(null)) : null;
        if (collector.failed.size() == parts.size()) throw collector.first;
        return new CampusSnapshotResponse(activity, detail, effect, List.copyOf(collector.failed));
    }

    private static class SnapshotCollector {
        private final AuthUser user;
        private final List<String> failed = new ArrayList<>();
        private RuntimeException first;

        private SnapshotCollector(AuthUser user) {
            this.user = user;
        }

        private <T> T fetch(String part, Supplier<T> query) {
            try {
                return query.get();
            } catch (RuntimeException e) {
                if (first == null) first = e;
                failed.add(part);
                log.warn("캠퍼스 조회 실패: part={}, userId={}, universityId={}, error={}",
                        part, user.userId(), user.universityId(), e.toString());
                log.debug("캠퍼스 {} 조회 실패 상세", part, e);
                return null;
            }
        }
    }

    private EnumSet<Part> parse(String include) {
        if (include == null || include.isBlank()) throw new BusinessException(ErrorCode.COMMON_INVALID_INPUT);
        EnumSet<Part> parts = EnumSet.noneOf(Part.class);
        for (String value : include.split(",", -1)) {
            try {
                parts.add(Part.valueOf(value.trim().toUpperCase(Locale.ROOT)));
            } catch (IllegalArgumentException e) {
                throw new BusinessException(ErrorCode.COMMON_INVALID_INPUT);
            }
        }
        return parts;
    }
}
