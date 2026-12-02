ALTER TABLE tasks ADD COLUMN challenge_start_date DATE;
ALTER TABLE tasks ADD COLUMN challenge_end_date DATE;
ALTER TABLE tasks ADD COLUMN challenge_target NUMERIC(12,3);
ALTER TABLE tasks ADD COLUMN challenge_progress NUMERIC(12,3);
ALTER TABLE tasks ADD COLUMN challenge_unit VARCHAR(80);

ALTER TABLE tasks ADD CONSTRAINT chk_task_challenge CHECK (
    (challenge_start_date IS NULL AND challenge_end_date IS NULL AND challenge_target IS NULL
        AND challenge_progress IS NULL AND challenge_unit IS NULL)
    OR
    (challenge_start_date IS NOT NULL AND challenge_end_date IS NOT NULL AND challenge_target IS NOT NULL
        AND challenge_progress IS NOT NULL AND challenge_unit IS NOT NULL
        AND challenge_start_date <= challenge_end_date AND challenge_target > 0
        AND challenge_progress >= 0 AND challenge_progress <= challenge_target
        AND length(trim(challenge_unit)) > 0 AND due_date IS NULL AND due_time IS NULL
        AND ((completed = TRUE AND challenge_progress = challenge_target)
            OR (completed = FALSE AND challenge_progress < challenge_target)))
);

CREATE INDEX idx_tasks_challenge_period ON tasks(challenge_start_date, challenge_end_date);
