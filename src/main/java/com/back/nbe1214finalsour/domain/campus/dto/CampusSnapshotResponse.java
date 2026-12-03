package com.back.nbe1214finalsour.domain.campus.dto;

import com.back.nbe1214finalsour.domain.click.dto.UniversityActivityResponse;
import com.back.nbe1214finalsour.domain.item.dto.ActiveEffectResponse;
import com.back.nbe1214finalsour.domain.university.dto.UniversityDetailResponse;
import java.util.List;

public record CampusSnapshotResponse(
        UniversityActivityResponse activity,
        UniversityDetailResponse detail,
        ActiveEffectResponse effect,
        List<String> failed
) {}
