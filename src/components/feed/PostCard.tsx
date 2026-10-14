"use client";

import { memo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { EllipsisVertical, Lock, MessageCircle, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/chat/Dialogs";
import { Linkified } from "@/components/chat/MessageBubble";
import { UserAvatar } from "@/components/chat/UserAvatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useOpenConversation } from "@/hooks/useConversations";
import { api, errorMessage } from "@/lib/client/api";
import { formatRelative } from "@/lib/format";
import type { AttachmentDTO, PostDTO } from "@/types";
import { removePost } from "./feed-cache";

export function postImageAttachment(post: PostDTO): AttachmentDTO | null {
  if (!post.image) return null;
  return {
    fileId: `post-${post.id}`,
    originalName: `${post.author.username}-post.jpg`,
    mimeType: "image/*",
    size: post.image.size,
    kind: "image",
    url: post.image.url,
    thumbnailUrl: post.image.thumbnailUrl,
    width: post.image.width,
    height: post.image.height,
  };
}

export const PostCard = memo(function PostCard({ post, onOpenImage }: { post: PostDTO; onOpenImage: (image: AttachmentDTO) => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const open = useOpenConversation();
  const image = postImageAttachment(post);

  const remove = useMutation({
    mutationFn: () => api(`/api/posts/${post.id}`, { method: "DELETE" }),
    onSuccess: () => {
      removePost(queryClient, post.id);
      toast.success("Post deleted");
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const message = () =>
    open.mutate(
      { userId: post.author.id },
      {
        onSuccess: (conversation) => router.push(`/chat/${conversation.id}`),
        onError: (err) => toast.error(errorMessage(err, "Couldn't open a chat")),
      },
    );

  return (
    <article className="rounded-2xl border border-border bg-panel p-4">
      <header className="flex items-center gap-3">
        <UserAvatar user={post.author} size="md" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="truncate font-semibold">{post.author.name}</p>
            {post.author.profileLocked && (
              <span
                className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-500"
                title="Profile locked: not searchable by new users"
              >
                <Lock className="size-2.5" /> Locked
              </span>
            )}
          </div>
          <p className="truncate text-sm text-muted-foreground">
            @{post.author.username} · <time dateTime={post.createdAt}>{formatRelative(post.createdAt)}</time>
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Post options">
              <EllipsisVertical />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {post.canDelete ? (
              <DropdownMenuItem variant="destructive" onSelect={() => setConfirm(true)}>
                <Trash2 /> Delete post
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onSelect={message} disabled={open.isPending}>
                <MessageCircle /> Message @{post.author.username}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      {post.content && (
        <p className="mt-3 text-[15px] leading-relaxed break-words whitespace-pre-wrap">
          <Linkified text={post.content} />
        </p>
      )}
      {image && (
        <button
          type="button"
          onClick={() => onOpenImage(image)}
          className="mt-3 block w-full overflow-hidden rounded-xl border border-border bg-muted"
          style={image.width && image.height ? { aspectRatio: `${image.width} / ${image.height}`, maxHeight: 520 } : { height: 320 }}
          aria-label="Open image"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- authenticated signed URL */}
          <img src={image.thumbnailUrl ?? image.url} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
        </button>
      )}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Delete this post?"
        description="It will be removed from everyone's feed."
        confirmLabel="Delete"
        destructive
        pending={remove.isPending}
        onConfirm={() => remove.mutate(undefined, { onSettled: () => setConfirm(false) })}
      />
    </article>
  );
});
