package com.back.nbe1214finalsour.domain.user.dto;

import io.swagger.v3.oas.annotations.media.Schema;

/** 로그인한 회원에게 공개하는 프로필. 이메일·권한·상태·재화는 포함하지 않는다. */
@Schema(description = "회원 공개 프로필")
public record UserProfileResponse(
        Long id,
        String nickname,
        @Schema(description = "개인 로고 URL. 없으면 null", nullable = true) String profileImageUrl,
        UniversityInfo university,
        DepartmentInfo department,
        ClickerInfo clicker,
        long totalContribScore,
        long totalAttackScore) {

    public record UniversityInfo(Long id, String name,
                                 @Schema(description = "학교 로고 URL. 없으면 null", nullable = true) String logoUrl) { }
    public record DepartmentInfo(Long id, String name) { }
    public record ClickerInfo(Long level, int clickPower) { }
}
