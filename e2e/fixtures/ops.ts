export interface CreatedIsolatedScreen {
  screenId: string;
  screenName: string;
  totalSeats: number;
}

export interface CreateIsolatedScreenOptions {
  cinemaId: string;
  screenName: string;
  formats?: Array<'2D' | '3D' | 'IMAX'>;
}

export interface BookingDetailSummary {
  bookingCode: string;
  status: string;
  seatsTotalVnd: number;
  concessionsTotalVnd: number;
  totalAmountVnd: number;
  seats: Array<{
    seatCode: string;
    seatType: string;
    ticketQrCode: string | null;
  }>;
}

export interface RevenueReportBody {
  from: string;
  to: string;
  groupBy: string;
  summary: {
    totalBookings: number;
    totalTicketsSold: number;
    totalSeatsRevenueVnd: number;
    totalConcessionsRevenueVnd: number;
    totalRevenueVnd: number;
  };
  buckets: Array<{
    key: string;
    label: string;
    bookingsCount: number;
    ticketsSold: number;
    seatsRevenueVnd: number;
    concessionsRevenueVnd: number;
    totalRevenueVnd: number;
  }>;
}

export interface OccupancyReportBody {
  from: string;
  to: string;
  totalShowtimes: number;
  totalSeats: number;
  totalSoldSeats: number;
  averageOccupancyRate: number;
  items: Array<{
    showtimeId: string;
    cinemaId: string;
    cinemaName: string;
    screenId: string;
    screenName: string;
    movieId: string;
    movieTitle: string;
    startsAt: string;
    totalSeats: number;
    soldSeats: number;
    occupancyRate: number;
  }>;
}

export interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
  };
  requestId?: string;
}

export interface ApiJsonResult<T> {
  status: number;
  body: T;
}

/**
 * Create a dedicated 12-seat screen (row A standard A1..A6, row B vip B1..B6)
 * so each L5 run schedules showtimes without colliding with seeded screens.
 */
export async function createIsolatedScreenForCinema(
  apiBaseUrl: string,
  adminToken: string,
  options: CreateIsolatedScreenOptions,
): Promise<CreatedIsolatedScreen> {
  const createScreenRes = await fetch(
    `${apiBaseUrl}/cinemas/${encodeURIComponent(options.cinemaId)}/screens`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        name: options.screenName,
        supportedFormats: options.formats ?? ['2D'],
        rowCount: 2,
        colCount: 6,
        isActive: true,
      }),
      signal: AbortSignal.timeout(15_000),
    },
  );

  if (!createScreenRes.ok) {
    throw new Error(
      `Failed to create isolated screen "${options.screenName}": HTTP ${createScreenRes.status}`,
    );
  }

  const createdScreen = (await createScreenRes.json()) as { id: string; name: string };
  const seats = [
    ...Array.from({ length: 6 }, (_, index) => ({
      rowLabel: 'A',
      seatNumber: index + 1,
      seatCode: `A${index + 1}`,
      gridRow: 0,
      gridCol: index,
      seatType: 'standard',
      pairGroupCode: null,
      isActive: true,
    })),
    ...Array.from({ length: 6 }, (_, index) => ({
      rowLabel: 'B',
      seatNumber: index + 1,
      seatCode: `B${index + 1}`,
      gridRow: 1,
      gridCol: index,
      seatType: 'vip',
      pairGroupCode: null,
      isActive: true,
    })),
  ];

  const seatsRes = await fetch(
    `${apiBaseUrl}/screens/${encodeURIComponent(createdScreen.id)}/seats`,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ rowCount: 2, seats }),
      signal: AbortSignal.timeout(15_000),
    },
  );

  if (!seatsRes.ok) {
    throw new Error(
      `Failed to populate seats for screen "${createdScreen.name}": HTTP ${seatsRes.status}`,
    );
  }

  return {
    screenId: createdScreen.id,
    screenName: createdScreen.name,
    totalSeats: seats.length,
  };
}

/**
 * Fetch exact monetary totals and ticket details for a booking via `GET /bookings/:bookingCode`.
 */
export async function fetchBookingDetail(
  apiBaseUrl: string,
  accessToken: string,
  bookingCode: string,
): Promise<BookingDetailSummary> {
  const response = await fetch(`${apiBaseUrl}/bookings/${encodeURIComponent(bookingCode)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch booking ${bookingCode}: HTTP ${response.status}`);
  }

  return (await response.json()) as BookingDetailSummary;
}

/**
 * Request `GET /reports/revenue` and return raw HTTP status and parsed JSON body.
 */
export async function fetchRevenueReport(
  apiBaseUrl: string,
  accessToken: string,
  params: {
    from: string;
    to: string;
    groupBy: 'day' | 'month' | 'cinema' | 'movie';
    cinemaId?: string;
    movieId?: string;
  },
): Promise<ApiJsonResult<RevenueReportBody | ApiErrorBody>> {
  const query = new URLSearchParams({
    from: params.from,
    to: params.to,
    groupBy: params.groupBy,
  });
  if (params.cinemaId) query.set('cinemaId', params.cinemaId);
  if (params.movieId) query.set('movieId', params.movieId);

  const response = await fetch(`${apiBaseUrl}/reports/revenue?${query.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(15_000),
  });

  const body = (await response.json()) as RevenueReportBody | ApiErrorBody;
  return { status: response.status, body };
}

/**
 * Request `GET /reports/occupancy` and return raw HTTP status and parsed JSON body.
 */
export async function fetchOccupancyReport(
  apiBaseUrl: string,
  accessToken: string,
  params: {
    from: string;
    to: string;
    cinemaId?: string;
    movieId?: string;
  },
): Promise<ApiJsonResult<OccupancyReportBody | ApiErrorBody>> {
  const query = new URLSearchParams({
    from: params.from,
    to: params.to,
  });
  if (params.cinemaId) query.set('cinemaId', params.cinemaId);
  if (params.movieId) query.set('movieId', params.movieId);

  const response = await fetch(`${apiBaseUrl}/reports/occupancy?${query.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(15_000),
  });

  const body = (await response.json()) as OccupancyReportBody | ApiErrorBody;
  return { status: response.status, body };
}

/**
 * Attempt ticket check-in via `POST /tickets/check-in` and return raw HTTP status and JSON body.
 */
export async function attemptCheckInViaApi(
  apiBaseUrl: string,
  accessToken: string,
  payload: { showtimeId: string; ticketQrCode: string },
): Promise<ApiJsonResult<{ seatCode?: string } & ApiErrorBody>> {
  const response = await fetch(`${apiBaseUrl}/tickets/check-in`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  });

  const body = (await response.json()) as { seatCode?: string } & ApiErrorBody;
  return { status: response.status, body };
}
