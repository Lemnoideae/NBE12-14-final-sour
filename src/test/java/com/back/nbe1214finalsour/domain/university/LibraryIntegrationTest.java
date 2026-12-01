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
    @DisplayName("신규 대학 도서관 좌표가 캠퍼스별로 등록되고 기존 좌표도 유지된다")
    void additionalLibraryCoordinates() {
        Long dankookId = universityRepository.findByName("단국대학교").orElseThrow().getId();
        assertThat(libraryRepository.findByUniversity_IdOrderByIdAsc(dankookId))
                .extracting(Library::getName)
                .containsExactlyInAnyOrder("죽전캠퍼스 도서관", "천안캠퍼스 도서관");
        Long hongikId = universityRepository.findByName("홍익대학교").orElseThrow().getId();
        assertThat(libraryRepository.findByUniversity_IdOrderByIdAsc(hongikId))
                .extracting(Library::getName)
                .containsExactlyInAnyOrder("서울캠퍼스 도서관", "세종캠퍼스 도서관", "대학로도서관");
        Long shinhanId = universityRepository.findByName("신한대학교").orElseThrow().getId();
        assertThat(libraryRepository.findByUniversity_IdOrderByIdAsc(shinhanId))
                .extracting(Library::getName)
                .containsExactlyInAnyOrder("의정부캠퍼스 중앙도서관(진리관)", "동두천캠퍼스 도서관");
        assertThat(libraryRepository.findByUniversity_IdOrderByIdAsc(shinhanId))
                .filteredOn(library -> library.getName().equals("의정부캠퍼스 중앙도서관(진리관)"))
                .singleElement().satisfies(library -> {
                    assertThat(library.getLatitude()).isEqualByComparingTo("37.710776");
                    assertThat(library.getLongitude()).isEqualByComparingTo("127.045143");
                });
        Long kopoId = universityRepository.findByName("한국폴리텍대학").orElseThrow().getId();
        assertThat(libraryRepository.findByUniversity_IdOrderByIdAsc(kopoId))
                .singleElement().satisfies(library -> {
                    assertThat(library.getName()).isEqualTo("원주캠퍼스 도서관");
                    assertThat(library.getLatitude()).isEqualByComparingTo("37.362671");
                    assertThat(library.getLongitude()).isEqualByComparingTo("127.934460");
                });
        Long additionalCount = jdbcTemplate.queryForObject("""
                SELECT count(*) FROM library l JOIN university u ON u.id = l.university_id
                WHERE NOT u.hidden AND l.name <> '기존 등록 도서관'
                  AND NOT EXISTS (SELECT 1 FROM library legacy WHERE legacy.university_id = u.id
                                  AND legacy.name = '기존 등록 도서관')
                """, Long.class);
        assertThat(additionalCount).isEqualTo(85L);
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
