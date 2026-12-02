package pl.questtodo.task;

import java.util.Optional;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Slice;
import org.springframework.data.jpa.repository.EntityGraph;

public interface TaskRepository extends JpaRepository<TaskEntity, Long> {
    @org.springframework.data.jpa.repository.Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update TaskEntity task set task.inFocus = false where (:userId is null or task.user.id = :userId) "
            + "and task.challenge.target is not null and task.inFocus = true "
            + "and (task.completed = true or task.challenge.startDate > :today or task.challenge.endDate < :today)")
    int clearInactiveChallengePriorities(@Param("userId") Long userId, @Param("today") java.time.LocalDate today);

    @org.springframework.data.jpa.repository.Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update TaskEntity task set task.inFocus = true where (:userId is null or task.user.id = :userId) "
            + "and task.challenge.target is not null and task.completed = false and task.inFocus = false "
            + "and task.automaticPriorityDismissed = false "
            + "and task.challenge.startDate <= :today and task.challenge.endDate >= :today")
    int promoteChallenges(@Param("userId") Long userId, @Param("today") java.time.LocalDate today);

    @EntityGraph(attributePaths = {"goal", "category"})
    @Query("select task from TaskEntity task where task.user.id = :userId and task.completed = false "
            + "and (task.challenge.target is null or task.challenge.endDate >= :today) order by task.id")
    java.util.List<TaskEntity> findActive(@Param("userId") long userId, @Param("today") java.time.LocalDate today);

    @Query("select count(task) from TaskEntity task where task.user.id = :userId "
            + "and (task.completed = true or task.challenge.endDate < :today)")
    long countClosed(@Param("userId") long userId, @Param("today") java.time.LocalDate today);
    @org.springframework.data.jpa.repository.Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update TaskEntity task set task.inFocus = true where task.user.id = :userId "
            + "and task.completed = false and task.inFocus = false and task.automaticPriorityDismissed = false "
            + "and task.dueDate <= :cutoff")
    int promoteDueTasks(@Param("userId") long userId, @Param("cutoff") java.time.LocalDate cutoff);

    @org.springframework.data.jpa.repository.Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update TaskEntity task set task.inFocus = true where task.completed = false "
            + "and task.inFocus = false and task.automaticPriorityDismissed = false and task.dueDate <= :cutoff")
    int promoteAllDueTasks(@Param("cutoff") java.time.LocalDate cutoff);

    @EntityGraph(attributePaths = {"goal", "category"})
    java.util.List<TaskEntity> findByUserIdAndCompletedFalseOrderByIdAsc(long userId);
    long countByUserIdAndCompletedTrue(long userId);
    @Query("select task from TaskEntity task where task.user.id = :userId "
            + "and (task.completed = true or task.challenge.endDate < :today) order by task.completedAt desc nulls last, task.id desc")
    @EntityGraph(attributePaths = {"goal", "category"})
    org.springframework.data.domain.Page<TaskEntity> findHistory(@Param("userId") long userId,
            @Param("today") java.time.LocalDate today, org.springframework.data.domain.Pageable pageable);
    @EntityGraph(attributePaths = {"goal", "category"})
    Optional<TaskEntity> findByIdAndUserId(long id, long userId);
    @EntityGraph(attributePaths = {"goal", "category"})
    java.util.List<TaskEntity> findByUserIdOrderByIdAsc(long userId);
    @EntityGraph(attributePaths = {"goal", "category"})
    java.util.List<TaskEntity> findByGoalIdAndUserIdOrderByIdAsc(long goalId, long userId);

    @EntityGraph(attributePaths = {"goal", "category"})
    @Query("select task from TaskEntity task where task.user.id = :userId "
            + "and ((:completed = true and (task.completed = true or task.challenge.endDate < :today)) "
            + "or (:completed = false and task.completed = false "
            + "and (task.challenge.target is null or task.challenge.endDate >= :today))) "
            + "and (:query = '' or lower(task.title) like concat('%', lower(:query), '%')) "
            + "and (task.goal is null or task.goal.id <> :goalId) "
            + "order by task.inFocus desc, task.id desc")
    Slice<TaskEntity> findAvailableForGoal(@Param("goalId") long goalId,
                                           @Param("userId") long userId,
                                           @Param("completed") boolean completed,
                                           @Param("query") String query,
                                           @Param("today") java.time.LocalDate today,
                                           Pageable pageable);
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select task from TaskEntity task where task.id = :id and task.user.id = :userId")
    Optional<TaskEntity> findForUpdate(@Param("id") long id, @Param("userId") long userId);
}
