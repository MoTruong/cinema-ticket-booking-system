import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ReportQuery } from '@ctbs/shared';
import { reportsApi, type ReportFilters } from '@/lib/reports-api';

export const reportKeys = {
  revenue: (filters: ReportFilters, groupBy: ReportQuery['groupBy']) =>
    ['reports', 'revenue', groupBy, filters] as const,
  occupancy: (filters: ReportFilters) => ['reports', 'occupancy', filters] as const,
};

export function useRevenueReportQuery(
  filters: ReportFilters,
  groupBy: ReportQuery['groupBy'],
  enabled = true,
) {
  return useQuery({
    queryKey: reportKeys.revenue(filters, groupBy),
    queryFn: () => reportsApi.revenue(filters, groupBy),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useOccupancyReportQuery(filters: ReportFilters, enabled = true) {
  return useQuery({
    queryKey: reportKeys.occupancy(filters),
    queryFn: () => reportsApi.occupancy(filters),
    placeholderData: keepPreviousData,
    enabled,
  });
}
