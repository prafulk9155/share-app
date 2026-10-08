"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { useDropzone } from "react-dropzone";
import { ArrowLeft, Upload } from "lucide-react";
import { toast } from "sonner";
import { useCurrentUser } from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import { GridPattern } from "@/components/ui/file-upload";
import { useChat } from "@/hooks/useChat";
import { useConversation } from "@/hooks/useConversations";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useIsTyping } from "@/hooks/useTyping";
import { api, ApiError, errorMessage } from "@/lib/client/api";
import { markConversationRead, setActiveConversation } from "@/lib/client/active-conversation";
import { patchConversation } from "@/lib/client/cache";
import type { StagedFile } from "@/lib/client/outbox";
import { queryKeys } from "@/lib/client/query-keys";
import { MESSAGE_EDIT_WINDOW_MS } from "@/lib/constants";
import { releaseStaged, stageFiles } from "@/lib/client/staging";
import type { MessageDTO } from "@/types";
import { ConversationCryptoContext, openContextFor, type RenderPayload } from "@/hooks/useE2EE";
import { ChatHeader } from "./ChatHeader";
import { ChatRequestPanel, REQUEST_RESTRICTIONS } from "./ChatRequestPanel";
import { ConfirmDialog, ReportDialog } from "./Dialogs";
import { SayHello } from "./EmptyStates";
import { ImageViewer, type ViewerImage } from "./ImageViewer";
import { MessageComposer, RestrictedComposer, type ComposerHandle } from "./MessageComposer";
import { MessageList, MessageListSkeleton } from "./MessageList";
import { TypingIndicator } from "./TypingIndicator";
import { UserProfilePanel } from "./UserProfilePanel";

const PANEL_PREF_KEY = "pulse:details-panel";

/** Short quote of a message for replies (from its decrypted payload). */
function snippetFor(payload: RenderPayload): string {
  const text = payload.text.replace(/\s+/g, " ").trim();
  if (text) return text.length > 120 ? `${text.slice(0, 119)}…` : text;
  const first = payload.attachments[0];
  if (!first) return "";
  return first.kind === "image" ? "📷 Photo" : `📄 ${first.name}`;
}

type Selected = { message: MessageDTO; payload: RenderPayload };
const PANEL_PREF_EVENT = "pulse:details-panel-change";

/** Whether the details column is open on wide screens (persisted per browser). */
const panelPreference = {
  subscribe(onChange: () => void) {
    window.addEventListener(PANEL_PREF_EVENT, onChange);
    window.addEventListener("storage", onChange);
    return () => {
      window.removeEventListener(PANEL_PREF_EVENT, onChange);
      window.removeEventListener("storage", onChange);
    };
  },
  get(): boolean {
    try {
      return localStorage.getItem(PANEL_PREF_KEY) !== "0";
    } catch {
      return true;
    }
  },
  set(open: boolean) {
    try {
      localStorage.setItem(PANEL_PREF_KEY, open ? "1" : "0");
    } catch {
      // storage unavailable — preference applies to this page only
    }
    window.dispatchEvent(new Event(PANEL_PREF_EVENT));
  },
};

function DropOverlay() {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="pointer-events-none absolute inset-3 z-30 overflow-hidden rounded-2xl border-2 border-dashed border-primary bg-background/90"
    >
      <div className="absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_center,white,transparent)]">
        <GridPattern />
      </div>
      <div className="relative flex h-full flex-col items-center justify-center gap-2 text-center">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg">
          <Upload className="size-6" />
        </span>
        <p className="text-lg font-semibold">Drop to attach</p>
        <p className="text-sm text-muted-foreground">Images, PDFs, documents and more</p>
      </div>
    </motion.div>
  );
}

export function ConversationView({ conversationId }: { conversationId: string }) {
  const queryClient = useQueryClient();
  const me = useCurrentUser();
  const { data: conversation, isPending, error } = useConversation(conversationId);
  const chat = useChat(conversationId);
  const isWide = useMediaQuery("(min-width: 1280px)", true);

  const [replyTo, setReplyTo] = useState<Selected | null>(null);
  const [editing, setEditing] = useState<Selected | null>(null);
  const [staged, setStaged] = useState<StagedFile[]>([]);
  const [viewer, setViewer] = useState<{ images: ViewerImage[]; index: number } | null>(null);
  const widePanelOpen = useSyncExternalStore(panelPreference.subscribe, panelPreference.get, () => false);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const panelOpen = isWide ? widePanelOpen : overlayOpen;
  const [confirmDelete, setConfirmDelete] = useState<MessageDTO | null>(null);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const composerRef = useRef<ComposerHandle>(null);
  const stagedRef = useRef(staged);
  useEffect(() => {
    stagedRef.current = staged;
  }, [staged]);

  const togglePanel = useCallback(() => {
    if (isWide) panelPreference.set(!widePanelOpen);
    else setOverlayOpen((open) => !open);
  }, [isWide, widePanelOpen]);

  // Track the visible conversation so incoming messages are marked read live.
  useEffect(() => {
    setActiveConversation(conversationId);
    return () => {
      setActiveConversation(null);
      releaseStaged(stagedRef.current);
    };
  }, [conversationId]);

  const hasUnreadIncoming =
    (conversation?.unreadCount ?? 0) > 0 ||
    chat.messages.some((m) => m.senderId !== me.id && m.status !== "read" && !m.deletedAt && !m.id.startsWith("local:"));

  useEffect(() => {
    if (!hasUnreadIncoming) return;
    const markIfVisible = () => {
      if (document.visibilityState === "visible") markConversationRead(queryClient, conversationId);
    };
    markIfVisible();
    document.addEventListener("visibilitychange", markIfVisible);
    return () => document.removeEventListener("visibilitychange", markIfVisible);
  }, [conversationId, hasUnreadIncoming, queryClient]);

  const addFiles = useCallback(async (files: File[]) => {
    const next = await stageFiles(files, stagedRef.current.length);
    if (next.length) setStaged((prev) => [...prev, ...next]);
  }, []);

  const canWrite = Boolean(conversation?.canMessage);
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    noClick: true,
    noKeyboard: true,
    multiple: true,
    disabled: !canWrite || Boolean(editing),
    onDrop: (files) => void addFiles(files),
  });

  const blockMutation = useMutation({
    mutationFn: (block: boolean) => api(`/api/users/${conversation!.participant.id}/block`, { method: block ? "POST" : "DELETE" }),
    onSuccess: (_data, block) => {
      patchConversation(queryClient, conversationId, (c) => ({
        ...c,
        isBlockedByMe: block,
        canMessage: !block && c.restriction !== "unavailable",
        restriction: block ? "blocked_by_me" : c.restriction === "blocked_by_me" ? null : c.restriction,
      }));
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversation(conversationId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.blocked });
      toast.success(block ? `Blocked @${conversation!.participant.username}` : `Unblocked @${conversation!.participant.username}`);
      setConfirmBlock(false);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const nameFor = useCallback((id: string) => (conversation && id === conversation.participant.id ? conversation.participant.name : "Unknown"), [conversation]);

  const actions = useMemo(
    () => ({
      onReply: (m: MessageDTO, payload: RenderPayload) => {
        setEditing(null);
        setReplyTo({ message: m, payload });
      },
      onEdit: (m: MessageDTO, payload: RenderPayload) => {
        if (Date.now() - new Date(m.createdAt).getTime() > MESSAGE_EDIT_WINDOW_MS) {
          toast.error("This message can no longer be edited");
          return;
        }
        setReplyTo(null);
        setEditing({ message: m, payload });
      },
      onDelete: (m: MessageDTO) => setConfirmDelete(m),
      onCopy: (text: string) =>
        void navigator.clipboard.writeText(text).then(
          () => toast.success("Copied to clipboard"),
          () => toast.error("Couldn't copy"),
        ),
      onRetry: chat.retry,
      onDiscard: chat.discard,
      onOpenImages: (images: ViewerImage[], index: number) => setViewer({ images, index }),
    }),
    [chat.discard, chat.retry],
  );

  const typing = useIsTyping(conversationId, conversation?.participant.id);
  const cryptoContext = useMemo(() => (conversation ? openContextFor(conversation, me.id) : null), [conversation, me.id]);

  if (isPending && !conversation) {
    return (
      <div className="flex h-full flex-1 flex-col bg-chat-surface">
        <div className="h-16 border-b border-border bg-panel" />
        <MessageListSkeleton />
      </div>
    );
  }

  if (!conversation) {
    const notFound = error instanceof ApiError && (error.status === 404 || error.status === 403);
    return (
      <div className="flex h-full flex-1 flex-col items-center justify-center gap-3 bg-chat-surface p-8 text-center">
        <p className="text-lg font-semibold">{notFound ? "Conversation not found" : "Couldn't load this conversation"}</p>
        <p className="text-sm text-muted-foreground">{notFound ? "It may have been removed, or you don't have access." : errorMessage(error)}</p>
        <Button asChild variant="outline">
          <Link href="/chat">
            <ArrowLeft /> Back to chats
          </Link>
        </Button>
      </div>
    );
  }

  const panel = (
    <UserProfilePanel
      conversation={conversation}
      onClose={togglePanel}
      onMessage={() => {
        if (!isWide) setOverlayOpen(false);
        composerRef.current?.focus();
      }}
      onToggleBlock={() => (conversation.isBlockedByMe ? blockMutation.mutate(false) : setConfirmBlock(true))}
      onReport={() => setReportOpen(true)}
      onOpenImages={(images, index) => setViewer({ images, index })}
    />
  );

  return (
    <ConversationCryptoContext value={cryptoContext}>
    <div {...getRootProps({ className: "relative flex h-full min-w-0 flex-1 outline-none" })}>
      <input {...getInputProps()} />
      <section className="flex min-w-0 flex-1 flex-col bg-chat-surface" aria-label={`Conversation with ${conversation.participant.name}`}>
        <ChatHeader
          conversation={conversation}
          panelOpen={panelOpen}
          onTogglePanel={togglePanel}
          onToggleBlock={() => (conversation.isBlockedByMe ? blockMutation.mutate(false) : setConfirmBlock(true))}
          onReport={() => setReportOpen(true)}
        />

        {chat.isPending ? (
          <MessageListSkeleton />
        ) : chat.isError && chat.messages.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
            Couldn&apos;t load messages.
            <Button size="sm" variant="outline" onClick={() => void chat.refetch()}>
              Retry
            </Button>
          </div>
        ) : (
          <MessageList
            key={conversationId}
            messages={chat.messages}
            meId={me.id}
            canWrite={canWrite}
            nameFor={nameFor}
            hasOlder={Boolean(chat.hasNextPage)}
            loadingOlder={chat.isFetchingNextPage}
            loadOlder={() => void chat.fetchNextPage()}
            empty={
              <SayHello
                name={conversation.participant.name}
                disabled={!canWrite}
                onWave={() => chat.send({ content: "👋", files: [], reply: null })}
              />
            }
            footer={<TypingIndicator name={conversation.participant.name.split(" ")[0]!} visible={typing && canWrite} />}
            {...actions}
          />
        )}

        {canWrite ? (
          <MessageComposer
            key={`${conversationId}:${editing?.message.id ?? "compose"}`}
            ref={composerRef}
            conversation={conversation}
            replyTo={replyTo ? { text: snippetFor(replyTo.payload) } : null}
            editing={editing ? { id: editing.message.id, text: editing.payload.text } : null}
            staged={staged}
            replyAuthor={replyTo?.message.senderId === me.id ? "yourself" : conversation.participant.name}
            onCancelReply={() => setReplyTo(null)}
            onCancelEdit={() => setEditing(null)}
            onAddFiles={(files) => void addFiles(files)}
            onRemoveFile={(id) =>
              setStaged((prev) => {
                releaseStaged(prev.filter((f) => f.id === id));
                return prev.filter((f) => f.id !== id);
              })
            }
            onSend={(content) => {
              chat.send({
                content,
                files: staged,
                reply: replyTo
                  ? { messageId: replyTo.message.id, senderId: replyTo.message.senderId, snippet: snippetFor(replyTo.payload) }
                  : null,
              });
              setStaged([]);
              setReplyTo(null);
            }}
            onSubmitEdit={(content) => {
              if (editing) {
                const reply = editing.payload.reply;
                chat.edit({
                  id: editing.message.id,
                  text: content,
                  reply: reply ? { messageId: reply.messageId, senderId: reply.senderId, snippet: reply.snippet } : null,
                });
              }
              setEditing(null);
            }}
          />
        ) : REQUEST_RESTRICTIONS.has(conversation.restriction ?? "") ? (
          <ChatRequestPanel conversation={conversation} />
        ) : (
          <RestrictedComposer conversation={conversation} onUnblock={() => blockMutation.mutate(false)} />
        )}
      </section>

      {/* Details: a column on wide screens, a slide-over below that. */}
      {isWide ? (
        panelOpen && <div className="w-80 shrink-0 border-l border-border 2xl:w-96">{panel}</div>
      ) : (
        <AnimatePresence>
          {panelOpen && (
            <>
              <motion.div
                className="absolute inset-0 z-30 bg-black/30"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setOverlayOpen(false)}
              />
              <motion.div
                className="absolute inset-y-0 right-0 z-40 w-full max-w-sm border-l border-border shadow-2xl"
                initial={{ x: "100%" }}
                animate={{ x: 0 }}
                exit={{ x: "100%" }}
                transition={{ type: "spring", stiffness: 380, damping: 38 }}
              >
                {panel}
              </motion.div>
            </>
          )}
        </AnimatePresence>
      )}

      <AnimatePresence>{isDragActive && <DropOverlay />}</AnimatePresence>

      <ImageViewer
        images={viewer?.images ?? []}
        index={viewer?.index ?? null}
        onIndexChange={(index) => setViewer((v) => (v ? { ...v, index } : v))}
        onClose={() => setViewer(null)}
      />

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => !open && setConfirmDelete(null)}
        title="Delete message?"
        description="This message will be deleted for everyone in the conversation."
        confirmLabel="Delete for everyone"
        destructive
        onConfirm={() => {
          if (confirmDelete) chat.remove(confirmDelete.id);
          setConfirmDelete(null);
        }}
      />

      <ConfirmDialog
        open={confirmBlock}
        onOpenChange={setConfirmBlock}
        title={`Block @${conversation.participant.username}?`}
        description="They won't be able to message you, see your online status or find you in search. They won't be notified."
        confirmLabel="Block"
        destructive
        pending={blockMutation.isPending}
        onConfirm={() => blockMutation.mutate(true)}
      />

      <ReportDialog
        user={conversation.participant}
        open={reportOpen}
        onOpenChange={setReportOpen}
        onReported={(alsoBlock) => alsoBlock && !conversation.isBlockedByMe && blockMutation.mutate(true)}
      />
    </div>
    </ConversationCryptoContext>
  );
}
