package com.lavadero.api.ai.provider;

/** Upstream AI failure with a short reason code for the /status degraded banner. */
public class AiProviderException extends RuntimeException {
    private final String reasonCode;

    public AiProviderException(String reasonCode, String message) {
        super(message);
        this.reasonCode = reasonCode;
    }

    public AiProviderException(String reasonCode, String message, Throwable cause) {
        super(message, cause);
        this.reasonCode = reasonCode;
    }

    public String reasonCode() {
        return reasonCode;
    }
}
