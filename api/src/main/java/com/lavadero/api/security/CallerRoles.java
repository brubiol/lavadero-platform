package com.lavadero.api.security;

import java.time.LocalDate;
import java.time.ZoneId;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

public final class CallerRoles {
    public static final ZoneId BUSINESS_ZONE = ZoneId.of("America/Monterrey");

    private CallerRoles() {
    }

    // Only a caller known to sit below GERENTE counts; with auth disabled there is no role to check.
    public static boolean isBelowGerente() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null) {
            return false;
        }
        var roles = auth.getAuthorities().stream().map(GrantedAuthority::getAuthority).toList();
        return roles.contains("ROLE_OPERADOR") && !roles.contains("ROLE_GERENTE");
    }

    public static LocalDate businessToday() {
        return LocalDate.now(BUSINESS_ZONE);
    }
}
