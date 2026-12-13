package com.teamflow.backend.Repository;

import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

import com.teamflow.backend.Entity.MessageReaction;

public interface MessageReactionRepository extends JpaRepository<MessageReaction, Long>{
    Optional<MessageReaction> findByMessageIdAndUserIdAndEmoji(
        Long messageId,
        Long userId,
        String emoji
    );
    List<MessageReaction> findByMessageId(Long messageId);

    @Modifying
    @Query("delete from MessageReaction r where r.message.id in (select m.id from Message m where m.channel.workspace.id = :workspaceId)")
    void deleteAllByWorkspaceId(@Param("workspaceId") Long workspaceId);
}
