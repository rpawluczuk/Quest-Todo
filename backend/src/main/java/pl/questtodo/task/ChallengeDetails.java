package pl.questtodo.task;

import java.math.BigDecimal;
import java.time.LocalDate;
import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** A finite, measurable commitment. The end date is inclusive in Europe/Warsaw. */
@Embeddable
public class ChallengeDetails {
    @Column(name = "challenge_start_date")
    private LocalDate startDate;
    @Column(name = "challenge_end_date")
    private LocalDate endDate;
    @Column(name = "challenge_target", precision = 12, scale = 3)
    private BigDecimal target;
    @Column(name = "challenge_progress", precision = 12, scale = 3)
    private BigDecimal progress;
    @Column(name = "challenge_unit", length = 80)
    private String unit;

    protected ChallengeDetails() {}

    public ChallengeDetails(LocalDate startDate, LocalDate endDate, BigDecimal target, String unit) {
        this.startDate = startDate;
        this.endDate = endDate;
        this.target = target;
        this.unit = unit;
        this.progress = BigDecimal.ZERO;
    }

    public boolean isActive(LocalDate today) {
        return !today.isBefore(startDate) && !today.isAfter(endDate);
    }

    public boolean isExpired(LocalDate today) { return today.isAfter(endDate); }

    public void requireActive(LocalDate today) {
        if (!isActive(today)) throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Postęp można zmieniać tylko w okresie wyzwania.");
    }

    public boolean hasProgress(BigDecimal value) { return progress.compareTo(value) == 0; }

    public boolean updateProgress(BigDecimal value) {
        if (value.signum() < 0 || value.compareTo(target) > 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Postęp musi mieścić się pomiędzy 0 a celem.");
        }
        progress = value;
        return progress.compareTo(target) == 0;
    }

    public void update(LocalDate startDate, LocalDate endDate, BigDecimal target, String unit, LocalDate today) {
        if (isExpired(today)) throw new ResponseStatusException(HttpStatus.CONFLICT, "Wyzwanie jest zamknięte.");
        if (!today.isBefore(this.startDate) && !startDate.equals(this.startDate)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Rozpoczęte wyzwanie zachowuje datę rozpoczęcia.");
        }
        if (target.compareTo(progress) <= 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Cel musi być większy od dotychczasowego postępu.");
        }
        this.startDate = startDate;
        this.endDate = endDate;
        this.target = target;
        this.unit = unit;
    }

    public Snapshot snapshot(LocalDate today, boolean completed) {
        String status = completed ? "SUCCEEDED" : isExpired(today) ? "FAILED"
                : today.isBefore(startDate) ? "PLANNED" : "ACTIVE";
        return new Snapshot(startDate, endDate, target, progress, unit, status);
    }

    public record Snapshot(LocalDate startDate, LocalDate endDate, BigDecimal target,
                           BigDecimal progress, String unit, String status) {}
}
