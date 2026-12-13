package com.teamflow.backend.Repository;

import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import com.teamflow.backend.Entity.TaskComment;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface TaskCommentRepository extends JpaRepository<TaskComment, Long> {
    List<TaskComment> findByTaskIdOrderByCreatedAtAsc(Long taskId);
    int countByTaskId(Long taskId);
    void deleteByTaskId(Long taskId);

    @Modifying
    @Query("delete from TaskComment tc where tc.task.id in (select t.id from Task t where t.workspace.id = :workspaceId)")
    void deleteAllByWorkspaceId(@Param("workspaceId") Long workspaceId);
}