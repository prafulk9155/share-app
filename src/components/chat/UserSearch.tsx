"use client";

import { useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Search, X } from "lucide-react";
import { toast } from "sonner";
import { useCurrentUser } from "@/components/providers/session-provider";
import { useConversations, useOpenConversation } from "@/hooks/useConversations";
import { usePresence } from "@/hooks/usePresence";
import { useUserSearch } from "@/hooks/useUserSearch";
import { errorMessage } from "@/lib/client/api";
import { normalizeUsername } from "@/lib/validation/username";
import { cn } from "@/lib/utils";
import type { PublicUser } from "@/types";
import { ConversationItem } from "./ConversationItem";
import { NoUserFound, SearchHint } from "./EmptyStates";
import { PresenceText } from "./PresenceText";
import { UserAvatar } from "./UserAvatar";

export const FOCUS_SEARCH_EVENT = "pulse:focus-search";

export function focusSearch() {
  window.dispatchEvent(new Event(FOCUS_SEARCH_EVENT));
}

export function SearchInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const focus = () => inputRef.current?.focus();
    window.addEventListener(FOCUS_SEARCH_EVENT, focus);
    return () => window.removeEventListener(FOCUS_SEARCH_EVENT, focus);
  }, []);

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onChange("")}
        placeholder="Search people or conversations"
        aria-label="Search people or conversations"
        autoComplete="off"
        spellCheck={false}
        className="h-10 w-full rounded-xl border border-border bg-muted/60 pr-9 pl-9 text-sm transition outline-none placeholder:text-muted-foreground focus:border-primary/50 focus:bg-background focus:ring-2 focus:ring-ring/30 [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            onChange("");
            inputRef.current?.focus();
          }}
          className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

function PersonResult({ user, onOpen, opening }: { user: PublicUser; onOpen: () => void; opening: boolean }) {
  const presence = usePresence(user.restricted ? null : user.id, user.presence);
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={opening}
      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none disabled:opacity-70"
    >
      <UserAvatar user={user} status={presence?.status} size="lg" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{user.name}</span>
        <span className="block truncate text-sm text-muted-foreground">@{user.username}</span>
      </span>
      {opening ? (
        <Loader2 className="size-4 animate-spin text-muted-foreground" />
      ) : (
        <PresenceText presence={presence} className="shrink-0 text-xs text-muted-foreground" />
      )}
    </button>
  );
}

/**
 * Local conversation matches plus a username lookup. Clicking a person opens
 * (or creates) the conversation immediately — there is no friend request.
 */
export function SearchResults({ query, activeId, onDone }: { query: string; activeId: string | null; onDone: () => void }) {
  const router = useRouter();
  const me = useCurrentUser();
  const { conversations } = useConversations();
  const { users, isSearching, isValid, query: username } = useUserSearch(query);
  const open = useOpenConversation();

  const needle = normalizeUsername(query);
  const chatMatches = useMemo(
    () =>
      needle
        ? conversations.filter(
            (c) => c.participant.username.includes(needle) || c.participant.name.toLowerCase().includes(query.trim().toLowerCase()),
          )
        : [],
    [conversations, needle, query],
  );
  const inChats = new Set(chatMatches.map((c) => c.participant.id));
  const people = users.filter((u) => !inChats.has(u.id));

  const openUser = (user: PublicUser) =>
    open.mutate(
      { username: user.username },
      {
        onSuccess: (conversation) => {
          onDone();
          router.push(`/chat/${conversation.id}`);
        },
        onError: (err) => toast.error(errorMessage(err, "Couldn't open the conversation")),
      },
    );

  if (!needle) return <SearchHint />;

  return (
    <div className="space-y-4 px-2 pb-4">
      {chatMatches.length > 0 && (
        <section>
          <h3 className="px-3 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">Chats</h3>
          {chatMatches.map((c) => (
            <ConversationItem key={c.id} conversation={c} active={c.id === activeId} meId={me.id} />
          ))}
        </section>
      )}
      <section aria-live="polite">
        <h3 className="flex items-center gap-2 px-3 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
          People
          {isSearching && (
            <span className="inline-flex items-center gap-1 normal-case">
              <Loader2 className="size-3 animate-spin" /> Searching…
            </span>
          )}
        </h3>
        {!isValid ? (
          <p className="px-3 py-2 text-sm text-muted-foreground">Usernames only contain letters, numbers and underscores.</p>
        ) : people.length > 0 ? (
          people.map((user) => (
            <PersonResult
              key={user.id}
              user={user}
              opening={open.isPending && open.variables && "username" in open.variables ? open.variables.username === user.username : false}
              onOpen={() => openUser(user)}
            />
          ))
        ) : (
          !isSearching && chatMatches.length === 0 && <NoUserFound query={username} />
        )}
      </section>
      <div className={cn("sr-only")} role="status">
        {isSearching ? "Searching" : `${people.length} people found`}
      </div>
    </div>
  );
}
