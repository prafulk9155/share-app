"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ImagePlus, X } from "lucide-react";
import { toast } from "sonner";
import { UserAvatar } from "@/components/chat/UserAvatar";
import { useCurrentUser } from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import { StatefulButton, type ButtonStatus } from "@/components/ui/stateful-button";
import { errorMessage, uploadWithProgress } from "@/lib/client/api";
import type { PostDTO } from "@/types";
import { prependPost } from "./feed-cache";

const MAX_LENGTH = 2000;
const IMAGE_TYPES = "image/jpeg,image/png,image/gif,image/webp,image/avif";

export function PostComposer() {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  const [content, setContent] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [status, setStatus] = useState<ButtonStatus>("idle");
  const [progress, setProgress] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const pick = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast.error("Posts accept images only");
    if (file.size > 10 * 1024 * 1024) return toast.error("Images can be at most 10 MB");
    setImage(file);
    setPreview(URL.createObjectURL(file));
  };

  const clearImage = () => {
    setImage(null);
    setPreview(null);
  };

  const canPost = (content.trim().length > 0 || image) && content.length <= MAX_LENGTH && status !== "loading";

  const submit = async () => {
    if (!canPost) return;
    setStatus("loading");
    setProgress(0);
    const form = new FormData();
    form.append("content", content);
    if (image) form.append("image", image, image.name);
    try {
      const { post } = await uploadWithProgress<{ post: PostDTO }>("/api/posts", form, setProgress);
      prependPost(queryClient, post);
      setContent("");
      clearImage();
      setStatus("success");
      setTimeout(() => setStatus("idle"), 1200);
    } catch (err) {
      setStatus("idle");
      toast.error(errorMessage(err, "Couldn't publish your post"));
    }
  };

  return (
    <form
      method="post"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="rounded-2xl border border-border bg-panel p-4"
    >
      <div className="flex gap-3">
        <UserAvatar user={user} size="md" />
        <div className="min-w-0 flex-1">
          <label htmlFor="post-content" className="sr-only">
            Write a post
          </label>
          <textarea
            id="post-content"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void submit();
            }}
            onPaste={(e) => {
              const file = Array.from(e.clipboardData.files).find((f) => f.type.startsWith("image/"));
              if (file) {
                e.preventDefault();
                pick(file);
              }
            }}
            rows={3}
            placeholder={`What's on your mind, ${user.name.split(" ")[0]}?`}
            className="w-full resize-none bg-transparent py-2 text-[15px] leading-relaxed outline-none placeholder:text-muted-foreground"
          />
          {preview && (
            <div className="relative mt-2 inline-block">
              {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
              <img src={preview} alt="Selected" className="max-h-64 rounded-xl border border-border object-contain" />
              <button
                type="button"
                onClick={clearImage}
                aria-label="Remove image"
                className="absolute top-2 right-2 flex size-7 items-center justify-center rounded-full bg-black/60 text-white"
              >
                <X className="size-4" />
              </button>
              {status === "loading" && image && (
                <div className="absolute inset-x-2 bottom-2 h-1.5 overflow-hidden rounded-full bg-black/30">
                  <div className="h-full bg-white transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3">
        <div className="flex items-center gap-2">
          <input ref={fileRef} type="file" accept={IMAGE_TYPES} hidden onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ""))} />
          <Button type="button" variant="ghost" size="sm" onClick={() => fileRef.current?.click()} className="text-muted-foreground">
            <ImagePlus /> Photo
          </Button>
          {content.length > MAX_LENGTH - 200 && (
            <span className={content.length > MAX_LENGTH ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
              {content.length}/{MAX_LENGTH}
            </span>
          )}
        </div>
        <StatefulButton type="submit" status={status} disabled={!canPost} className="h-9 w-auto min-w-24 rounded-full">
          Post
        </StatefulButton>
      </div>
    </form>
  );
}
