package com.back.nbe1214finalsour.domain.campus.controller;

import com.back.nbe1214finalsour.domain.campus.controller.docs.CampusSnapshotApiDocs;
import com.back.nbe1214finalsour.domain.campus.dto.CampusSnapshotResponse;
import com.back.nbe1214finalsour.domain.campus.service.CampusSnapshotService;
import com.back.nbe1214finalsour.global.response.ApiResponse;
import com.back.nbe1214finalsour.global.security.AuthUser;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/campus")
@RequiredArgsConstructor
public class CampusSnapshotController implements CampusSnapshotApiDocs {
    private final CampusSnapshotService service;

    @Override
    @GetMapping("/me")
    public ApiResponse<CampusSnapshotResponse> getSnapshot(
            @AuthenticationPrincipal AuthUser user, @RequestParam(required = false) String include) {
        return ApiResponse.ok(service.getSnapshot(user, include));
    }
}
