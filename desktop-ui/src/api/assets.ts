import type {
  Asset,
  AssetSnapshot,
  AssetSnapshotsResponse,
  CreateAssetInput,
  CreateHoldingInput,
  CreateMovementInput,
  Holding,
  HoldingPricesCommand,
  HoldingPricesCommandResponse,
  Movement,
  MovementQuery,
  MovementRow,
  MovementsResponse,
  RecordRentInput,
  SnapshotsQuery,
  UpdateAssetInput,
  UpdateAssetValueInput,
  UpdateHoldingInput,
} from '@shared/api/assets';
import type { SuccessResponse } from '@shared/api/common';
import { mutationOptions, queryOptions } from '@tanstack/react-query';
import { http } from './http';
import { queryClient } from './query-client';

export type {
  Asset,
  AssetSnapshot,
  CreateAssetInput,
  CreateHoldingInput,
  CreateMovementInput,
  Holding,
  HoldingPricesCommand,
  Movement,
  MovementQuery,
  MovementRow,
  RecordRentInput,
  SnapshotsQuery,
  UpdateAssetInput,
  UpdateAssetValueInput,
  UpdateHoldingInput,
};

export const assetQueries = {
  list: (includeInactive = false) =>
    queryOptions({
      queryKey: ['assets', 'list', { includeInactive }],
      queryFn: ({ signal }) =>
        http.get<Asset[]>('/assets', {
          query: includeInactive ? { includeInactive: true } : undefined,
          signal,
        }),
    }),

  detail: (id: number) =>
    queryOptions({
      queryKey: ['assets', 'detail', id],
      queryFn: ({ signal }) => http.get<Asset>(`/assets/${id}`, { signal }),
    }),

  snapshots: (id: number, query: SnapshotsQuery = {}) =>
    queryOptions({
      queryKey: ['assets', 'snapshots', id, query],
      queryFn: ({ signal }) =>
        http.get<AssetSnapshotsResponse>(`/assets/${id}/snapshots`, { query, signal }),
      select: ({ snapshots }) => snapshots,
    }),

  movements: (assetId: number, query: MovementQuery = {}) =>
    queryOptions({
      queryKey: ['assets', 'movements', assetId, query],
      queryFn: ({ signal }) =>
        http.get<MovementsResponse>(`/assets/${assetId}/movements`, { query, signal }),
    }),
};

export const createAsset = mutationOptions({
  mutationFn: (body: CreateAssetInput) => http.post<Asset>('/assets', body),
  meta: { changes: ['assets'] },
});

export const updateAsset = mutationOptions({
  mutationFn: ({ id, ...body }: UpdateAssetInput & { id: number }) =>
    http.put<Asset>(`/assets/${id}`, body),
  onSuccess: (asset) => queryClient.setQueryData(['assets', 'detail', asset.id], asset),
  meta: { changes: ['assets'] },
});

export const deleteAsset = mutationOptions({
  mutationFn: (id: number) => http.delete<undefined>(`/assets/${id}`),
  meta: { changes: ['assets'] },
});

export const updateAssetValue = mutationOptions({
  mutationFn: ({ assetId, ...body }: UpdateAssetValueInput & { assetId: number }) =>
    http.put<Asset>(`/assets/${assetId}/value`, body),
  onSuccess: (asset) => queryClient.setQueryData(['assets', 'detail', asset.id], asset),
  meta: { changes: ['assets'] },
});

export const recordRentIncome = mutationOptions({
  mutationFn: ({ assetId, ...body }: RecordRentInput & { assetId: number }) =>
    http.post<SuccessResponse>(`/assets/${assetId}/rent`, body),
  meta: { changes: ['assets'] },
});

export const createHolding = mutationOptions({
  mutationFn: ({ assetId, ...body }: CreateHoldingInput & { assetId: number }) =>
    http.post<Holding>(`/assets/${assetId}/holdings`, body),
  meta: { changes: ['assets'] },
});

/** Versioned batch update of holding quantities and prices. Use with `useCommand`. */
export const saveHoldingPrices = mutationOptions({
  mutationFn: ({ assetId, ...command }: HoldingPricesCommand & { assetId: number }) =>
    http.post<HoldingPricesCommandResponse>(`/assets/${assetId}/holding-commands`, command),
  onSuccess: ({ asset }) => queryClient.setQueryData(['assets', 'detail', asset.id], asset),
  meta: { changes: ['assets'], showsOwnError: true },
});

export const updateHolding = mutationOptions({
  mutationFn: ({ id, ...body }: UpdateHoldingInput & { id: number }) =>
    http.put<Holding>(`/holdings/${id}`, body),
  meta: { changes: ['assets'] },
});

export const deleteHolding = mutationOptions({
  mutationFn: (id: number) => http.delete<undefined>(`/holdings/${id}`),
  meta: { changes: ['assets'] },
});

export const createMovement = mutationOptions({
  mutationFn: ({ assetId, ...body }: CreateMovementInput & { assetId: number }) =>
    http.post<MovementRow>(`/assets/${assetId}/movements`, body),
  meta: { changes: ['assets'] },
});

export const deleteMovement = mutationOptions({
  mutationFn: (id: number) => http.delete<undefined>(`/movements/${id}`),
  meta: { changes: ['assets'] },
});
