package com.lavadero.api.instance.web;

import com.lavadero.api.instance.service.InstanceInfoService;
import com.lavadero.api.instance.web.InstanceInfoDtos.InstanceInfoResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/public")
public class InstanceInfoController {

    private final InstanceInfoService instanceInfo;

    public InstanceInfoController(InstanceInfoService instanceInfo) {
        this.instanceInfo = instanceInfo;
    }

    @GetMapping("/instance-info")
    public InstanceInfoResponse instanceInfo() {
        return instanceInfo.instanceInfo();
    }
}
