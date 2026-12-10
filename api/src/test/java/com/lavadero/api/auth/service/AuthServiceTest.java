package com.lavadero.api.auth.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.lavadero.api.auth.domain.AppUser;
import com.lavadero.api.auth.domain.AuthRole;
import com.lavadero.api.auth.domain.RefreshToken;
import com.lavadero.api.auth.repository.AppUserRepository;
import com.lavadero.api.auth.repository.RefreshTokenRepository;
import com.lavadero.api.auth.web.AuthDtos.AuthResponse;
import com.lavadero.api.security.JwtService;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HexFormat;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {
    private static final long REFRESH_DAYS = 14;

    @Mock AppUserRepository users;
    @Mock RefreshTokenRepository refreshTokens;
    @Mock PasswordEncoder passwordEncoder;
    @Mock JwtService jwt;

    AuthService auth;
    AppUser owner;

    @BeforeEach
    void setUp() {
        // Built by hand: @InjectMocks cannot supply the primitive refresh-token-days argument.
        auth = new AuthService(users, refreshTokens, passwordEncoder, jwt, REFRESH_DAYS);
        owner = new AppUser("dueno", "bcrypt-hash", "Dueno Lavadero", AuthRole.DUENO);
    }

    @Test
    void should_issue_access_and_refresh_tokens_when_credentials_are_valid() {
        when(users.findByUsernameIgnoreCase("dueno")).thenReturn(Optional.of(owner));
        when(passwordEncoder.matches("secret", "bcrypt-hash")).thenReturn(true);
        when(jwt.createAccessToken(owner)).thenReturn("access.jwt");
        when(jwt.accessTokenSeconds()).thenReturn(900L);

        AuthResponse response = auth.login("dueno", "secret");

        assertThat(response.accessToken()).isEqualTo("access.jwt");
        assertThat(response.refreshToken()).isNotBlank();
        assertThat(response.expiresInSeconds()).isEqualTo(900L);
        assertThat(response.user().role()).isEqualTo(AuthRole.DUENO);

        ArgumentCaptor<RefreshToken> saved = ArgumentCaptor.forClass(RefreshToken.class);
        verify(refreshTokens).save(saved.capture());
        assertThat(saved.getValue().getUser()).isSameAs(owner);
        assertThat(saved.getValue().getRevokedAt()).isNull();
        assertThat(saved.getValue().getExpiresAt())
                .isCloseTo(Instant.now().plus(REFRESH_DAYS, ChronoUnit.DAYS), within(1, ChronoUnit.MINUTES));
    }

    @Test
    void should_reject_login_and_issue_nothing_when_password_is_wrong() {
        when(users.findByUsernameIgnoreCase("dueno")).thenReturn(Optional.of(owner));
        when(passwordEncoder.matches("wrong", "bcrypt-hash")).thenReturn(false);

        assertThatThrownBy(() -> auth.login("dueno", "wrong"))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessage("Invalid username or password");

        verify(refreshTokens, never()).save(any());
        verifyNoInteractions(jwt);
    }

    @Test
    void should_give_same_error_as_wrong_password_when_user_does_not_exist() {
        when(users.findByUsernameIgnoreCase("nadie")).thenReturn(Optional.empty());

        // Same message for unknown user and bad password, so login cannot be used to discover usernames.
        assertThatThrownBy(() -> auth.login("nadie", "secret"))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessage("Invalid username or password");

        verifyNoInteractions(passwordEncoder, jwt, refreshTokens);
    }

    @Test
    void should_reject_deactivated_user_without_checking_password() {
        AppUser deactivated = mock(AppUser.class);
        when(deactivated.isActive()).thenReturn(false);
        when(users.findByUsernameIgnoreCase("exempleado")).thenReturn(Optional.of(deactivated));

        assertThatThrownBy(() -> auth.login("exempleado", "secret"))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessage("Invalid username or password");

        verify(passwordEncoder, never()).matches(anyString(), anyString());
        verifyNoInteractions(jwt, refreshTokens);
    }

    @Test
    void should_revoke_old_refresh_token_and_issue_new_one_when_refreshing() {
        RefreshToken current = new RefreshToken(owner, sha256("old-raw-token"), Instant.now().plus(1, ChronoUnit.DAYS));
        // Lookup is by SHA-256 hash: the raw refresh token is never stored.
        when(refreshTokens.findByTokenHash(sha256("old-raw-token"))).thenReturn(Optional.of(current));
        when(jwt.createAccessToken(owner)).thenReturn("new.access.jwt");

        AuthResponse response = auth.refresh("old-raw-token");

        assertThat(current.getRevokedAt()).isNotNull();
        assertThat(response.accessToken()).isEqualTo("new.access.jwt");
        assertThat(response.refreshToken()).isNotEqualTo("old-raw-token");
        verify(refreshTokens).save(any(RefreshToken.class));
    }

    @Test
    void should_reject_reused_refresh_token_when_it_was_already_revoked() {
        RefreshToken stolen = new RefreshToken(owner, sha256("used-token"), Instant.now().plus(1, ChronoUnit.DAYS));
        stolen.revoke();
        when(refreshTokens.findByTokenHash(sha256("used-token"))).thenReturn(Optional.of(stolen));

        assertThatThrownBy(() -> auth.refresh("used-token"))
                .isInstanceOf(BadCredentialsException.class)
                .hasMessage("Invalid refresh token");

        verify(refreshTokens, never()).save(any());
        verifyNoInteractions(jwt);
    }

    @Test
    void should_reject_refresh_token_when_it_is_expired() {
        RefreshToken expired = new RefreshToken(owner, sha256("old-token"), Instant.now().minus(1, ChronoUnit.MINUTES));
        when(refreshTokens.findByTokenHash(sha256("old-token"))).thenReturn(Optional.of(expired));

        assertThatThrownBy(() -> auth.refresh("old-token")).isInstanceOf(BadCredentialsException.class);

        verifyNoInteractions(jwt);
    }

    @Test
    void should_revoke_refresh_token_when_logging_out() {
        RefreshToken current = new RefreshToken(owner, sha256("raw-token"), Instant.now().plus(1, ChronoUnit.DAYS));
        when(refreshTokens.findByTokenHash(sha256("raw-token"))).thenReturn(Optional.of(current));

        auth.logout("raw-token");

        assertThat(current.getRevokedAt()).isNotNull();
    }

    private static String sha256(String value) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception ex) {
            throw new IllegalStateException(ex);
        }
    }
}
