package com.teamflow.backend.Config;

import java.security.Principal;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.MessageDeliveryException;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.messaging.simp.SimpMessageType;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;

import com.teamflow.backend.Repository.ChannelRepository;
import com.teamflow.backend.Repository.WorkspaceMemberRepository;
import com.teamflow.backend.Security.CustomUserDetailsService;
import com.teamflow.backend.Security.JwtTokenProvider;
import com.teamflow.backend.Security.UserPrincipal;

import lombok.RequiredArgsConstructor;

@Configuration
@EnableWebSocketMessageBroker
@RequiredArgsConstructor
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {

    private static final String APP_PREFIX = "/app/";
    private static final Pattern CHANNEL_TOPIC = Pattern.compile("^/topic/channel/(\\d+)$");

    private final JwtTokenProvider tokenProvider;
    private final CustomUserDetailsService userDetailsService;
    private final ChannelRepository channelRepository;
    private final WorkspaceMemberRepository workspaceMemberRepository;

    @Value("${app.cors.allowed-origins}")
    private String[] allowedOrigins;

    // STOMP session id -> authenticated user id, used to re-check membership on delivery
    private final ConcurrentHashMap<String, Long> sessionUsers = new ConcurrentHashMap<>();

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        // Same origin allow-list as REST CORS (app.cors.allowed-origins)
        registry.addEndpoint("/ws").setAllowedOriginPatterns(allowedOrigins).withSockJS();
    }

    @Override
    public void configureMessageBroker(MessageBrokerRegistry registry) {
        registry.setApplicationDestinationPrefixes("/app");
        registry.enableSimpleBroker("/topic", "/queue");
    }

    @Override
    public void configureClientInboundChannel(ChannelRegistration registration) {
        registration.interceptors(new ChannelInterceptor() {
            @Override
            public Message<?> preSend(Message<?> message, MessageChannel channel) {
                StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
                if (accessor == null || accessor.getCommand() == null) {
                    // Heartbeats and non-STOMP frames carry no command
                    return message;
                }

                switch (accessor.getCommand()) {
                    // STOMP 1.1+ clients may open a session with either frame; both must be authenticated
                    case CONNECT, STOMP -> authenticate(accessor);
                    case SUBSCRIBE -> authorizeSubscribe(accessor);
                    case SEND -> authorizeSend(accessor);
                    case DISCONNECT -> sessionUsers.remove(accessor.getSessionId());
                    default -> { /* UNSUBSCRIBE, ACK, NACK*/ }
                }
                return message;
            }
        });
    }

    @Override
    public void configureClientOutboundChannel(ChannelRegistration registration) {
        // Re-check membership on every delivery so a removed member stops receiving
        // channel messages even though their SUBSCRIBE was authorized earlier.
        registration.interceptors(new ChannelInterceptor() {
            @Override
            public Message<?> preSend(Message<?> message, MessageChannel channel) {
                StompHeaderAccessor accessor = StompHeaderAccessor.wrap(message);

                // The broker builds outbound frames as generic SimpMessages: the STOMP command is
                // only added later by StompSubProtocolHandler, so getCommand() is null here.
                // Use the message type instead.
                if (accessor.getMessageType() != SimpMessageType.MESSAGE) {
                    return message;
                }

                String destination = accessor.getDestination();
                Matcher m = destination == null ? null : CHANNEL_TOPIC.matcher(destination);
                if (m == null || !m.matches()) {
                    return message;
                }

                Long channelId = Long.valueOf(m.group(1));
                Long workspaceId = channelRepository.findWorkspaceIdById(channelId).orElse(null);
                Long userId = sessionUsers.get(accessor.getSessionId());

                if (workspaceId == null || userId == null
                        || !workspaceMemberRepository.existsByWorkspaceIdAndUserId(workspaceId, userId)) {
                    return null; // drop this copy only; other subscribers are unaffected
                }
                return message;
            }
        });
    }

    private void authenticate(StompHeaderAccessor accessor) {
        String authHeader = accessor.getFirstNativeHeader("Authorization");
        if (authHeader == null || !authHeader.startsWith("Bearer ")) {
            throw new MessageDeliveryException("Unauthorized: missing token");
        }

        String token = authHeader.substring(7);
        if (!tokenProvider.validateToken(token)) {
            throw new MessageDeliveryException("Unauthorized: invalid or expired token");
        }

        String username = tokenProvider.getUsernameFromToken(token);
        UserDetails userDetails = userDetailsService.loadUserByUsername(username);
        accessor.setUser(new UsernamePasswordAuthenticationToken(
                userDetails, null, userDetails.getAuthorities()));
        sessionUsers.put(accessor.getSessionId(), ((UserPrincipal) userDetails).getId());
    }

    private void authorizeSubscribe(StompHeaderAccessor accessor) {
        UserPrincipal user = requireUser(accessor);
        String destination = accessor.getDestination();

        Matcher m = destination == null ? null : CHANNEL_TOPIC.matcher(destination);
        if (m == null || !m.matches()) {
            throw new MessageDeliveryException("Forbidden: subscription destination not allowed");
        }

        Long channelId = Long.valueOf(m.group(1));
        Long workspaceId = channelRepository.findWorkspaceIdById(channelId)
                .orElseThrow(() -> new MessageDeliveryException("Forbidden: channel not found"));

        if (!workspaceMemberRepository.existsByWorkspaceIdAndUserId(workspaceId, user.getId())) {
            throw new MessageDeliveryException("Forbidden: not a member of this channel's workspace");
        }
    }

    private void authorizeSend(StompHeaderAccessor accessor) {
        requireUser(accessor);
        String destination = accessor.getDestination();
        // Clients may only send to application handlers; broker topics are server-publish only
        if (destination == null || !destination.startsWith(APP_PREFIX)) {
            throw new MessageDeliveryException("Forbidden: clients may only send to /app destinations");
        }
    }

    private UserPrincipal requireUser(StompHeaderAccessor accessor) {
        Principal principal = accessor.getUser();
        if (principal instanceof UsernamePasswordAuthenticationToken auth
                && auth.getPrincipal() instanceof UserPrincipal user) {
            return user;
        }
        throw new MessageDeliveryException("Unauthorized: session is not authenticated");
    }
}
