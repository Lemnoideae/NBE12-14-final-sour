package com.back.nbe1214finalsour.domain.university.dto;

import java.util.List;

public record UniversityMapResponse(
        long rank,
        long universityId,
        String name,
        String logoUrl,
        long totalScore,
        List<LibraryCoordinate> libraries
) {
}