package com.lavadero.api.security;

import com.lavadero.api.auth.repository.AppUserRepository;
import java.util.Collection;
import java.util.List;
import javax.crypto.SecretKey;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.actuate.autoconfigure.security.servlet.EndpointRequest;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.convert.converter.Converter;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.access.hierarchicalroles.RoleHierarchy;
import org.springframework.security.access.hierarchicalroles.RoleHierarchyImpl;
import com.nimbusds.jose.jwk.source.ImmutableSecret;

@Configuration
public class SecurityConfig {
    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    @ConditionalOnProperty(name = "lavadero.auth.enabled", havingValue = "true", matchIfMissing = true)
    SecurityFilterChain securityFilterChain(HttpSecurity http, AppUserRepository users)
            throws Exception {
        return http
                .csrf(csrf -> csrf.disable())
                .cors(Customizer.withDefaults())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(EndpointRequest.toAnyEndpoint()).permitAll()
                        .requestMatchers("/api/v1/auth/**", "/api/v1/health", "/api/v1/public/**", "/swagger-ui/**", "/v3/api-docs/**").permitAll()
                        .requestMatchers("/api/v1/admin/**").hasRole("DUENO")
                        .requestMatchers("/api/v1/ai/**").hasRole("DUENO")
                        .requestMatchers("/api/v1/audit-events/**", "/api/v1/corrections/**", "/api/v1/oversight/**").hasRole("DUENO")
                        // Day-level summary is visible to the cashier; month/historical to managers.
                        // These must precede the broad reports rule below (first match wins).
                        .requestMatchers(HttpMethod.GET, "/api/v1/reports/daily-summary").hasRole("OPERADOR")
                        .requestMatchers(HttpMethod.GET, "/api/v1/reports/historical").hasRole("GERENTE")
                        .requestMatchers(HttpMethod.GET, "/api/v1/reports/**").hasRole("DUENO")
                        .requestMatchers("/api/v1/payroll/**").hasRole("PAYROLL_ACCESS")
                        .requestMatchers("/api/v1/products/**", "/api/v1/inventory/**").hasRole("GERENTE")
                        .requestMatchers(HttpMethod.POST, "/api/v1/withdrawals/**", "/api/v1/employee-advances/**").hasRole("GERENTE")
                        .requestMatchers(HttpMethod.POST, "/api/v1/cash-counts/**").hasRole("OPERADOR")
                        .requestMatchers(HttpMethod.POST, "/api/v1/shifts/*/close").hasRole("GERENTE")
                        .requestMatchers("/api/v1/shifts/*/close-summary").hasRole("OPERADOR")
                        .requestMatchers(HttpMethod.PATCH, "/api/v1/tickets/**").hasRole("GERENTE")
                        .requestMatchers(HttpMethod.POST, "/api/v1/tickets/*/void").hasRole("GERENTE")
                        .requestMatchers(HttpMethod.POST, "/api/v1/tickets").hasRole("OPERADOR")
                        .requestMatchers(HttpMethod.GET, "/api/v1/tickets/**").hasRole("OPERADOR")
                        .requestMatchers(HttpMethod.POST, "/api/v1/tickets/*/attach-customer").hasRole("OPERADOR")
                        .requestMatchers(HttpMethod.POST, "/api/v1/customers").hasRole("GERENTE")
                        .requestMatchers(HttpMethod.PATCH, "/api/v1/customers/**").hasRole("GERENTE")
                        .requestMatchers(HttpMethod.DELETE, "/api/v1/customers/**").hasRole("GERENTE")
                        .requestMatchers(HttpMethod.GET, "/api/v1/customers/**").hasRole("OPERADOR")
                        .requestMatchers("/api/v1/attendance/**").hasRole("OPERADOR")
                        // The cashier needs the catalog and washer list to ring up tickets and take
                        // attendance; EmployeeController strips pay and HR fields below GERENTE.
                        .requestMatchers(HttpMethod.GET, "/api/v1/employees/**", "/api/v1/service-types/**",
                                "/api/v1/vehicle-sizes/**", "/api/v1/service-prices/**",
                                "/api/v1/discounts/**").hasRole("OPERADOR")
                        .requestMatchers("/api/v1/employees/**", "/api/v1/service-types/**",
                                "/api/v1/vehicle-sizes/**", "/api/v1/service-prices/**",
                                "/api/v1/discounts/**").hasRole("GERENTE")
                        .requestMatchers("/api/v1/prepaid-packages/**").hasRole("OPERADOR")
                        .requestMatchers("/api/v1/business-days/**", "/api/v1/shifts/**",
                                "/api/v1/expenses/**").hasRole("OPERADOR")
                        .anyRequest().authenticated())
                .oauth2ResourceServer(oauth -> oauth.jwt(jwt -> jwt.jwtAuthenticationConverter(jwtAuthenticationConverter(users))))
                .build();
    }

    @Bean
    @ConditionalOnProperty(name = "lavadero.auth.enabled", havingValue = "false")
    SecurityFilterChain disabledSecurityFilterChain(HttpSecurity http) throws Exception {
        return http
                .csrf(csrf -> csrf.disable())
                .authorizeHttpRequests(auth -> auth.anyRequest().permitAll())
                .build();
    }

    @Bean
    JwtEncoder jwtEncoder(@Value("${lavadero.auth.jwt-secret}") String secret) {
        SecretKey key = JwtService.hmacKey(secret);
        return new NimbusJwtEncoder(new ImmutableSecret<>(key));
    }

    @Bean
    JwtDecoder jwtDecoder(@Value("${lavadero.auth.jwt-secret}") String secret) {
        return NimbusJwtDecoder.withSecretKey(JwtService.hmacKey(secret)).build();
    }

    private Converter<Jwt, AbstractAuthenticationToken> jwtAuthenticationConverter(AppUserRepository users) {
        return jwt -> {
            String username = jwt.getSubject();
            String role = jwt.getClaimAsString("role");
            return users.findByUsernameIgnoreCase(username)
                    .filter(user -> user.isActive() && user.getRole().name().equals(role))
                    .map(user -> new UsernamePasswordAuthenticationToken(username, jwt, authoritiesFor(user)))
                    .orElseGet(() -> new UsernamePasswordAuthenticationToken(username, jwt, List.of()));
        };
    }

    private Collection<GrantedAuthority> authoritiesFor(com.lavadero.api.auth.domain.AppUser user) {
        String role = user.getRole().name();
        java.util.List<GrantedAuthority> authorities = new java.util.ArrayList<>();
        if ("ADMIN".equals(role)) {
            authorities.add(new SimpleGrantedAuthority("ROLE_ADMIN"));
            authorities.add(new SimpleGrantedAuthority("ROLE_DUENO"));
            authorities.add(new SimpleGrantedAuthority("ROLE_GERENTE"));
            authorities.add(new SimpleGrantedAuthority("ROLE_OPERADOR"));
            authorities.add(new SimpleGrantedAuthority("ROLE_PAYROLL_ACCESS"));
        } else if ("DUENO".equals(role)) {
            authorities.add(new SimpleGrantedAuthority("ROLE_DUENO"));
            authorities.add(new SimpleGrantedAuthority("ROLE_GERENTE"));
            authorities.add(new SimpleGrantedAuthority("ROLE_OPERADOR"));
            authorities.add(new SimpleGrantedAuthority("ROLE_PAYROLL_ACCESS"));
        } else if ("GERENTE".equals(role)) {
            authorities.add(new SimpleGrantedAuthority("ROLE_GERENTE"));
            authorities.add(new SimpleGrantedAuthority("ROLE_OPERADOR"));
            if (user.isPayrollAccess()) {
                authorities.add(new SimpleGrantedAuthority("ROLE_PAYROLL_ACCESS"));
            }
        } else {
            authorities.add(new SimpleGrantedAuthority("ROLE_OPERADOR"));
        }
        return authorities;
    }

    @Bean
    RoleHierarchy roleHierarchy() {
        return RoleHierarchyImpl.fromHierarchy("""
                ROLE_ADMIN > ROLE_DUENO
                ROLE_DUENO > ROLE_GERENTE
                ROLE_GERENTE > ROLE_OPERADOR
                """);
    }
}
