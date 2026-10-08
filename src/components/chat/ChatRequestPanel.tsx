"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Clock, Loader2, MessageCirclePlus, UserX, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/client/api";
import { upsertConversation } from "@/lib/client/cache";
import type { ChatRequestAction } from "@/lib/validation/message";
import type { ConversationDTO } from "@/types";

export const REQUEST_RESTRICTIONS = new Set([
  "request_required",
  "request_pending",
  "request_received",
  "request_declined",
  "request_declined_by_me",
]);

export function useChatRequest(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (action: ChatRequestAction) =>
      api<{ conversation: ConversationDTO }>(`/api/conversations/${conversationId}/request`, { body: { action } }).then((r) => r.conversation),
    onSuccess: (conversation, action) => {
      upsertConversation(queryClient, conversation);
      if (action === "send" && conversation.request.status === "pending") toast.success("Chat request sent");
      if (action === "accept" || conversation.request.status === "accepted") toast.success("Request accepted — say hello 👋");
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
}

/** Replaces the composer until the first-contact chat request is accepted. */
export function ChatRequestPanel({ conversation }: { conversation: ConversationDTO }) {
  const request = useChatRequest(conversation.id);
  const name = conversation.participant.name.split(" ")[0];
  const handle = `@${conversation.participant.username}`;
  const busy = request.isPending;
  const spinner = <Loader2 className="animate-spin" />;

  const shell = (icon: React.ReactNode, title: string, text: string, actions?: React.ReactNode) => (
    <div className="border-t border-border bg-panel px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto flex max-w-2xl flex-col items-center gap-3 text-center sm:flex-row sm:text-left">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">{icon}</span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">{title}</p>
          <p className="text-sm text-muted-foreground">{text}</p>
        </div>
        {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
      </div>
    </div>
  );

  switch (conversation.restriction) {
    case "request_required":
      return shell(
        <MessageCirclePlus className="size-5" />,
        `Start a chat with ${name}`,
        `Send a chat request — you can message ${handle} once they accept.`,
        <Button onClick={() => request.mutate("send")} disabled={busy}>
          {busy ? spinner : <MessageCirclePlus />} Send chat request
        </Button>,
      );
    case "request_pending":
      return shell(
        <Clock className="size-5" />,
        "Request sent",
        `Waiting for ${handle} to accept. You'll be able to chat as soon as they do.`,
        <Button variant="outline" onClick={() => request.mutate("cancel")} disabled={busy}>
          {busy && spinner} Cancel request
        </Button>,
      );
    case "request_received":
      return shell(
        <MessageCirclePlus className="size-5" />,
        `${conversation.participant.name} wants to chat with you`,
        "Accept to start chatting. If you decline, they won't be able to message you.",
        <>
          <Button variant="outline" onClick={() => request.mutate("decline")} disabled={busy}>
            <X /> Decline
          </Button>
          <Button onClick={() => request.mutate("accept")} disabled={busy}>
            {busy ? spinner : <Check />} Accept
          </Button>
        </>,
      );
    case "request_declined":
      return shell(<UserX className="size-5" />, "Request declined", `${handle} declined your chat request.`);
    case "request_declined_by_me":
      return shell(
        <UserX className="size-5" />,
        `You declined ${handle}'s request`,
        "Changed your mind? You can still accept it.",
        <Button onClick={() => request.mutate("accept")} disabled={busy}>
          {busy ? spinner : <Check />} Accept
        </Button>,
      );
    default:
      return null;
  }
}
