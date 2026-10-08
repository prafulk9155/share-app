"use client";

import { useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Ban, Paperclip, Pencil, Reply, SendHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useTypingEmitter } from "@/hooks/useTyping";
import type { StagedFile } from "@/lib/client/outbox";
import { ACCEPTED_EXTENSIONS } from "@/lib/files/accepted";
import { MAX_MESSAGE_LENGTH } from "@/lib/constants";
import { formatBytes, middleTruncate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ConversationDTO } from "@/types";
import { EmojiPicker } from "./EmojiPicker";
import { FileTypeIcon } from "./FileMessage";

export interface ComposerHandle {
  focus: () => void;
}

const DRAFT_KEY = (id: string) => `pulse:draft:${id}`;

function readDraft(id: string): string {
  try {
    return sessionStorage.getItem(DRAFT_KEY(id)) ?? "";
  } catch {
    return "";
  }
}

function AttachmentTray({ files, onRemove }: { files: StagedFile[]; onRemove: (id: string) => void }) {
  return (
    <div className="flex gap-2 overflow-x-auto px-3 pt-3 pb-1 thin-scrollbar">
      <AnimatePresence initial={false}>
        {files.map((f) => {
          return (
            <motion.div
              key={f.id}
              layout
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="group relative shrink-0"
            >
              {f.kind === "image" && f.previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- local blob preview
                <img src={f.previewUrl} alt={f.file.name} className="size-16 rounded-lg border border-border object-cover" />
              ) : (
                <div className="flex h-16 w-44 items-center gap-2 rounded-lg border border-border bg-muted/60 px-2.5">
                  <FileTypeIcon mimeType={f.file.type} name={f.file.name} className="size-5 shrink-0 text-primary" />
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-medium">{middleTruncate(f.file.name, 22)}</span>
                    <span className="block text-[11px] text-muted-foreground">{formatBytes(f.file.size)}</span>
                  </span>
                </div>
              )}
              <button
                type="button"
                onClick={() => onRemove(f.id)}
                aria-label={`Remove ${f.file.name}`}
                className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-foreground text-background shadow"
              >
                <X className="size-3" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

function ContextBar({ icon: Icon, title, text, onCancel }: { icon: typeof Reply; title: string; text: string; onCancel: () => void }) {
  return (
    <div className="flex items-center gap-3 border-b border-border px-4 py-2">
      <Icon className="size-4 shrink-0 text-primary" />
      <div className="min-w-0 flex-1 border-l-2 border-primary pl-2.5">
        <p className="text-xs font-semibold text-primary">{title}</p>
        <p className="truncate text-sm text-muted-foreground">{text}</p>
      </div>
      <Button variant="ghost" size="icon-sm" onClick={onCancel} aria-label="Cancel">
        <X />
      </Button>
    </div>
  );
}

export function RestrictedComposer({ conversation, onUnblock }: { conversation: ConversationDTO; onUnblock: () => void }) {
  return (
    <div className="flex items-center justify-center gap-3 border-t border-border bg-panel px-4 py-4 text-center text-sm text-muted-foreground">
      <Ban className="size-4 shrink-0" />
      {conversation.restriction === "blocked_by_me" ? (
        <span>
          You blocked @{conversation.participant.username}.{" "}
          <button type="button" onClick={onUnblock} className="font-medium text-primary hover:underline">
            Unblock
          </button>{" "}
          to send messages.
        </span>
      ) : conversation.restriction === "encryption_pending" ? (
        <span>
          Messages are end-to-end encrypted. You can chat once @{conversation.participant.username} turns on encryption — they&apos;ll be asked the next time they open Pulse.
        </span>
      ) : conversation.restriction === "restricted" ? (
        <span>@{conversation.participant.username} only accepts messages from people they&apos;ve chatted with.</span>
      ) : (
        <span>You can&apos;t send messages to this conversation.</span>
      )}
    </div>
  );
}

export function MessageComposer({
  ref,
  conversation,
  replyTo,
  editing,
  staged,
  replyAuthor,
  onCancelReply,
  onCancelEdit,
  onAddFiles,
  onRemoveFile,
  onSend,
  onSubmitEdit,
}: {
  ref?: React.Ref<ComposerHandle>;
  conversation: ConversationDTO;
  /** Decrypted snippet of the message being replied to. */
  replyTo: { text: string } | null;
  /** The message being edited, with its decrypted text. */
  editing: { id: string; text: string } | null;
  staged: StagedFile[];
  replyAuthor: string;
  onCancelReply: () => void;
  onCancelEdit: () => void;
  onAddFiles: (files: File[]) => void;
  onRemoveFile: (id: string) => void;
  onSend: (content: string) => void;
  onSubmitEdit: (content: string) => void;
}) {
  const conversationId = conversation.id;
  // The parent remounts the composer when entering/leaving edit mode.
  const [text, setText] = useState(() => (editing ? editing.text : readDraft(conversationId)));
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const coarsePointer = useMediaQuery("(pointer: coarse)");
  const { onType, stopTyping } = useTypingEmitter(conversationId);

  useImperativeHandle(ref, () => ({ focus: () => textareaRef.current?.focus() }), []);

  const resize = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, []);

  useEffect(resize, [text, resize]);

  // Persist drafts per conversation for the session.
  useEffect(() => {
    if (editing) return;
    const timer = setTimeout(() => {
      try {
        if (text) sessionStorage.setItem(DRAFT_KEY(conversationId), text);
        else sessionStorage.removeItem(DRAFT_KEY(conversationId));
      } catch {
        // ignore
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [conversationId, editing, text]);

  const editingMode = Boolean(editing);
  useEffect(() => {
    if (!editingMode) return;
    const el = textareaRef.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, [editingMode]);

  useEffect(() => {
    if (replyTo) textareaRef.current?.focus();
  }, [replyTo]);

  const trimmed = text.trim();
  const tooLong = text.length > MAX_MESSAGE_LENGTH;
  const canSend = !tooLong && (editing ? trimmed.length > 0 && trimmed !== editing.text : trimmed.length > 0 || staged.length > 0);

  const submit = () => {
    if (!canSend) return;
    stopTyping();
    if (editing) {
      onSubmitEdit(trimmed);
      return;
    }
    onSend(text);
    setText("");
    try {
      sessionStorage.removeItem(DRAFT_KEY(conversationId));
    } catch {
      // ignore
    }
    textareaRef.current?.focus();
  };

  const insertEmoji = (emoji: string) => {
    const el = textareaRef.current;
    if (!el) return setText((t) => t + emoji);
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const next = text.slice(0, start) + emoji + text.slice(end);
    setText(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  };

  return (
    <div className="border-t border-border bg-panel pb-[env(safe-area-inset-bottom)]">
      {editing ? (
        <ContextBar icon={Pencil} title="Editing message" text={editing.text} onCancel={onCancelEdit} />
      ) : replyTo ? (
        <ContextBar
          icon={Reply}
          title={`Replying to ${replyAuthor}`}
          text={replyTo.text}
          onCancel={onCancelReply}
        />
      ) : null}
      {staged.length > 0 && !editing && <AttachmentTray files={staged} onRemove={onRemoveFile} />}

      <form
        className="flex items-end gap-1 px-2 py-2 sm:gap-2 sm:px-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {!editing && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              hidden
              accept={ACCEPTED_EXTENSIONS.map((e) => `.${e}`).join(",")}
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                if (files.length) onAddFiles(files);
                e.target.value = "";
              }}
            />
            <Hint label="Attach files">
              <Button type="button" variant="ghost" size="icon" aria-label="Attach files" className="text-muted-foreground" onClick={() => fileInputRef.current?.click()}>
                <Paperclip className="size-5" />
              </Button>
            </Hint>
          </>
        )}
        <EmojiPicker onSelect={insertEmoji} />

        <div className="relative min-w-0 flex-1">
          <textarea
            ref={textareaRef}
            rows={1}
            value={text}
            placeholder={editing ? "Edit message" : "Type a message"}
            aria-label="Message"
            onChange={(e) => {
              setText(e.target.value);
              if (editing) return;
              if (e.target.value.trim()) onType();
              else stopTyping();
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                if (editing) onCancelEdit();
                else if (replyTo) onCancelReply();
              }
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !coarsePointer) {
                e.preventDefault();
                submit();
              }
            }}
            onPaste={(e) => {
              if (editing) return;
              const files = Array.from(e.clipboardData.files);
              if (files.length) {
                e.preventDefault();
                onAddFiles(files);
              }
            }}
            onBlur={stopTyping}
            className="thin-scrollbar block max-h-42 min-h-10 w-full resize-none rounded-2xl border border-border bg-background px-4 py-2.5 text-[15px] leading-5 outline-none placeholder:text-muted-foreground focus:border-primary/50 focus:ring-2 focus:ring-ring/25"
          />
          {text.length > MAX_MESSAGE_LENGTH - 200 && (
            <span className={cn("absolute right-3 -top-5 text-[11px]", tooLong ? "text-destructive" : "text-muted-foreground")}>
              {text.length}/{MAX_MESSAGE_LENGTH}
            </span>
          )}
        </div>

        <Button
          type="submit"
          size="icon"
          disabled={!canSend}
          aria-label={editing ? "Save edit" : "Send message"}
          className="size-10 shrink-0 rounded-full"
        >
          <SendHorizontal className="size-5" />
        </Button>
      </form>
    </div>
  );
}
