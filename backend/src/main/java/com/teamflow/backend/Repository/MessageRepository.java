package com.teamflow.backend.Repository;

import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.util.List;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import com.teamflow.backend.Entity.Message;

@Repository
public interface MessageRepository extends JpaRepository<Message, Long> {
    List<Message> findByChannelIdOrderByTimestampAsc(Long channelId);

    Page<Message> findByChannelIdOrderByTimestampDesc(Long channelId, Pageable pageable);

    @Modifying
    @Query("delete from Message m where m.channel.id in (select c.id from Channel c where c.workspace.id = :workspaceId)")
    void deleteAllByWorkspaceId(@Param("workspaceId") Long workspaceId);
}
