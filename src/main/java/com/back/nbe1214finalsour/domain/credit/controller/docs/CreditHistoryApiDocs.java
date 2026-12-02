package com.back.nbe1214finalsour.domain.credit.controller.docs;

import com.back.nbe1214finalsour.domain.credit.dto.CreditHistoryResponse;
import com.back.nbe1214finalsour.global.response.ApiResponse;
import com.back.nbe1214finalsour.global.security.AuthUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

/** {@link com.back.nbe1214finalsour.domain.credit.controller.CreditHistoryController}의 API 문서. */
@Tag(name = "크레딧", description = "크레딧 충전·사용 내역")
public interface CreditHistoryApiDocs {

    // 검증 표시(@Min, @Max)는 이 인터페이스에만 둔다. 구현(CreditHistoryController)에도 붙이면 Hibernate Validator가 막는다 (HV000151)
    @Operation(
            summary = "크레딧 내역",
            description = """
                    내 크레딧 충전·사용 내역을 생성 시각 최신순으로 한 페이지 조회하고, 현재 잔액을 함께 준다.

                    - page: 0부터 시작, 기본 0 / size: 1~100, 기본 20
                    - type은 CHARGE(충전) / USE(사용). amount는 항상 양수
                    - USE면 item(아이템 id·이름), CHARGE면 orderId가 있고 나머지 하나는 null
                    - creditBalance는 현재 잔액. 목록과 같은 시점 값이라 맨 위 내역의 balanceAfter와 맞는다 (첫 페이지 기준)
                    - createdAt은 KST(+09:00)
                    """)
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "조회 성공"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400",
                    description = CreditErrorDocs.HISTORY_BAD_REQUEST),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401",
                    description = CreditErrorDocs.UNAUTHORIZED)
    })
    ApiResponse<CreditHistoryResponse> getMyHistory(
            AuthUser user,
            @Parameter(description = "페이지 번호 (0부터)", example = "0") @Min(0) int page,
            @Parameter(description = "페이지 크기", example = "20") @Min(1) @Max(100) int size);
}