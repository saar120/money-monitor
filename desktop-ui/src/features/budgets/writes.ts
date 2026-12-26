import { budgetQueries, type Budget } from '@/api/budgets';
import { ApiError } from '@/api/errors';
import { queryClient } from '@/api/query-client';

// Edit and delete have no version parameter. Check the saved snapshot just before writing.
export async function checkCurrent(expected: Budget) {
  const budgets = await queryClient.query({ ...budgetQueries.all(), staleTime: 0 });
  const current = budgets.find((budget) => budget.id === expected.id);
  if (JSON.stringify(expected) !== JSON.stringify(current)) {
    throw new ApiError(409, { error: 'budget_changed' });
  }
}

export function conflict(error: unknown) {
  return error instanceof ApiError && error.status === 409;
}
