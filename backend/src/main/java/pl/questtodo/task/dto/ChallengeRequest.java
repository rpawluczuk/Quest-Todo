package pl.questtodo.task.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import jakarta.validation.constraints.*;

/** Full challenge form, shared by creation and replacement of editable details. */
public record ChallengeRequest(
        @NotBlank String title,
        @NotNull @Min(1) @Max(1000) @Digits(integer = 4, fraction = 0) BigDecimal points,
        String description,
        @Positive Long categoryId,
        @Positive Long goalId,
        @NotNull LocalDate startDate,
        @NotNull LocalDate endDate,
        @NotNull @DecimalMin("0.001") @Digits(integer = 9, fraction = 3) BigDecimal target,
        @NotBlank @Size(max = 80) String unit) {}
