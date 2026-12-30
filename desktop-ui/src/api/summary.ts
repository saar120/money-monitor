import type { HomeFinance } from '@shared/api/home';
import type {
  AccountSummaryItem,
  CashflowDetailData,
  CashflowItem,
  CategoryAmount,
  CategorySummaryItem,
  DaySummaryItem,
  ExpenseOwnerSummaryItem,
  MonthSummaryItem,
  SummaryGroupBy,
  SummaryQuery,
  SummaryResponse,
  SummaryResponseFor,
} from '@shared/api/summary';
import { queryOptions } from '@tanstack/react-query';
import { http } from './http';

export type {
  AccountSummaryItem,
  CashflowDetailData,
  CashflowItem,
  CategoryAmount,
  CategorySummaryItem,
  DaySummaryItem,
  ExpenseOwnerSummaryItem,
  MonthSummaryItem,
  SummaryGroupBy,
  SummaryQuery,
  SummaryResponse,
  SummaryResponseFor,
};

export type SummaryFilters = Omit<SummaryQuery, 'groupBy'>;

export const summaryQueries = {
  home: (filters: SummaryFilters) =>
    queryOptions({
      queryKey: ['summary', 'home', filters],
      queryFn: ({ signal }) => http.get<HomeFinance>('/home-finance', { query: filters, signal }),
    }),
  byGroup: <G extends SummaryGroupBy>(groupBy: G, filters: SummaryFilters = {}) =>
    queryOptions({
      queryKey: ['summary', groupBy, filters],
      queryFn: ({ signal }) =>
        http.get<SummaryResponseFor<G>>('/transactions/summary', {
          query: { ...filters, groupBy },
          signal,
        }),
      select: ({ summary }) => summary,
    }),

  cashflow: (filters: SummaryFilters = {}) =>
    queryOptions({
      queryKey: ['summary', 'cashflow', filters],
      queryFn: ({ signal }) =>
        http.get<SummaryResponseFor<'cashflow'>>('/transactions/summary', {
          query: { ...filters, groupBy: 'cashflow' },
          signal,
        }),
      select: ({ summary }) => summary,
    }),

  cashflowDetail: (filters: SummaryFilters = {}) =>
    queryOptions({
      queryKey: ['summary', 'cashflow-detail', filters],
      queryFn: ({ signal }) =>
        http.get<SummaryResponseFor<'cashflow-detail'>>('/transactions/summary', {
          query: { ...filters, groupBy: 'cashflow-detail' },
          signal,
        }),
      select: ({ summary }) => summary,
    }),
};
