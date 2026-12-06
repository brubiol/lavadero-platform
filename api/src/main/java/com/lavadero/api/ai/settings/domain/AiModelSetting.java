package com.lavadero.api.ai.settings.domain;

import com.lavadero.api.common.domain.AuditedEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "ai_model_settings")
public class AiModelSetting extends AuditedEntity {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 30)
    private String provider;

    @Column(nullable = false, length = 80)
    private String model;

    @Column(name = "updated_by", length = 80)
    private String updatedBy;

    protected AiModelSetting() {
    }

    public AiModelSetting(String provider, String model, String updatedBy) {
        this.provider = provider;
        this.model = model;
        this.updatedBy = updatedBy;
    }

    public void change(String provider, String model, String updatedBy) {
        this.provider = provider;
        this.model = model;
        this.updatedBy = updatedBy;
    }

    public Long getId() {
        return id;
    }

    public String getProvider() {
        return provider;
    }

    public String getModel() {
        return model;
    }

    public String getUpdatedBy() {
        return updatedBy;
    }
}
