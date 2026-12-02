package com.back.nbe1214finalsour.domain.credit.controller.docs;

import com.back.nbe1214finalsour.domain.credit.dto.CreditHistoryResponse;
import com.back.nbe1214finalsour.global.response.ApiResponse;
import com.back.nbe1214finalsour.global.security.AuthUser;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

/** {@link com.back.nbe1214finalsour.domain.credit.controller.CreditHistoryController}의 API 문서. */
public interface CreditHistoryApiDocs {

    // 검증 표시(@Min, @Max)는 이 인터페이스에만 둔다. 구현(CreditHistoryController)에도 붙이면 Hibernate Validator가 막는다 (HV000151)
    ApiResponse<CreditHistoryResponse> getMyHistory(
            AuthUser user,
            @Min(0) int page,
            @Min(1) @Max(100) int size);
}