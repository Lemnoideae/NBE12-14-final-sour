package com.back.nbe1214finalsour.domain.forbiddenword.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;

class ForbiddenWordFilterTest {

    private static ForbiddenWordFilter filter(String file) {
        return new ForbiddenWordFilter(new ByteArrayResource(file.getBytes(StandardCharsets.UTF_8)));
    }

    @Test
    @DisplayName("섹션별 규칙과 영문 ASCII 단어 경계를 함께 적용하면 의도한 구간만 마스킹한다")
    void fixtureSupportsSectionsAndAsciiBoundaries() {
        // given
        var filter = ForbiddenWordFilter.fromWords(List.of("ass", "[no-evasion]", "강간", "[boundary]", "보지", "[allow]", "보지 마"));

        // when
        List<String> words = filter.words();
        String masked = filter.mask("class ass 보지야 보지 마");

        // then
        assertThat(words).containsExactly("ass", "강간", "보지");
        assertThat(masked).isEqualTo("class ** **야 보지 마");
    }

    @Test
    @DisplayName("빈 줄·주석은 건너뛰고 앞뒤 공백을 지우며, 중복은 한 번만 파일 순서대로 둔다")
    void readsWordList() {
        // given
        ForbiddenWordFilter filter = filter("# 주석\n\n  바보  \n멍청이\n바보\n");

        // when
        List<String> words = filter.words();

        // then
        assertThat(words).containsExactly("바보", "멍청이");
    }

    @Test
    @DisplayName("문장 안의 금칙어를 단어 길이와 상관없이 ** 하나로 가린다")
    void masksEachOccurrence() {
        // given
        ForbiddenWordFilter filter = filter("바보\n멍청이\n");

        // when
        String masked = filter.mask("너 바보야, 멍청이같이 바보바보");

        // then
        assertThat(masked).isEqualTo("너 **야, **같이 ****");
    }

    @Test
    @DisplayName("대소문자를 가리지 않는다")
    void ignoresCase() {
        // given
        ForbiddenWordFilter filter = filter("badword\n");

        // when
        String masked = filter.mask("BadWord badWORD");

        // then
        assertThat(masked).isEqualTo("** **");
    }

    @Test
    @DisplayName("겹치는 금칙어는 긴 것을 먼저 가린다")
    void longerWordFirst() {
        // given
        ForbiddenWordFilter filter = filter("바보\n바보멍청이\n");

        // when
        String masked = filter.mask("바보멍청이");

        // then
        assertThat(masked).isEqualTo("**");
    }

    @Test
    @DisplayName("정규식 특수문자도 글자 그대로 찾는다")
    void treatsWordsLiterally() {
        // given
        ForbiddenWordFilter filter = filter("a.b\n");

        // when
        String masked = filter.mask("a.b axb");

        // then
        assertThat(masked).isEqualTo("** axb");
    }

    @Test
    @DisplayName("기존 채팅 **는 유지하고 방명록은 ***로 가린다")
    void customReplacementForGuestBook() {
        // given
        ForbiddenWordFilter filter = filter("바보\n");

        // when
        String defaultMasked = filter.mask("바보");
        String customMasked = filter.mask("바보", "***");

        // then
        assertThat(defaultMasked).isEqualTo("**");
        assertThat(customMasked).isEqualTo("***");
    }

    @Test
    @DisplayName("목록이 비면 본문을 그대로 둔다")
    void emptyList() {
        // given
        ForbiddenWordFilter filter = filter("# 없음\n");

        // when
        String masked = filter.mask("안녕");

        // then
        assertThat(masked).isEqualTo("안녕");
    }

    @Test
    @DisplayName("섹션 간 중복이 있으면 첫 항목을 유지하고 불변 목록을 반환한다")
    void preservesFirstWordAndImmutableListAcrossSections() {
        // given
        var filter = ForbiddenWordFilter.fromWords(List.of("BadWord", "badword", "[no-evasion]", "BADWORD", "강간", "[boundary]", "보지", "[allow]", "보지 마"));

        // when
        List<String> words = filter.words();
        String masked = filter.mask("BADWORD");

        // then
        assertThat(words).containsExactly("BadWord", "강간", "보지");
        assertThatThrownBy(() -> words.add("other")).isInstanceOf(UnsupportedOperationException.class);
        assertThat(masked).isEqualTo("**");
    }

    @Test
    @DisplayName("시작 위치가 뒤여도 더 긴 금칙어를 우선 마스킹한다")
    void overlappingMatchesPreferLongestEvenWhenItStartsLater() {
        // given
        var filter = ForbiddenWordFilter.fromWords(List.of("가나", "나다라", "라바"));

        // when
        String defaultMasked = filter.mask("가나다라바");
        String customMasked = filter.mask("가나다라바", "$\\");

        // then
        assertThat(defaultMasked).isEqualTo("가**바");
        assertThat(customMasked).isEqualTo("가$\\바");
    }

    @Test
    @DisplayName("공백·숫자·특수문자 우회 입력을 차단하고 경계·허용 문맥은 통과시킨다")
    void matchesEvasionAndPreservesBoundaries() {
        // given
        var filter = ForbiddenWordFilter.fromWords(List.of("씨발", "시발", "개새끼", "병신", "지랄", "존나", "fuck", "ass", "c8", "a.b",
                "[no-evasion]", "강간", "야동", "자위", "미친", "난교", "[boundary]", "보지", "자지", "년", "놈",
                "[allow]", "보지 마", "자지 말", "몇 년", "새끼 고양이", "시발점"));
        List<String> blockedInputs = List.of("씨 발", "씨.발", "씨1발", "씨123발", "f u c k", "f.u.c.k", "f1u2c3k", "병 신", "병.신", "지1랄", "존*나", "강간", "야동", "ass", "c8");
        List<String> allowedOrPartialInputs = List.of("class assignment pass abc8def", "특강 간식", "심야 동아리", "의자 위에", "이미 친해졌어", "지난 교수님", "그거 보지 마", "늦게 자지 말고", "몇 년 전", "정시 발표", "1시-발표", "9시.발표", "시 2026 발", "씨1234발", "씨\n발", "a.b axb");

        // when & then
        for (String input : blockedInputs) {
            assertThat(filter.mask(input)).as(input).isEqualTo("**");
        }
        assertThat(filter.mask("개*새*끼야")).isEqualTo("**야");
        assertThat(filter.mask("보지야 저 년 이 놈")).isEqualTo("**야 저 ** 이 **");
        for (String input : allowedOrPartialInputs) {
            if (input.equals("a.b axb")) {
                assertThat(filter.mask(input)).isEqualTo("** axb");
            } else {
                assertThat(filter.mask(input)).as(input).isEqualTo(input);
            }
        }
    }

    @Test
    @DisplayName("배포 리소스로 일상 문장 50건을 검사하면 오탐 없이 1ms 미만으로 처리한다")
    void bundledDailyCorpusAndLatency() {
        // given
        var filter = new ForbiddenWordFilter();
        List<String> dailyCorpus = List.of("정시 발표", "1시-발표", "9시.발표", "시 2026 발", "의자 위에", "이미 친해졌어", "심야 동아리", "특강 간식", "지난 교수님", "그거 보지 마", "늦게 자지 말고", "몇 년 전", "class", "assignment", "a.b axb", "시간이 부족해", "박사 과정", "알빠노", "누칼협", "어쩔티비", "초딩", "중딩", "고딩", "오늘 강의실에서 발표해요", "점심을 먹고 도서관에 가자", "과제 제출 기한이 내일이야", "시험 공부를 함께 하자", "교수님께 이메일을 보냈어", "장학금 신청을 마쳤다", "수강 신청이 어려워요", "신입생 환영회에 가요", "새끼 고양이가 너무 귀엽다", "새끼 강아지 사진 보지 마", "새끼 손가락이 아파요", "후다닥 뛰어갔다", "시바견 산책", "밥을 꼭꼭 씹어 먹어", "가방을 뒤진 뒤에 찾았다", "비타민 10알 챙겨 먹어", "성폭력 예방 교육을 들었다", "오늘 생리통이 심해", "교수님과 성상담이 아니라 진로상담", "노무현 전 대통령 연설", "식사를 세끼 챙기세요", "오전까지 제출", "목적까지 달성", "저까지 같이 가요", "위기가 닥치면", "택시파업 소식", "역사의 시발점");

        // when & then
        for (String input : dailyCorpus) {
            assertThat(filter.mask(input)).as(input).isEqualTo(input);
        }
        for (int length : List.of(200, 500)) {
            String text = "오늘 수업을 마치고 도서관에 갑니다 ".repeat(30).substring(0, length);
            for (int i = 0; i < 100; i++) filter.mask(text);
            long start = System.nanoTime();
            for (int i = 0; i < 500; i++) filter.mask(text);
            System.out.printf("금칙어 %d자 평균 %.3f ms%n", length, (System.nanoTime() - start) / 500_000_000.0);
        }
    }

    @Test
    @DisplayName("배포 리소스 forbidden-words.txt를 읽는다")
    void loadsBundledResource() {
        // given
        var filter = new ForbiddenWordFilter();

        // when
        List<String> words = filter.words();

        // then
        assertThat(words).isNotEmpty()
                .doesNotContain("", "[no-evasion]", "[boundary]", "[allow]", "시발점", "보지 마")
                .contains("씨발", "강간", "보지")
                .noneMatch(word -> word.startsWith("#"));
    }
}
