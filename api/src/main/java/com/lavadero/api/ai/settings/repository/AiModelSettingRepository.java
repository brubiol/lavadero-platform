package com.lavadero.api.ai.settings.repository;

import com.lavadero.api.ai.settings.domain.AiModelSetting;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AiModelSettingRepository extends JpaRepository<AiModelSetting, Long> {
    Optional<AiModelSetting> findByTenantId(Long tenantId);
}
