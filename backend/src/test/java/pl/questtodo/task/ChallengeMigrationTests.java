package pl.questtodo.task;

import java.sql.DriverManager;
import java.sql.SQLException;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class ChallengeMigrationTests {
    @Test
    void preservesExistingTasksAndRejectsIncompleteOrInconsistentChallengeData() throws Exception {
        String url = "jdbc:h2:mem:challenge_migration;MODE=PostgreSQL;DB_CLOSE_DELAY=-1";
        Flyway.configure().dataSource(url, "sa", "").target("49").load().migrate();
        try (var connection = DriverManager.getConnection(url, "sa", ""); var sql = connection.createStatement()) {
            sql.executeUpdate("UPDATE tasks SET completed = true WHERE id = 1");
            Flyway.configure().dataSource(url, "sa", "").target("50").load().migrate();
            try (var rows = sql.executeQuery("SELECT completed, challenge_target FROM tasks WHERE id = 1")) {
                assertTrue(rows.next());
                assertTrue(rows.getBoolean("completed"));
                assertNull(rows.getObject("challenge_target"));
            }
            assertThrows(SQLException.class, () -> sql.executeUpdate("UPDATE tasks SET challenge_target = 3 WHERE id = 2"));
            String challenge = "UPDATE tasks SET challenge_start_date = DATE '2026-12-01', "
                    + "challenge_end_date = DATE '2026-12-07', challenge_target = 3, challenge_progress = 2, "
                    + "challenge_unit = 'lessons' WHERE id = 2";
            assertEquals(1, sql.executeUpdate(challenge));
            assertThrows(SQLException.class, () -> sql.executeUpdate("UPDATE tasks SET completed = true WHERE id = 2"));
            assertThrows(SQLException.class, () -> sql.executeUpdate("UPDATE tasks SET challenge_progress = 4 WHERE id = 2"));
            assertThrows(SQLException.class, () -> sql.executeUpdate("UPDATE tasks SET due_date = DATE '2026-12-08' WHERE id = 2"));
        }
    }
}
