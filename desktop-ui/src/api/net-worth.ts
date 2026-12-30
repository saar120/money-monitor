import type {
  NetWorth,
  NetWorthAsset,
  NetWorthAssetHolding,
  NetWorthBank,
  NetWorthChangeItem,
  NetWorthChangeKind,
  NetWorthChanges,
  NetWorthChangesQuery,
  NetWorthHistory,
  NetWorthHistoryPoint,
  NetWorthHistoryQuery,
  NetWorthLiability,
} from '@shared/api/net-worth';
import { queryOptions } from '@tanstack/react-query';
import { http } from './http';

export type {
  NetWorth,
  NetWorthAsset,
  NetWorthAssetHolding,
  NetWorthBank,
  NetWorthChangeItem,
  NetWorthChangeKind,
  NetWorthChanges,
  NetWorthChangesQuery,
  NetWorthHistory,
  NetWorthHistoryPoint,
  NetWorthHistoryQuery,
  NetWorthLiability,
};

export const netWorthQueries = {
  current: () =>
    queryOptions({
      queryKey: ['netWorth', 'current'],
      queryFn: ({ signal }) => http.get<NetWorth>('/net-worth', { signal }),
    }),

  history: (query: NetWorthHistoryQuery = {}) =>
    queryOptions({
      queryKey: ['netWorth', 'history', query],
      queryFn: ({ signal }) => http.get<NetWorthHistory>('/net-worth/history', { query, signal }),
    }),

  changes: (query: NetWorthChangesQuery) =>
    queryOptions({
      queryKey: ['netWorth', 'changes', query],
      queryFn: ({ signal }) => http.get<NetWorthChanges>('/net-worth/changes', { query, signal }),
    }),
};
