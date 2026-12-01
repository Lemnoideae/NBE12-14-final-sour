package com.back.nbe1214finalsour.domain.university.repository;

import com.back.nbe1214finalsour.domain.university.entity.Library;
import com.back.nbe1214finalsour.domain.university.repository.projections.LibraryCacheRow;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;

public interface LibraryRepository extends JpaRepository<Library, Long> {

    List<Library> findByUniversity_IdOrderByIdAsc(Long universityId);

    @Query("select new com.back.nbe1214finalsour.domain.university.repository.projections.LibraryCacheRow(l.university.id, l.latitude, l.longitude) from Library l order by l.id")
    List<LibraryCacheRow> findAllForCache();
}
