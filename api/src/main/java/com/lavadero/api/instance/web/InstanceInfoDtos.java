package com.lavadero.api.instance.web;

import com.lavadero.api.auth.domain.AuthRole;
import java.util.List;

public final class InstanceInfoDtos {

    private InstanceInfoDtos() {
    }

    public record InstanceInfoResponse(boolean demo, List<DemoAccount> demoAccounts) {
    }

    public record DemoAccount(AuthRole role, String username, String password) {
    }
}
