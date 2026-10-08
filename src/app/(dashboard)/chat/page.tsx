"use client";

import { NoConversationSelected } from "@/components/chat/EmptyStates";
import { focusSearch } from "@/components/chat/UserSearch";

export default function ChatHomePage() {
  return <NoConversationSelected onFindSomeone={focusSearch} />;
}
