package com.back.nbe1214finalsour.domain.guestbook.dto;

import com.back.nbe1214finalsour.domain.user.entity.UserStatus;
import java.time.OffsetDateTime;
import org.jspecify.annotations.Nullable;

/** 목록 조회에 필요한 필드만 가져오는 내부 조회 DTO. */
public record GuestBookListRow(
        Long id, String content, int likeCount,
        Long authorId, UserStatus authorStatus, OffsetDateTime authorDeletedAt,
        String authorNickname, String authorUniversityName, @Nullable String authorUniversityLogoUrl,
        OffsetDateTime createdAt) {
}
