package com.teamflow.backend.Repository;

import org.springframework.data.jpa.repository.Modifying;
import com.teamflow.backend.Entity.Channel;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;


@Repository
public interface ChannelRepository extends JpaRepository<Channel, Long>{
    List<Channel> findByWorkspaceId(Long workspaceId);

    // Workspace id of a channel without loading the lazy association (used for STOMP subscribe checks)
    @Query("select c.workspace.id from Channel c where c.id = :channelId")
    Optional<Long> findWorkspaceIdById(@Param("channelId") Long channelId);

    @Modifying
    @Query("delete from Channel c where c.workspace.id = :workspaceId")
    void deleteAllByWorkspaceId(@Param("workspaceId") Long workspaceId);
}
