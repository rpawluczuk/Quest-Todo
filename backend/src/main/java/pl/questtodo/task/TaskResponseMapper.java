package pl.questtodo.task;

import java.util.List;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;

/** Enriches an entire page with one aggregate query, without loading subtasks. */
@Component
public class TaskResponseMapper {
    private final SubtaskRepository subtasks;
    private final TaskPriorityService priorities;

    public TaskResponseMapper(SubtaskRepository subtasks, TaskPriorityService priorities) {
        this.subtasks = subtasks;
        this.priorities = priorities;
    }

    public List<Task> toTasks(List<TaskEntity> entities) {
        if (entities.isEmpty()) return List.of();
        var today = priorities.today();
        var counts = subtasks.countByTaskIds(entities.stream().map(TaskEntity::getId).toList())
                .stream().collect(Collectors.toMap(SubtaskRepository.Counts::getTaskId, Function.identity()));
        return entities.stream().map(entity -> {
            var count = counts.get(entity.getId());
            return entity.toTask(count == null ? 0 : count.getTotal(), count == null ? 0 : count.getCompleted(), today);
        }).toList();
    }

    public Task toTask(TaskEntity entity) { return toTasks(List.of(entity)).getFirst(); }
}
