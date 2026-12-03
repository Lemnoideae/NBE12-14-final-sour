package com.back.nbe1214finalsour.domain.campus.controller.docs;

import com.back.nbe1214finalsour.domain.campus.dto.CampusSnapshotResponse;
import com.back.nbe1214finalsour.global.response.ApiResponse;
import com.back.nbe1214finalsour.global.security.AuthUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;

@Tag(name = "캠퍼스", description = "내 캠퍼스 통합 조회")
public interface CampusSnapshotApiDocs {
    @Operation(summary = "내 캠퍼스 통합 조회", description = "activity, detail, effect 중 필요한 항목을 쉼표로 구분한다. 일부 조회 실패는 failed에 표시한다.")
    @ApiResponses({
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "200", description = "성공 또는 일부 실패"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "400", description = "잘못된 include"),
            @io.swagger.v3.oas.annotations.responses.ApiResponse(responseCode = "401", description = "인증 필요")
    })
    ApiResponse<CampusSnapshotResponse> getSnapshot(
            @Parameter(hidden = true) AuthUser user,
            @Parameter(description = "조회 항목", example = "activity,detail,effect", required = true) String include);
}
