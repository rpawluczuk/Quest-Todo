package pl.questtodo.task;

import java.time.LocalDate;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.MockMvc;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.doReturn;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:challenges;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
@AutoConfigureMockMvc
@org.springframework.context.annotation.Import(pl.questtodo.AuthenticatedApiTestConfiguration.class)
@Sql("/reset-tasks.sql")
class ChallengeControllerTests {
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @MockitoSpyBean TaskPriorityService priorities;
    private final LocalDate today = LocalDate.of(2026, 12, 2);

    @BeforeEach
    void clock() { doReturn(today).when(priorities).today(); }

    private String form(LocalDate start, LocalDate end) {
        return """
                {"title":"  Spring Security  ","points":50,"description":"  Study note  ",
                 "startDate":"%s","endDate":"%s","target":3,"unit":"  lessons  "}
                """.formatted(start, end);
    }

    private long create(LocalDate start, LocalDate end) throws Exception {
        String response = mvc.perform(post("/api/tasks/challenges").contentType(MediaType.APPLICATION_JSON)
                        .content(form(start, end)))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.type").value("CHALLENGE"))
                .andExpect(jsonPath("$.title").value("Spring Security"))
                .andExpect(jsonPath("$.description").value("Study note"))
                .andExpect(jsonPath("$.challenge.unit").value("lessons"))
                .andReturn().getResponse().getContentAsString();
        return ((Number) JsonPath.read(response, "$.id")).longValue();
    }

    @Test
    void awardsOnlyFullResultOnceAndClosesSuccessfulChallenge() throws Exception {
        long id = create(today, today.plusDays(2));
        progress(id, "1.5", 200);
        assertEquals(0L, balance());
        progress(id, "0.5", 200); // Correcting partial progress is allowed.
        progress(id, "3", 200);
        progress(id, "3.000", 200); // A retried absolute total is idempotent.
        assertEquals(50L, balance());
        mvc.perform(get("/api/tasks/{id}", id)).andExpect(jsonPath("$.completed").value(true))
                .andExpect(jsonPath("$.completedAt").isNotEmpty())
                .andExpect(jsonPath("$.inFocus").value(false))
                .andExpect(jsonPath("$.challenge.status").value("SUCCEEDED"));
        progress(id, "2", 409);
        mvc.perform(patch("/api/tasks/{id}/completion", id).contentType(MediaType.APPLICATION_JSON)
                .content("{\"completed\":false}")).andExpect(status().isConflict());
        mvc.perform(patch("/api/tasks/{id}/challenge", id).contentType(MediaType.APPLICATION_JSON)
                .content(form(today, today.plusDays(5)))).andExpect(status().isConflict());
        assertEquals(50L, balance());
    }

    @Test
    void plannedChallengeStartsOnItsDateAndDismissalSurvivesReadsEditsAndScheduler() throws Exception {
        long id = create(today.plusDays(1), today.plusDays(3));
        mvc.perform(get("/api/tasks/{id}", id)).andExpect(jsonPath("$.inFocus").value(false))
                .andExpect(jsonPath("$.challenge.status").value("PLANNED"));
        progress(id, "1", 409);
        doReturn(today.plusDays(1)).when(priorities).today();
        mvc.perform(get("/api/tasks/{id}", id)).andExpect(jsonPath("$.inFocus").value(true))
                .andExpect(jsonPath("$.challenge.status").value("ACTIVE"));
        mvc.perform(patch("/api/tasks/{id}/focus", id).contentType(MediaType.APPLICATION_JSON)
                .content("{\"inFocus\":false}")).andExpect(status().isOk());
        mvc.perform(patch("/api/tasks/{id}/challenge", id).contentType(MediaType.APPLICATION_JSON)
                .content(form(today.plusDays(1), today.plusDays(4)))).andExpect(status().isOk());
        priorities.promoteDueTasks();
        mvc.perform(get("/api/tasks/{id}", id)).andExpect(jsonPath("$.inFocus").value(false));
        mvc.perform(patch("/api/tasks/{id}/focus", id).contentType(MediaType.APPLICATION_JSON)
                .content("{\"inFocus\":true}")).andExpect(status().isOk())
                .andExpect(jsonPath("$.inFocus").value(true));
    }

    @Test
    void endDateIsInclusiveAndNextDayFreezesPartialResultInHistoryWithoutPoints() throws Exception {
        long id = create(today, today);
        progress(id, "2", 200);
        doReturn(today.plusDays(1)).when(priorities).today();
        // The write is rejected even if the midnight scheduler has not run.
        progress(id, "3", 409);
        mvc.perform(get("/api/tasks/{id}", id)).andExpect(jsonPath("$.inFocus").value(false))
                .andExpect(jsonPath("$.completed").value(false))
                .andExpect(jsonPath("$.challenge.progress").value(2))
                .andExpect(jsonPath("$.challenge.status").value("FAILED"));
        mvc.perform(get("/api/tasks/overview")).andExpect(jsonPath("$.tasks.length()").value(3))
                .andExpect(jsonPath("$.completedCount").value(0))
                .andExpect(jsonPath("$.closedCount").value(1));
        mvc.perform(get("/api/tasks/history")).andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.tasks[0].id").value(id))
                .andExpect(jsonPath("$.tasks[0].challenge.progress").value(2));
        mvc.perform(patch("/api/tasks/{id}/challenge", id).contentType(MediaType.APPLICATION_JSON)
                .content(form(today, today.plusDays(5)))).andExpect(status().isConflict());
        mvc.perform(patch("/api/tasks/{id}/focus", id).contentType(MediaType.APPLICATION_JSON)
                .content("{\"inFocus\":true}")).andExpect(status().isConflict());
        assertEquals(0L, balance());
    }

    @Test
    void canSucceedOnLastDayAndKeepsSuccessAfterDeadline() throws Exception {
        long id = create(today.minusDays(2), today);
        progress(id, "3", 200);
        doReturn(today.plusDays(1)).when(priorities).today();
        priorities.promoteDueTasks();
        mvc.perform(get("/api/tasks/{id}", id)).andExpect(jsonPath("$.challenge.status").value("SUCCEEDED"));
        progress(id, "3", 200);
        assertEquals(50L, balance());
    }

    @Test
    void rejectsBypassesInvalidProgressAndInvalidForms() throws Exception {
        long id = create(today, today.plusDays(3));
        mvc.perform(patch("/api/tasks/{id}/completion", id).contentType(MediaType.APPLICATION_JSON)
                .content("{\"completed\":true}")).andExpect(status().isConflict());
        mvc.perform(patch("/api/tasks/{id}", id).contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"Bypass\",\"points\":1000,\"dueDate\":\"2030-01-01\"}"))
                .andExpect(status().isConflict());
        for (String value : new String[]{"-1", "3.001", "null", "1.0001"}) progress(id, value, 400);
        for (String body : new String[]{form(today, today.minusDays(1)),
                form(today, today).replace("\"target\":3", "\"target\":0"),
                form(today, today).replace("\"points\":50", "\"points\":1001"),
                form(today, today).replace("  lessons  ", " ")}) {
            mvc.perform(post("/api/tasks/challenges").contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }
        progress(1, "1", 409); // A normal task cannot be completed through challenge progress.
        assertEquals(0L, balance());
    }

    @Test
    void editingDoesNotAwardByLoweringTargetAndCannotMoveStartedChallengeIntoFuture() throws Exception {
        long id = create(today, today.plusDays(2));
        progress(id, "2", 200);
        mvc.perform(patch("/api/tasks/{id}/challenge", id).contentType(MediaType.APPLICATION_JSON)
                .content(form(today, today.plusDays(3)).replace("\"target\":3", "\"target\":2")))
                .andExpect(status().isConflict());
        mvc.perform(patch("/api/tasks/{id}/challenge", id).contentType(MediaType.APPLICATION_JSON)
                .content(form(today.plusDays(1), today.plusDays(3)))).andExpect(status().isConflict());
        mvc.perform(get("/api/tasks/{id}", id)).andExpect(jsonPath("$.challenge.target").value(3))
                .andExpect(jsonPath("$.challenge.progress").value(2));
        assertEquals(0L, balance());
    }

    @Test
    void ownsChallengeGoalAndCategoryAndSupportsClearingFormAssociations() throws Exception {
        jdbc.update("INSERT INTO users(id,name,points) VALUES (8765,'Other',0)");
        jdbc.update("INSERT INTO goals(id,user_id,title) VALUES (8764,1,'My goal'),(8765,8765,'Other goal')");
        jdbc.update("INSERT INTO categories(id,user_id,name,name_key,icon,color) VALUES "
                + "(8764,1,'Study','study','OTHER','BLUE'),(8765,8765,'Private','private','OTHER','RED')");
        try {
            String ownForm = form(today, today).replace("\"target\":3", "\"goalId\":8764,\"categoryId\":8764,\"target\":3");
            String response = mvc.perform(post("/api/tasks/challenges").contentType(MediaType.APPLICATION_JSON)
                    .content(ownForm)).andExpect(status().isCreated())
                    .andExpect(jsonPath("$.goalId").value(8764)).andExpect(jsonPath("$.category.id").value(8764))
                    .andReturn().getResponse().getContentAsString();
            long id = ((Number) JsonPath.read(response, "$.id")).longValue();
            mvc.perform(get("/api/goals/8764/tasks")).andExpect(status().isOk())
                    .andExpect(jsonPath("$[0].type").value("CHALLENGE"));
            mvc.perform(patch("/api/tasks/{id}/challenge", id).contentType(MediaType.APPLICATION_JSON)
                    .content(ownForm.replace("\"goalId\":8764", "\"goalId\":8765"))).andExpect(status().isNotFound());
            mvc.perform(patch("/api/tasks/{id}/challenge", id).contentType(MediaType.APPLICATION_JSON)
                    .content(ownForm.replace("\"categoryId\":8764", "\"categoryId\":8765"))).andExpect(status().isNotFound());
            mvc.perform(patch("/api/tasks/{id}/challenge", id).contentType(MediaType.APPLICATION_JSON)
                    .content(form(today, today))).andExpect(status().isOk())
                    .andExpect(jsonPath("$.goalId").isEmpty()).andExpect(jsonPath("$.category").isEmpty());
            jdbc.update("UPDATE tasks SET user_id = 8765 WHERE id = ?", id);
            progress(id, "3", 404);
            mvc.perform(patch("/api/tasks/{id}/challenge", id).contentType(MediaType.APPLICATION_JSON)
                    .content(form(today, today))).andExpect(status().isNotFound());
            mvc.perform(get("/api/tasks/{id}", id)).andExpect(status().isNotFound());
        } finally {
            jdbc.update("DELETE FROM tasks WHERE user_id = 8765");
            jdbc.update("DELETE FROM goals WHERE id IN (8764,8765)");
            jdbc.update("DELETE FROM categories WHERE id IN (8764,8765)");
            jdbc.update("DELETE FROM users WHERE id = 8765");
        }
    }

    private void progress(long id, String value, int expectedStatus) throws Exception {
        mvc.perform(patch("/api/tasks/{id}/progress", id).contentType(MediaType.APPLICATION_JSON)
                .content("{\"progress\":" + value + "}")).andExpect(status().is(expectedStatus));
    }

    @Test
    void simultaneousCompletionRequestsAwardOnlyOnce() throws Exception {
        long id = create(today, today);
        var ready = new java.util.concurrent.CountDownLatch(2);
        var start = new java.util.concurrent.CountDownLatch(1);
        try (var pool = java.util.concurrent.Executors.newFixedThreadPool(2)) {
            java.util.concurrent.Callable<Integer> complete = () -> {
                ready.countDown();
                if (!start.await(10, java.util.concurrent.TimeUnit.SECONDS)) throw new IllegalStateException("Timed out");
                return mvc.perform(patch("/api/tasks/{id}/progress", id).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"progress\":3}")).andReturn().getResponse().getStatus();
            };
            var first = pool.submit(complete);
            var second = pool.submit(complete);
            org.junit.jupiter.api.Assertions.assertTrue(ready.await(10, java.util.concurrent.TimeUnit.SECONDS));
            start.countDown();
            assertEquals(200, first.get(30, java.util.concurrent.TimeUnit.SECONDS));
            assertEquals(200, second.get(30, java.util.concurrent.TimeUnit.SECONDS));
        }
        assertEquals(50L, balance());
    }

    private long balance() { return jdbc.queryForObject("SELECT points FROM users WHERE id = 1", Long.class); }

    @Test
    void goalPickerSeparatesExpiredChallengesFromPendingTasksAndRetainsTheirResult() throws Exception {
        jdbc.update("INSERT INTO goals(id,user_id,title) VALUES (8764,1,'Goal')");
        try {
            long failed = create(today, today);
            progress(failed, "2", 200);
            long planned = create(today.plusDays(2), today.plusDays(3));
            doReturn(today.plusDays(1)).when(priorities).today();
            mvc.perform(get("/api/goals/8764/tasks/available?completed=false&query=Spring"))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.tasks.length()").value(1))
                    .andExpect(jsonPath("$.tasks[0].id").value(planned));
            mvc.perform(get("/api/goals/8764/tasks/available?completed=true&query=Spring"))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.tasks.length()").value(1))
                    .andExpect(jsonPath("$.tasks[0].id").value(failed))
                    .andExpect(jsonPath("$.tasks[0].completed").value(false))
                    .andExpect(jsonPath("$.tasks[0].challenge.progress").value(2))
                    .andExpect(jsonPath("$.tasks[0].challenge.status").value("FAILED"));
            mvc.perform(put("/api/goals/8764/tasks/{id}", failed)).andExpect(status().isNoContent());
            mvc.perform(get("/api/goals/8764/tasks"))
                    .andExpect(jsonPath("$[0].id").value(failed))
                    .andExpect(jsonPath("$[0].challenge.progress").value(2));
            assertEquals(0L, balance());
        } finally { jdbc.update("DELETE FROM goals WHERE id = 8764"); }
    }
}
