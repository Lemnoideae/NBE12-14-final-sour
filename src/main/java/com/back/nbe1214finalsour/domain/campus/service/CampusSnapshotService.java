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
        UniversityActivityResponse activity = null;
        UniversityDetailResponse detail = null;
        ActiveEffectResponse effect = null;
        List<String> failed = new ArrayList<>();
        RuntimeException first = null;

        if (parts.contains(Part.ACTIVITY)) {
            try {
                activity = clickActivityService.getActivity(user.universityId());
            } catch (RuntimeException e) {
                first = e;
                failed.add("activity");
                log.warn("캠퍼스 활동 조회 실패", e);
            }
        }
        if (parts.contains(Part.DETAIL)) {
            try {
                detail = universityQueryService.getUniversityDetail(user.universityId(), user.universityId());
            } catch (RuntimeException e) {
                if (first == null) first = e;
                failed.add("detail");
                log.warn("캠퍼스 학교 상세 조회 실패", e);
            }
        }
        if (parts.contains(Part.EFFECT)) {
            try {
                effect = activeEffectService.findActive(user.userId()).map(ActiveEffectResponse::from).orElse(null);
            } catch (RuntimeException e) {
                if (first == null) first = e;
                failed.add("effect");
                log.warn("캠퍼스 적용 효과 조회 실패", e);
            }
        }
        if (failed.size() == parts.size()) throw first;
        return new CampusSnapshotResponse(activity, detail, effect, List.copyOf(failed));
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
