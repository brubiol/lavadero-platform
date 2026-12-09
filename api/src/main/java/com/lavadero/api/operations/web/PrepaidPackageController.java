package com.lavadero.api.operations.web;

import com.lavadero.api.operations.service.PrepaidPackageService;
import com.lavadero.api.operations.web.PrepaidPackageDtos.CreateRequest;
import com.lavadero.api.operations.web.PrepaidPackageDtos.PackageResponse;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/prepaid-packages")
public class PrepaidPackageController {
    private final PrepaidPackageService packages;

    public PrepaidPackageController(PrepaidPackageService packages) {
        this.packages = packages;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public PackageResponse create(@Valid @RequestBody CreateRequest request) {
        return PackageResponse.from(packages.create(request));
    }

    @GetMapping
    public List<PackageResponse> list(@RequestParam("business_day_id") Long businessDayId) {
        return packages.list(businessDayId).stream().map(PackageResponse::from).toList();
    }
}
