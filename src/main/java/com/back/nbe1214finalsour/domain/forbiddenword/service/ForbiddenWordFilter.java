package com.back.nbe1214finalsour.domain.forbiddenword.service;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;

/** 채팅과 방명록이 함께 쓰는 금칙어 및 문맥·우회 필터. */
@Component
public class ForbiddenWordFilter {
    static final String RESOURCE = "forbidden-words.txt";
    static final String MASK = "**";
    private static final int MAX_EVASION_GAP = 3;
    private static final List<String> PARTICLES = List.of("으로", "이나", "에게", "에서", "가", "이", "은", "는", "을", "를", "에", "도", "야", "아", "만", "의", "로", "들", "랑", "과", "와");
    private static final Comparator<Match> LONGEST_FIRST = Comparator
            .comparingInt((Match match) -> match.end() - match.start()).reversed()
            .thenComparingInt(Match::start);

    private final List<String> words;
    private final Automaton original;
    private final Automaton allowed;
    private final Automaton evasion;

    public ForbiddenWordFilter() {
        this(new ClassPathResource(RESOURCE));
    }

    public ForbiddenWordFilter(Resource resource) {
        this(read(resource));
    }

    private ForbiddenWordFilter(List<String> lines) {
        List<String> result = new ArrayList<>();
        List<Rule> originals = new ArrayList<>();
        List<Rule> allowances = new ArrayList<>();
        List<Rule> evasions = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        Set<String> seenAllow = new HashSet<>();
        Section section = Section.DEFAULT;
        for (String raw : lines) {
            String line = raw.strip();
            if (line.isEmpty() || line.startsWith("#")) continue;
            String normalized = lower(line);
            switch (normalized) {
                case "[no-evasion]" -> { section = Section.NO_EVASION; continue; }
                case "[boundary]" -> { section = Section.BOUNDARY; continue; }
                case "[allow]" -> { section = Section.ALLOW; continue; }
                default -> { }
            }
            if (section == Section.ALLOW) {
                if (seenAllow.add(normalized)) allowances.add(new Rule(normalized, false));
                continue;
            }
            if (!seen.add(normalized)) continue;
            result.add(line);
            Rule rule = new Rule(normalized, section == Section.BOUNDARY);
            originals.add(rule);
            if (section == Section.DEFAULT && (isKoreanWord(normalized) || isEnglishWord(normalized))) {
                evasions.add(rule);
            }
        }
        this.words = List.copyOf(result);
        this.original = new Automaton(originals);
        this.allowed = new Automaton(allowances);
        this.evasion = new Automaton(evasions);
    }

    /** 리소스 대신 명시한 섹션별 행으로 독립적인 필터를 만든다. */
    public static ForbiddenWordFilter fromWords(List<String> lines) {
        return new ForbiddenWordFilter(lines);
    }

    /** 허용 문맥을 제외한 금칙어를 파일 순서로 반환한다. */
    public List<String> words() { return this.words; }

    public String mask(String text) { return mask(text, MASK); }

    /** 겹치는 금칙어는 긴 구간부터 선택하여 지정 문자열로 치환한다. */
    public String mask(String text, String replacement) {
        if (this.words.isEmpty() || text.isEmpty()) return text;
        String normalized = lower(text);
        boolean[] allow = new boolean[text.length()];
        this.allowed.scan(normalized, (start, end, rule) -> mark(allow, start, end));
        List<Match> candidates = new ArrayList<>();
        this.original.scan(normalized, (start, end, rule) -> {
            if (overlaps(allow, start, end)) return;
            if (rule.boundary() && !(leftKorean(text, start) && rightKorean(text, end))) return;
            if (rule.ascii() && !asciiBoundary(text, start, end)) return;
            candidates.add(new Match(start, end));
        });
        boolean[] occupied = new boolean[text.length()];
        List<Match> chosen = new ArrayList<>();
        choose(candidates, occupied, chosen);
        scanEvasion(text, normalized, allow, occupied, chosen);
        if (chosen.isEmpty()) return text;
        chosen.sort(Comparator.comparingInt(Match::start));
        StringBuilder output = new StringBuilder();
        int cursor = 0;
        for (Match match : chosen) {
            output.append(text, cursor, match.start()).append(replacement);
            cursor = match.end();
        }
        return output.append(text, cursor, text.length()).toString();
    }

    private void scanEvasion(String text, String normalized, boolean[] allow, boolean[] occupied, List<Match> chosen) {
        if (this.evasion.empty()) return;
        int[] indices = new int[text.length()];
        StringBuilder compact = new StringBuilder(text.length());
        boolean hasSeparator = false;
        for (int i = 0; i < text.length(); i++) {
            if (isSeparator(text.charAt(i))) { hasSeparator = true; continue; }
            indices[compact.length()] = i;
            compact.append(normalized.charAt(i));
        }
        if (!hasSeparator) return;
        List<Match> candidates = new ArrayList<>();
        this.evasion.scan(compact.toString(), (start, end, rule) -> {
            int a = indices[start];
            int b = indices[end - 1] + 1;
            if (b - a == end - start || overlaps(allow, a, b) || overlaps(occupied, a, b)) return;
            for (int i = start; i < end - 1; i++) {
                if (indices[i + 1] - indices[i] - 1 > MAX_EVASION_GAP) return;
            }
            if (rule.english() ? !asciiBoundary(text, a, b) : !(leftKorean(text, a) && rightKorean(text, b))) return;
            candidates.add(new Match(a, b));
        });
        choose(candidates, occupied, chosen);
    }

    private static void choose(List<Match> candidates, boolean[] occupied, List<Match> chosen) {
        candidates.sort(LONGEST_FIRST);
        for (Match match : candidates) {
            if (!overlaps(occupied, match.start(), match.end())) {
                mark(occupied, match.start(), match.end());
                chosen.add(match);
            }
        }
    }

    private static boolean overlaps(boolean[] positions, int start, int end) {
        for (int i = start; i < end; i++) if (positions[i]) return true;
        return false;
    }

    private static void mark(boolean[] positions, int start, int end) {
        for (int i = start; i < end; i++) positions[i] = true;
    }

    private static boolean asciiBoundary(String text, int start, int end) {
        return (start == 0 || !asciiAlnum(text.charAt(start - 1)))
                && (end == text.length() || !asciiAlnum(text.charAt(end)));
    }

    private static boolean asciiAlnum(char c) {
        return c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9';
    }

    private static boolean leftKorean(String text, int start) {
        return start == 0 || isKoreanBoundary(text.charAt(start - 1));
    }

    private static boolean rightKorean(String text, int end) {
        if (end == text.length() || isKoreanBoundary(text.charAt(end))) return true;
        for (String particle : PARTICLES) {
            int after = end + particle.length();
            if (text.startsWith(particle, end) && (after == text.length() || isKoreanBoundary(text.charAt(after)))) return true;
        }
        return false;
    }

    private static boolean isKoreanBoundary(char c) { return Character.isWhitespace(c) || isPunctuationOrSymbol(c); }
    private static boolean isSeparator(char c) { return c == ' ' || c == '\t' || c >= '0' && c <= '9' || isPunctuationOrSymbol(c); }

    private static boolean isPunctuationOrSymbol(char c) {
        return switch (Character.getType(c)) {
            case Character.CONNECTOR_PUNCTUATION, Character.DASH_PUNCTUATION, Character.START_PUNCTUATION,
                 Character.END_PUNCTUATION, Character.INITIAL_QUOTE_PUNCTUATION, Character.FINAL_QUOTE_PUNCTUATION,
                 Character.OTHER_PUNCTUATION, Character.MATH_SYMBOL, Character.CURRENCY_SYMBOL,
                 Character.MODIFIER_SYMBOL, Character.OTHER_SYMBOL -> true;
            default -> false;
        };
    }

    private static boolean isKoreanWord(String word) {
        if (word.length() < 2) return false;
        for (int i = 0; i < word.length(); i++) if (word.charAt(i) < '가' || word.charAt(i) > '힣') return false;
        return true;
    }

    private static boolean isEnglishWord(String word) {
        if (word.length() < 4) return false;
        for (int i = 0; i < word.length(); i++) if (word.charAt(i) < 'a' || word.charAt(i) > 'z') return false;
        return true;
    }

    private static String lower(String value) {
        char[] chars = value.toCharArray();
        for (int i = 0; i < chars.length; i++) chars[i] = Character.toLowerCase(chars[i]);
        return new String(chars);
    }

    private static List<String> read(Resource resource) {
        try (InputStream in = resource.getInputStream()) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8).lines().toList();
        } catch (IOException e) {
            throw new UncheckedIOException("금칙어 목록을 읽지 못함: " + resource, e);
        }
    }

    private enum Section { DEFAULT, NO_EVASION, BOUNDARY, ALLOW }
    private record Match(int start, int end) { }
    private record Rule(String word, boolean boundary) {
        boolean ascii() { return word.chars().allMatch(c -> c < 128); }
        boolean english() { return isEnglishWord(word); }
    }
    private interface MatchConsumer { void accept(int start, int end, Rule rule); }

    /** 컴파일한 Aho-Corasick 트라이는 요청마다 상태를 공유하지 않는다. */
    private static final class Automaton {
        private final Node root = new Node();
        private final boolean empty;

        Automaton(List<Rule> rules) {
            this.empty = rules.isEmpty();
            for (Rule rule : rules) {
                Node node = this.root;
                for (char c : rule.word().toCharArray()) node = node.next.computeIfAbsent(c, key -> new Node());
                node.output.add(rule);
            }
            this.root.failure = this.root;
            ArrayDeque<Node> queue = new ArrayDeque<>();
            for (Node child : this.root.next.values()) { child.failure = this.root; queue.add(child); }
            while (!queue.isEmpty()) {
                Node current = queue.remove();
                for (var entry : current.next.entrySet()) {
                    char c = entry.getKey();
                    Node child = entry.getValue();
                    Node fallback = current.failure;
                    while (fallback != this.root && !fallback.next.containsKey(c)) fallback = fallback.failure;
                    child.failure = fallback.next.getOrDefault(c, this.root);
                    child.output.addAll(child.failure.output);
                    queue.add(child);
                }
            }
        }

        boolean empty() { return this.empty; }

        void scan(String text, MatchConsumer consumer) {
            Node node = this.root;
            for (int i = 0; i < text.length(); i++) {
                char c = text.charAt(i);
                while (node != this.root && !node.next.containsKey(c)) node = node.failure;
                node = node.next.getOrDefault(c, this.root);
                for (Rule rule : node.output) consumer.accept(i + 1 - rule.word().length(), i + 1, rule);
            }
        }
    }

    private static final class Node {
        private final Map<Character, Node> next = new HashMap<>();
        private final List<Rule> output = new ArrayList<>();
        private Node failure;
    }
}
