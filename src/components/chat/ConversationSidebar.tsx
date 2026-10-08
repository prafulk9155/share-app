"use client";

import { useState } from "react";
import { SquarePen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";
import { ConversationList } from "./ConversationList";
import { focusSearch, SearchInput, SearchResults } from "./UserSearch";

export function ConversationSidebar({ activeId }: { activeId: string | null }) {
  const [query, setQuery] = useState("");

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="space-y-3 px-4 pt-4 pb-3">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-semibold tracking-tight">Chats</h1>
          <Hint label="New conversation">
            <Button variant="ghost" size="icon-sm" aria-label="New conversation" onClick={focusSearch}>
              <SquarePen />
            </Button>
          </Hint>
        </div>
        <SearchInput value={query} onChange={setQuery} />
      </div>
      <div className="thin-scrollbar min-h-0 flex-1 overflow-y-auto">
        {query.trim() ? (
          <SearchResults query={query} activeId={activeId} onDone={() => setQuery("")} />
        ) : (
          <ConversationList activeId={activeId} />
        )}
      </div>
    </div>
  );
}
