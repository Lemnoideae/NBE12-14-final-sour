package com.back.nbe1214finalsour.domain.university.repository.projections;

import java.math.BigDecimal;

public record LibraryCacheRow(Long universityId, BigDecimal latitude, BigDecimal longitude) {
}
