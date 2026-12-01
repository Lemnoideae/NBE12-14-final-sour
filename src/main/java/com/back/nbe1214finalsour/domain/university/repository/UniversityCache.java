package com.back.nbe1214finalsour.domain.university.repository;

import com.back.nbe1214finalsour.domain.university.dto.LibraryLocation;
import com.back.nbe1214finalsour.domain.university.repository.projections.LibraryCacheRow;
import com.back.nbe1214finalsour.domain.university.repository.projections.UnivCacheRow;
import com.back.nbe1214finalsour.global.exception.BusinessException;
import com.back.nbe1214finalsour.global.exception.ErrorCode;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Component
@RequiredArgsConstructor
public class UniversityCache {

    private final UniversityRepository universityRepository;
    private final LibraryRepository libraryRepository;
    private volatile Map<Long, Entry> universities = Map.of();

    @PostConstruct
    public void load() {
        Map<Long, List<LibraryLocation>> libraries = libraryRepository.findAllForCache().stream()
                .collect(Collectors.groupingBy(LibraryCacheRow::universityId,
                        Collectors.mapping(row -> new LibraryLocation(
                                row.latitude().doubleValue(), row.longitude().doubleValue()),
                                Collectors.toUnmodifiableList())));
        universities = universityRepository.findAllForCache().stream()
                .collect(Collectors.toUnmodifiableMap(UnivCacheRow::id,
                        row -> new Entry(row.name(), libraries.getOrDefault(row.id(), List.of()), row.hidden())));
    }

    public String getName(Long universityId) {
        return find(universityId).name();
    }

    public List<LibraryLocation> getLibraries(Long universityId) {
        return find(universityId).libraries();
    }

    /**
     * 운영용 숨김 학교인지 (SCRUM-236). 숨김 학교는 마이그레이션으로만 들어가 서버가 뜰 때 캐시에 있으므로,
     * 캐시에 없는 학교는 숨김이 아니다. 학교가 있는지 확인하려면 {@link #getName(Long)}을 쓴다.
     */
    public boolean isHidden(Long universityId) {
        Entry entry = universities.get(universityId);
        return entry != null && entry.hidden();
    }

    private Entry find(Long universityId) {
        Entry entry = universities.get(universityId);
        if (entry == null) throw new BusinessException(ErrorCode.UNIV_NOT_FOUND);
        return entry;
    }

    private record Entry(String name, List<LibraryLocation> libraries, boolean hidden) {
    }
}
