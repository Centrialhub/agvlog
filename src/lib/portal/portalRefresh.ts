// Poll only while visible; returning to the portal or reconnecting revalidates immediately.
export const portalOperationalRefresh = {
  staleTime: 15_000,
  refetchInterval: 30_000,
  refetchIntervalInBackground: false,
  refetchOnWindowFocus: 'always',
  refetchOnReconnect: 'always',
} as const;
