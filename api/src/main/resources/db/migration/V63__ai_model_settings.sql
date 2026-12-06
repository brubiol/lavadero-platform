-- Owner-chosen default AI provider + model. One row per tenant; when absent the
-- API falls back to the env-configured provider (LAVADERO_AI_PROVIDER / _MODEL).
-- API keys never live here: they stay in the instance .env.
CREATE TABLE ai_model_settings (
  id          BIGSERIAL PRIMARY KEY,
  tenant_id   BIGINT       NOT NULL DEFAULT 1,
  provider    VARCHAR(30)  NOT NULL,
  model       VARCHAR(80)  NOT NULL,
  updated_by  VARCHAR(80),
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT uq_ai_model_settings_tenant UNIQUE (tenant_id)
);
