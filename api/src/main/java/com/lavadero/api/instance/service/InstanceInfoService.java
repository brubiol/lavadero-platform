package com.lavadero.api.instance.service;

import com.lavadero.api.auth.domain.AuthRole;
import com.lavadero.api.instance.web.InstanceInfoDtos.DemoAccount;
import com.lavadero.api.instance.web.InstanceInfoDtos.InstanceInfoResponse;
import java.util.List;
import org.springframework.stereotype.Service;

@Service
public class InstanceInfoService {

    // The demo reset script creates exactly these users; keep the two in sync.
    static final List<DemoAccount> DEMO_USERS = List.of(
            new DemoAccount(AuthRole.DUENO, "demo-dueno", null),
            new DemoAccount(AuthRole.GERENTE, "demo-gerente", null),
            new DemoAccount(AuthRole.OPERADOR, "demo-operador", null));

    private final DemoProperties demo;

    public InstanceInfoService(DemoProperties demo) {
        this.demo = demo;
    }

    public InstanceInfoResponse instanceInfo() {
        if (!demo.isEnabled()) {
            return new InstanceInfoResponse(false, List.of());
        }
        String password = demo.getPassword();
        if (password == null || password.isBlank()) {
            return new InstanceInfoResponse(true, List.of());
        }
        List<DemoAccount> accounts = DEMO_USERS.stream()
                .map(user -> new DemoAccount(user.role(), user.username(), password))
                .toList();
        return new InstanceInfoResponse(true, accounts);
    }
}
