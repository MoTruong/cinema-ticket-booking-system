import type {
  OccupancyReportQuery,
  OccupancyReportResponse,
  ReportQuery,
  RevenueReportResponse,
} from '@ctbs/shared';
import { apiClient } from './api-client';

/** from/to (YYYY-MM-DD, VN dates) plus optional cinemaId/movieId; empty values are dropped. */
export type ReportFilters = OccupancyReportQuery;

function toQuery(params: Record<string, string | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
  return query.toString();
}

export const reportsApi = {
  revenue: (filters: ReportFilters, groupBy: ReportQuery['groupBy']) =>
    apiClient.get<RevenueReportResponse>(`/reports/revenue?${toQuery({ ...filters, groupBy })}`),

  occupancy: (filters: ReportFilters) =>
    apiClient.get<OccupancyReportResponse>(`/reports/occupancy?${toQuery(filters)}`),
};
