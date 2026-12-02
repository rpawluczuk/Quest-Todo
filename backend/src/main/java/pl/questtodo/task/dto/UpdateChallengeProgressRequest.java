package pl.questtodo.task.dto;

import java.math.BigDecimal;
import jakarta.validation.constraints.*;

/** Absolute total: retries never add the same progress twice. */
public record UpdateChallengeProgressRequest(
        @NotNull @DecimalMin("0") @Digits(integer = 9, fraction = 3) BigDecimal progress) {}
