package com.back.nbe1214finalsour.domain.guestbook.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import org.jspecify.annotations.Nullable;

import java.time.OffsetDateTime;
import java.util.List;

public record GuestBookListResponse(List<Item> items, String nextCursor, boolean hasNext) {

    @Schema(name = "GuestBookItem")
    public record Item(Long id, String content, int likeCount, boolean likedByMe,
                       Author author, OffsetDateTime createdAt) {
    }

    public record Author(@Schema(description = "작성자 회원 ID. 탈퇴한 작성자는 null", nullable = true) Long userId,
                         String nickname, String universityName,
                         @Schema(description = "작성자 학교의 지금 로고. 없으면 null", nullable = true) @Nullable String universityLogoUrl) {
    }
}
