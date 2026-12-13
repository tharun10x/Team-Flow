import { useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useParams } from "react-router-dom";
import { useChannel } from "../context/ChannelContext";
import api from "../api/axios";
import { Send, MoreVertical, Pencil, Trash2, X, Check, Reply } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useStompClient } from "../hooks/useStompClient";
import { computeGroupStarts } from "../utils/messageGrouping";
import { applyLiveMessage, mergeMessages } from "../utils/messageList";

const PAGE_SIZE = 50;
// How close (px) to the bottom counts as "reading the latest messages".
const NEAR_BOTTOM_PX = 120;


interface ReactionData {
  emoji: string;
  count: number;
  userIds: number[];   // ← matches your backend field name
}
interface ReplyPreviewData {
  id: number;
  senderName: string;
  content: string;
}
interface ChatMessage {
  id: number;
  content: string;
  senderId: number;
  senderName: string;
  senderAvatar: string;
  timestamp?: string;
  channelId: number;
  isEdited?:boolean;
  isDeleted?:boolean;
  reactions:ReactionData[];
  replyToId?: number | null;
  replyTo?: ReplyPreviewData | null;
  type?: "TEXT" | "IMAGE" | "FILE" | "SYSTEM";
}

export function ChatArea() {
  const { channelId } = useParams<{ channelId: string }>();

  if (!channelId) {
    return (
      <div className="flex h-full items-center justify-center bg-paper-2">
        <p className="text-sm text-muted">Select a channel from the sidebar to start chatting.</p>
      </div>
    );
  }

  // key={channelId}: switching channel mounts a fresh component, so messages, paging,
  // scroll state, reply/edit state all reset, and a late response from the old channel is ignored.
  return <ChannelChat key={channelId} channelId={channelId} />;
}

function ChannelChat({ channelId }: { channelId: string }) {
  const { channels } = useChannel();
  const activeChannel = channels.find((c) => String(c.id) === channelId);
  
  const { user } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const { client, isConnected } = useStompClient();

  const [activeMenuId, setActiveMenuId] = useState<number | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<number | null>(null);
  const [editText, setEditText] = useState("");

  const[showPickerForMessageId, setShowPickerForMessageId] = useState<number | null >(null);

  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);

  // Pagination: page 0 is the newest 50, page 1 the 50 before that, and so on.
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  // Scroll bookkeeping (refs, not state: changing them must not re-render).
  const scrollRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);
  const lastMessageIdRef = useRef<number | undefined>(undefined);
  const prependAnchorRef = useRef<number | null>(null); // distance from bottom before "Load older"

  // Which messages show name + avatar. Recomputed from the flat list, never stored.
  const groupStarts = useMemo(() => computeGroupStarts(messages), [messages]);

  // Start editing
  const handleStartEdit = (msg: ChatMessage) => {
    setEditingMessageId(msg.id!);
    setEditText(msg.content);
    setActiveMenuId(null);
  };

  // Save edited message via PUT
  const handleSaveEdit = async (messageId: number) => {
    if (!editText.trim()) return;
    try {
      await api.put(`messages/${messageId}`, { content: editText });
      setEditingMessageId(null);
      setEditText("");
    } catch (error) {
      console.error("Failed to edit message", error);
    }
  };

  // Cancel editing
  const handleCancelEdit = () => {
    setEditingMessageId(null);
    setEditText("");
  };

  // Delete message via DELETE
  const handleDelete = async (messageId: number) => {
    if (!window.confirm("Are you sure you want to delete this message?")) return;
    try {
      await api.delete(`messages/${messageId}`);
      setActiveMenuId(null);
    } catch (error) {
      console.error("Failed to delete message", error);
    }
  };

  const handleReaction = async (messageId:number, emoji:string)=>{ 
    try {
      await api.post(`messages/${messageId}/reactions`, {emoji});
      setShowPickerForMessageId(null);
    } catch (error) {
      console.error("Failed to delete message", error);
    }
  }

  // Runs after the DOM updates but before paint, so scroll changes don't flicker.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    // Older page was added on top: keep the same distance from the bottom,
    // so the message you were reading stays where it was.
    if (prependAnchorRef.current !== null) {
      el.scrollTop = el.scrollHeight - prependAnchorRef.current;
      prependAnchorRef.current = null;
      return;
    }

    // Only scroll when a new message arrives at the bottom (not for edits or reactions),
    // and only if this is the first load, you were already at the bottom, or you sent it.
    const last = messages[messages.length - 1];
    if (last && last.id !== lastMessageIdRef.current) {
      const firstLoad = lastMessageIdRef.current === undefined;
      const sentByMe = Number(last.senderId) === Number(user?.id);
      if (firstLoad || nearBottomRef.current || sentByMe) {
        messagesEndRef.current?.scrollIntoView({ behavior: firstLoad ? "auto" : "smooth" });
      }
    }
    lastMessageIdRef.current = last?.id;
  }, [messages, user?.id]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
  };

  // Load the newest page when the channel opens.
  useEffect(() => {
    let cancelled = false;

    const fetchHistory = async () => {
      try {
        const res = await api.get(`channels/${channelId}/messages?page=0&size=${PAGE_SIZE}`);
        if (cancelled) return;
        const firstPage: ChatMessage[] = res.data.data || [];
        // Merge, don't overwrite: a live message may have arrived while this request was in flight.
        setMessages((prev) => mergeMessages(prev, firstPage));
        setHasMore(firstPage.length === PAGE_SIZE);
      } catch (error) {
        console.error("Failed to fetch message history", error);
      }
    };
    fetchHistory();

    return () => {
      cancelled = true;
    };
  }, [channelId]);

  const handleLoadOlder = async () => {
    if (loadingOlder || !hasMore) return;
    setLoadingOlder(true);
    const nextPage = page + 1;
    try {
      const res = await api.get(`channels/${channelId}/messages?page=${nextPage}&size=${PAGE_SIZE}`);
      const older: ChatMessage[] = res.data.data || [];
      const el = scrollRef.current;
      if (el) prependAnchorRef.current = el.scrollHeight - el.scrollTop;
      setMessages((prev) => mergeMessages(prev, older));
      setPage(nextPage);
      // A short page means we reached the start of the channel.
      setHasMore(older.length === PAGE_SIZE);
    } catch (error) {
      console.error("Failed to load older messages", error);
    } finally {
      setLoadingOlder(false);
    }
  };

  // *This useEffect runs for any chanegs in channelId,client,isConnected
  useEffect(()=>{

    if(!channelId || !client || !isConnected) return;
    const subscription = client.subscribe(`/topic/channel/${channelId}`,(msg)=>{
      const newMsg : ChatMessage = JSON.parse(msg.body);
      
      // New message → appended; edit/delete/reaction → replaced in place;
      // update for a message older than what's loaded → ignored (see messageList.ts).
      setMessages((prev) => applyLiveMessage(prev, newMsg));
    });
    api.get(`channels/${channelId}/messages?page=0&size=${PAGE_SIZE}`)
      .then((res) => {
        const latest: ChatMessage[] = res.data.data || [];
        // The first argument wins on duplicates, so the server's copies replace stale ones
        setMessages((prev) => mergeMessages(latest, prev));
      })
      .catch((error) => console.error("Failed to catch up on messages", error));

    return () => {
      subscription.unsubscribe();
    };

  },[channelId,client,isConnected]);


  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || !client || !isConnected || !channelId) return;

    const chatMessage = {
      content: input,
      channelId: Number(channelId),
      replyToId: replyingTo ? replyingTo.id : null
    };

    client.publish({
      destination: "/app/chat.sendMessage",
      body: JSON.stringify(chatMessage),
    });

    setInput("");
    setReplyingTo(null);
  };

  return (
    <div className="flex h-full flex-col bg-paper">
      {/* Dynamic Header */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-rule px-6">
        <div>
          <h1 className="section-title">
            # {activeChannel ? activeChannel.name : "channel"}
          </h1>
          <p className="sr-only">Channel conversation</p>
        </div>
        <div className="flex items-center gap-2" role="status">
            <span className={`h-2 w-2 rounded-full ${isConnected ? 'bg-success' : 'bg-warn'}`}></span>
            <span className="text-xs text-muted">
              {isConnected ? 'Connected' : 'Connecting...'}
            </span>
        </div>
      </div>

      {/* Messages Area */}
      <div ref={scrollRef} onScroll={handleScroll} className="flex-1 overflow-y-auto px-4 py-6 md:px-6">
        {hasMore && messages.length > 0 && (
          <div className="mb-5 flex justify-center">
            <button
              type="button"
              onClick={handleLoadOlder}
              disabled={loadingOlder}
              className="btn btn-ghost text-xs"
            >
              {loadingOlder ? "Loading…" : "Load older messages"}
            </button>
          </div>
        )}
        {messages.length === 0 ? (
          <div className="mx-auto mt-16 max-w-md border-b border-rule pb-6">
            <p className="mb-1 font-display text-2xl font-semibold tracking-display text-ink">
              Welcome to #{activeChannel?.name || "this channel"}!
            </p>
            <p className="text-sm text-ink-2">This is the start of the #{activeChannel?.name || "channel"} channel.</p>
          </div>
        ) : (
          messages.map((msg, idx) => {
          // Compare ids only: two people can share a name.
          const isMe = Number(msg.senderId) === Number(user?.id);
          const isEditing = editingMessageId === msg.id;
          const startsGroup = groupStarts.has(msg.id);
          const time = msg.timestamp
            ? new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : null;
          // Big gap between groups, small gap inside a group.
          const spacing = idx === 0 ? '' : startsGroup ? 'mt-5' : 'mt-1';

          return (
            <div
              key={msg.id}
              className={`group relative flex gap-3 ${isMe ? 'flex-row-reverse' : ''} ${spacing}`}
            >
              {startsGroup ? (
                /* Avatar: only on the first message of a group */
                <div className={`avatar avatar-lg ${isMe ? 'bg-graphite text-graphite-ink' : ''}`}>
                  {msg.senderAvatar || msg.senderName?.charAt(0).toUpperCase()}
                </div>
              ) : (
                /* Same width as the avatar so bubbles line up; shows the time on hover */
                <div className="flex w-9 shrink-0 items-center justify-center">
                  {time && (
                    <span className="whitespace-nowrap text-[10px] tabular-nums text-muted opacity-0 group-hover:opacity-100">
                      {time}
                    </span>
                  )}
                </div>
              )}

              <div className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} max-w-[75%]`}>
                {/* Header: Name + Time + (edited), only on the first message of a group */}
                {startsGroup && (
                  <div className="flex items-baseline gap-2 mb-1">
                    <span className="text-sm font-medium text-ink">{isMe ? 'You' : msg.senderName}</span>

                    {time && <span className="text-xs tabular-nums text-muted">{time}</span>}

                    {msg.isEdited && !msg.isDeleted && (
                      <span className="text-xs text-muted">(edited)</span>
                    )}
                  </div>
                )}
                {/* The reply button to start replying */}
                {/* Message Content OR Inline Edit Mode */}
                {isEditing ? (
                  <div className="flex items-center gap-2 mt-1 w-full">
                    <input
                      type="text"
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleSaveEdit(msg.id!);
                        if (e.key === "Escape") handleCancelEdit();
                      }}
                      autoFocus
                      aria-label="Edit message"
                      className="field min-w-64"
                    />
                    <button
                      onClick={() => handleSaveEdit(msg.id!)}
                      type="button"
                      className="btn btn-ghost btn-icon text-success!"
                      title="Save"
                      aria-label="Save"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      onClick={handleCancelEdit}
                      type="button"
                      className="btn btn-ghost btn-icon"
                      title="Cancel"
                      aria-label="Cancel"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <>
                  <div className="relative group/bubble flex items-center gap-1">
                    {/* The Message Bubble */}
                    <div
                      className={`wrap-break-word rounded-card px-3.5 py-2 text-sm leading-relaxed ${
                        msg.isDeleted
                          ? 'border border-dashed border-rule-2 text-muted italic'
                          : isMe
                          ? `${startsGroup ? 'rounded-tr-none' : ''} bg-graphite text-graphite-ink`
                          : `${startsGroup ? 'rounded-tl-none' : ''} border border-rule bg-key-face text-ink`
                      }`}
                      onClick={()=>setShowPickerForMessageId(msg.id)}
                    >
                      {msg.replyTo && (
                        <div
                          className={`mb-1.5 border-l-2 py-0.5 pl-2 text-xs ${
                            isMe
                              ? 'border-graphite-muted text-graphite-muted'
                              : 'border-rule-2 text-muted'
                          }`}
                        >
                          <div   className={`text-xs font-medium leading-tight ${
                              isMe ? 'text-graphite-ink' : 'text-ink-2'
                            }`}>
                            {msg.replyTo.senderName}
                          </div>
                          <div className="truncate text-xs">
                            {msg.replyTo.content}
                          </div>
                        </div>
                      )}
                      {msg.content}
                    </div>
                    {/* Grouped messages have no header, so "(edited)" goes beside the bubble */}
                    {!startsGroup && msg.isEdited && !msg.isDeleted && (
                      <span className="text-xs text-muted">(edited)</span>
                    )}
                    {!msg.isDeleted && (
                      <button
                        onClick={() => setReplyingTo(msg)}
                        type="button"
                        className="btn btn-ghost btn-icon min-h-7! w-7! opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                        title="Reply"
                        aria-label="Reply"
                      >
                        <Reply className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {
                      showPickerForMessageId === msg.id &&(
                       <div className="pop absolute -top-11 right-2 flex items-center gap-0.5 rounded-pill! px-1 py-1">
                          {['👍', '❤️', '😂', '🎉', '🚀'].map((emoji) => (
                            <button
                              key={emoji}
                              onClick={() => handleReaction(msg.id!, emoji)}
                              type="button"
                              aria-label={`React with ${emoji}`}
                              className="btn btn-ghost btn-icon min-h-8! w-8! rounded-pill! text-base"
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      )}

                    {/* "..." Action Menu (Only on own messages and if not deleted) */}
                    {isMe && !msg.isDeleted && (
                      <div className="relative">
                        <button
                          onClick={() => setActiveMenuId(activeMenuId === msg.id ? null : msg.id!)}
                          type="button"
                          className="btn btn-ghost btn-icon min-h-7! w-7! opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                          title="More actions"
                          aria-label="More actions"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>

                        {/* Dropdown Popup */}
                        {activeMenuId === msg.id && (
                          <div className="pop absolute right-0 top-full mt-1 w-32 py-1">
                            <button
                              onClick={() => handleStartEdit(msg)}
                              type="button"
                              className="row-btn rounded-none!"
                            >
                              <Pencil className="w-3.5 h-3.5 text-muted" />
                              Edit
                            </button>
                            <button
                              onClick={() => handleDelete(msg.id!)}
                              type="button"
                              className="row-btn rounded-none! text-error! hover:bg-error-wash!"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  {/* The reaction bubbles under the message bubble */}
                  {msg.reactions && (msg.reactions.length > 0) && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {msg.reactions.map((r) => {
                        const iReacted = r.userIds?.includes(Number(user?.id));
                        return (
                          <button
                            key={r.emoji}
                            onClick={() => handleReaction(msg.id!, r.emoji)}
                            aria-pressed={iReacted}
                            className={`flex min-h-7 items-center gap-1 rounded-pill border px-2 text-xs tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-focus ${
                              iReacted
                                ? 'border-accent bg-accent-wash font-medium text-ink'
                                : 'border-rule bg-key-face text-ink-2 hover:bg-paper-3'
                            }`}
                          >
                            <span>{r.emoji}</span>
                            <span>{r.count}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  </>
                )}
              </div>
            </div>
          );
        })
        )}
        <div ref={messagesEndRef} />
      </div>
        {replyingTo && (
          <div className="mx-4 mb-2 flex items-center justify-between rounded-card border border-rule bg-paper-2 px-4 py-2 text-sm md:mx-6">
            <div className="flex items-center gap-2 truncate">
              <Reply className="h-3.5 w-3.5 shrink-0 text-muted" />
              <span className="text-muted">Replying to <strong className="text-ink">{replyingTo.senderName}</strong>:</span>
              <span className="truncate text-muted italic">"{replyingTo.content}"</span>
            </div>
            <button
              onClick={() => setReplyingTo(null)}
              type="button"
              aria-label="Cancel reply"
              className="btn btn-ghost btn-icon min-h-7! w-7!"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      {/* Input Area */}
      <div className="shrink-0 border-t border-rule px-4 py-3 md:px-6">
        <form onSubmit={handleSend} className="relative flex items-center">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={isConnected ? `Message #${activeChannel?.name || "channel"}` : "Connecting..."}
            aria-label="Message"
            className="field field-lg pr-14!"
            disabled={!isConnected}
          />
          <button
            type="submit"
            disabled={!isConnected || !input.trim()}
            aria-label="Send"
            className="btn btn-icon absolute right-1.5"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}