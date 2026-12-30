import type {
  OneZeroImportCommitResult,
  OneZeroImportPreview,
  OneZeroImportPreviewRow,
  OneZeroImportRowStatus,
  OneZeroInvalidRow,
} from '@shared/api/onezero-import';
import { mutationOptions } from '@tanstack/react-query';
import { http } from './http';

export type {
  OneZeroImportCommitResult,
  OneZeroImportPreview,
  OneZeroImportPreviewRow,
  OneZeroImportRowStatus,
  OneZeroInvalidRow,
};

export const previewOneZeroImport = mutationOptions({
  mutationFn: ({ accountId, file }: { accountId: number; file: File }) =>
    http.post<OneZeroImportPreview>(`/accounts/${accountId}/onezero/import`, file, {
      query: { fileName: file.name },
      headers: { 'Content-Type': 'application/octet-stream' },
    }),
  meta: { showsOwnError: true },
});

/** Commits a parsed One Zero Excel statement. Use with `useCommand`. */
export const commitOneZeroImport = mutationOptions({
  mutationFn: ({
    accountId,
    file,
    commandId,
  }: {
    accountId: number;
    file: File;
    commandId: string;
  }) =>
    http.post<OneZeroImportCommitResult>(`/accounts/${accountId}/onezero/import`, file, {
      query: { fileName: file.name, commit: true },
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Money-Monitor-Command-Id': commandId,
      },
    }),
  meta: { changes: ['accounts', 'transactions'], showsOwnError: true },
});
