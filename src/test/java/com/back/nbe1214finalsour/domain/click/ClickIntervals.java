package com.back.nbe1214finalsour.domain.click;

import java.util.Collections;

/** 클릭·공격·지원 요청 본문의 clickIntervals. 클릭 사이의 간격이라 클릭 수 − 1개이고, 사람이 누를 수 있는 0.1초로 채운다 */
public final class ClickIntervals {

    private ClickIntervals() {
    }

    /** 클릭 수 − 1개의 0.1초 간격 JSON 배열. 예: 3이면 {@code [0.1,0.1]}, 1이면 {@code []} */
    public static String json(int clickCount) {
        return "[" + String.join(",", Collections.nCopies(Math.max(clickCount - 1, 0), "0.1")) + "]";
    }
}
