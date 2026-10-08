"use client";

import { useEffect } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/client/api";
import { queryKeys } from "@/lib/client/query-keys";
import { seedPresence } from "@/lib/client/stores";
import { normalizeUsername, USERNAME_PATTERN } from "@/lib/validation/username";
import type { PublicUser } from "@/types";
import { useDebounce } from "./useDebounce";

/** Debounced username lookup ("@john" or "john"). */
export function useUserSearch(rawQuery: string) {
  const normalized = normalizeUsername(rawQuery);
  const valid = normalized.length >= 1 && normalized.length <= 30 && USERNAME_PATTERN.test(normalized);
  const query = useDebounce(valid ? normalized : "", 250);

  const result = useQuery<PublicUser[]>({
    queryKey: queryKeys.userSearch(query),
    queryFn: ({ signal }) => api<{ users: PublicUser[] }>(`/api/users/search?username=${encodeURIComponent(query)}`, { signal }).then((r) => r.users),
    enabled: query.length > 0,
    staleTime: 15_000,
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    if (result.data) seedPresence(result.data);
  }, [result.data]);

  return {
    users: query ? (result.data ?? []) : [],
    isSearching: valid && (normalized !== query || result.isFetching),
    isValid: valid,
    query: normalized,
    error: result.error,
  };
}
