package com.back.nbe1214finalsour.domain.credit.controller.docs;

/**
 * 크레딧 API가 내는 에러 설명.
 *
 * <p>에러 응답 본문은 {@code {"code": "<에러 코드>", "message": "<메시지>", "data": null}}이다.
 * 입력 검증 실패(COMMON_INVALID_INPUT)는 data에 필드 목록이 들어간다.
 */
final class CreditErrorDocs {

    static final String UNAUTHORIZED = """
            `COMMON_UNAUTHORIZED` 토큰 없음 / `COMMON_INVALID_TOKEN` / `COMMON_EXPIRED_TOKEN` / \
            `AUTH_SESSION_REPLACED` 다른 기기에서 로그인함""";

    static final String HISTORY_BAD_REQUEST = """
            `COMMON_INVALID_INPUT` page가 0보다 작거나 size가 1~100 밖, 또는 정수가 아님""";

    private CreditErrorDocs() {
    }
}