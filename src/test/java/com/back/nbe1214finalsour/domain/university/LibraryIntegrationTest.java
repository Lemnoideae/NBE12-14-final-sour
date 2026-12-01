package com.back.nbe1214finalsour.domain.university;

import com.back.nbe1214finalsour.IntegrationTest;
import com.back.nbe1214finalsour.domain.university.entity.Library;
import com.back.nbe1214finalsour.domain.university.entity.University;
import com.back.nbe1214finalsour.domain.university.repository.LibraryRepository;
import com.back.nbe1214finalsour.domain.university.repository.UniversityRepository;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@IntegrationTest
@Transactional
class LibraryIntegrationTest {

    @Autowired
    private UniversityRepository universityRepository;
    @Autowired
    private LibraryRepository libraryRepository;
    @Autowired
    private EntityManager entityManager;
    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    @DisplayName("한 학교에 여러 도서관을 저장하고 학교별로 조회한다")
    void savesMultipleLibrariesForUniversity() {
        University university = universityRepository.saveAndFlush(new University("도서관검증대학교"));
        University other = universityRepository.saveAndFlush(new University("다른도서관검증대학교"));
        Library first = libraryRepository.saveAndFlush(new Library(university, "첫 번째 도서관",
                new BigDecimal("37.100000"), new BigDecimal("127.100000")));
        libraryRepository.saveAndFlush(new Library(university, "두 번째 도서관",
                new BigDecimal("36.100000"), new BigDecimal("127.200000")));
        libraryRepository.saveAndFlush(new Library(other, "다른 학교 도서관",
                new BigDecimal("35.100000"), new BigDecimal("128.100000")));
        assertThat(first.getCreatedAt()).isNotNull();
        assertThat(first.getUpdatedAt()).isEqualTo(first.getCreatedAt());
        entityManager.clear();

        assertThat(libraryRepository.findByUniversity_IdOrderByIdAsc(university.getId()))
                .extracting(Library::getName)
                .containsExactly("첫 번째 도서관", "두 번째 도서관");
    }

    @Test
    @DisplayName("좌표가 없는 학교는 빈 목록을 반환한다")
    void returnsEmptyList() {
        University university = universityRepository.saveAndFlush(new University("도서관없는검증대학교"));
        assertThat(libraryRepository.findByUniversity_IdOrderByIdAsc(university.getId())).isEmpty();
    }

    @Test
    @DisplayName("기존 도서관 좌표가 새 테이블로 누락 없이 이전된다")
    void migratesExistingCoordinates() {
        Long legacyColumns = jdbcTemplate.queryForObject("""
                SELECT count(*) FROM information_schema.columns
                WHERE table_schema = current_schema() AND table_name = 'university'
                  AND column_name IN ('library_lat', 'library_lng')
                """, Long.class);
        assertThat(legacyColumns).isZero();

        Long migratedSchools = jdbcTemplate.queryForObject("""
                SELECT count(DISTINCT university_id) FROM library
                WHERE name = '기존 등록 도서관'
                """, Long.class);
        assertThat(migratedSchools).isEqualTo(76L);
        Long yonseiId = universityRepository.findByName("연세대학교").orElseThrow().getId();
        assertThat(libraryRepository.findByUniversity_IdOrderByIdAsc(yonseiId))
                .anySatisfy(library -> {
                    assertThat(library.getLatitude()).isEqualByComparingTo("37.563764");
                    assertThat(library.getLongitude()).isEqualByComparingTo("126.937012");
                });
    }

    @Test
    @DisplayName("범위를 벗어난 좌표는 도서관으로 생성할 수 없다")
    void rejectsInvalidCoordinates() {
        University university = new University("검증대학교");
        assertThatThrownBy(() -> new Library(university, "도서관", BigDecimal.valueOf(91), BigDecimal.ZERO))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new Library(university, "도서관", BigDecimal.ZERO, BigDecimal.valueOf(181)))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
