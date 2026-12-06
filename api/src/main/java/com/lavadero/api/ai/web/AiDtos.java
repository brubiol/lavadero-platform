package com.lavadero.api.ai.web;

import com.fasterxml.jackson.databind.JsonNode;
import com.lavadero.api.ai.domain.AiFeatureType;
import com.lavadero.api.ai.domain.AiInsight;
import com.lavadero.api.ai.domain.AiInsightSeverity;
import com.lavadero.api.ai.domain.AiInsightStatus;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public final class AiDtos {
    private AiDtos() {
    }

    /**
     * Health snapshot of the AI provider. Exposed via GET /api/v1/ai/status so
     * the UI can surface a degraded banner instead of silently serving template
     * responses when the upstream LLM is failing.
     */
    public record AiStatusResponse(
            boolean degraded,
            String providerLabel,
            Instant lastCheckAt,
            Instant lastHealthyAt,
            String reasonCode,
            String detail) {
    }

    public record AiInsightResponse(Long id, AiFeatureType featureType, AiInsightSeverity severity,
            String title, String summary, JsonNode details, LocalDate sourceFrom, LocalDate sourceTo,
            AiInsightStatus status, String generatedBy, Instant generatedAt, Instant createdAt, Instant updatedAt) {
        public static AiInsightResponse from(AiInsight insight, JsonNode details) {
            return new AiInsightResponse(insight.getId(), insight.getFeatureType(), insight.getSeverity(),
                    insight.getTitle(), insight.getSummary(), details, insight.getSourceFrom(), insight.getSourceTo(),
                    insight.getStatus(), insight.getGeneratedBy(), insight.getGeneratedAt(), insight.getCreatedAt(),
                    insight.getUpdatedAt());
        }
    }

    /** {@code provider}/{@code model} optionally override the owner's default for this one question. */
    public record AnalystChatRequest(
            @NotBlank @Size(max = 500) String message,
            @NotNull LocalDate from,
            @NotNull LocalDate to,
            @Size(max = 30) String provider,
            @Size(max = 80) String model) {
    }

    public record AnalystChatResponse(String answer, List<String> supportingNumbers,
            LocalDate sourceFrom, LocalDate sourceTo, List<String> suggestedFollowUps,
            List<ToolCallSummary> toolCalls, AiInsightResponse insight) {
    }

    /**
     * Surface what the AI did to answer: which domain tools it called and a
     * short hint of what each returned. Renders in the chat as "Llamé a X, Y"
     * so the operator can see the reasoning trail without reading raw JSON.
     */
    public record ToolCallSummary(String name, JsonNode arguments, String resultPreview) {
    }

    public record InvestigationRequest(
            @NotBlank @Size(max = 500) String question,
            @NotNull LocalDate from,
            @NotNull LocalDate to,
            @Size(max = 30) String provider,
            @Size(max = 80) String model) {
    }

    public record InvestigationResponse(String conclusion, List<String> evidence, List<String> steps,
            String confidence, LocalDate sourceFrom, LocalDate sourceTo,
            List<ToolCallSummary> toolCalls, AiInsightResponse insight) {
    }

    public record QuickPromptsResponse(List<PromptCategory> categories) {
    }

    public record PromptCategory(String key, String name, String icon, List<String> prompts) {
    }

    public record TodayResponse(
            LocalDate date,
            AiInsightResponse brief,
            List<AiInsightResponse> alerts,
            int criticalCount,
            int warningCount,
            TodaySummary summary,
            TodaySummary previousDay) {
    }

    public record TodaySummary(long carsWashed, java.math.BigDecimal ticketRevenue,
            java.math.BigDecimal expensesTotal, java.math.BigDecimal result,
            java.math.BigDecimal cashVariance) {
    }
}
