import { describe, expect, it } from 'vitest';
import {
  CinemaListQuerySchema,
  CinemaSchema,
  CreateMovieRequestSchema,
  CreatePricingRuleRequestSchema,
  CreateScreenRequestSchema,
  CreateShowtimeRequestSchema,
  MovieAutocompleteQuerySchema,
  MovieListQuerySchema,
  ReplaceScreenSeatsRequestSchema,
  ScreenSeatsResponseSchema,
  ShowtimeListQuerySchema,
  ShowtimeSeatMapResponseSchema,
  UpdateMovieRequestSchema,
} from '../src/index.js';

const UUID_1 = '550e8400-e29b-41d4-a716-446655440000';
const UUID_2 = '550e8400-e29b-41d4-a716-446655440001';
const UUID_3 = '550e8400-e29b-41d4-a716-446655440002';

describe('Cinemas, Movies, and Showtimes schemas', () => {
  it('validates MovieListQuerySchema whitelisted sort fields and rejects SQL injection attempts', () => {
    const valid = MovieListQuerySchema.parse({
      status: 'now_showing',
      sortBy: 'title',
      sortOrder: 'asc',
      page: '2',
      pageSize: '25',
    });
    expect(valid.sortBy).toBe('title');
    expect(valid.page).toBe(2);

    expect(
      MovieListQuerySchema.safeParse({
        sortBy: 'release_date; DROP TABLE movies; --',
      }).success,
    ).toBe(false);

    expect(
      MovieListQuerySchema.safeParse({
        pageSize: 150,
      }).success,
    ).toBe(false);
  });

  it('validates MovieAutocompleteQuerySchema bounds', () => {
    expect(MovieAutocompleteQuerySchema.parse({ q: 'Dune' })).toEqual({ q: 'Dune', limit: 8 });
    expect(MovieAutocompleteQuerySchema.safeParse({ q: '   ' }).success).toBe(false);
    expect(MovieAutocompleteQuerySchema.safeParse({ q: 'Dune', limit: 25 }).success).toBe(false);
  });

  it('enforces endDate >= releaseDate on CreateMovieRequestSchema and UpdateMovieRequestSchema', () => {
    expect(
      CreateMovieRequestSchema.safeParse({
        title: 'Dune: Part Two',
        slug: 'dune-part-two',
        durationMinutes: 166,
        releaseDate: '2026-12-01',
        endDate: '2026-12-31',
        ageRating: 'T13',
        language: 'English',
        genreIds: [UUID_1],
      }).success,
    ).toBe(true);

    expect(
      CreateMovieRequestSchema.safeParse({
        title: 'Dune: Part Two',
        slug: 'dune-part-two',
        durationMinutes: 166,
        releaseDate: '2026-12-20',
        endDate: '2026-12-10',
        ageRating: 'T13',
        language: 'English',
        genreIds: [UUID_1],
      }).success,
    ).toBe(false);

    expect(
      UpdateMovieRequestSchema.safeParse({
        releaseDate: '2026-12-20',
        endDate: '2026-12-10',
      }).success,
    ).toBe(false);
  });

  it('validates CinemaSchema and CinemaListQuerySchema boolean query coercion', () => {
    expect(
      CinemaSchema.safeParse({
        id: UUID_1,
        name: 'CGV Vincom Dong Khoi',
        slug: 'cgv-vincom-dong-khoi',
        address: '72 Le Thanh Ton',
        city: 'Ho Chi Minh City',
        phone: '02838239999',
        isActive: true,
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:00:00Z',
      }).success,
    ).toBe(true);

    expect(CinemaListQuerySchema.parse({ isActive: 'false', city: 'Hanoi' }).isActive).toBe(false);
  });

  it('validates ShowtimeListQuerySchema upcomingOnly boolean coercion', () => {
    expect(ShowtimeListQuerySchema.parse({}).upcomingOnly).toBeUndefined();
    expect(ShowtimeListQuerySchema.parse({ upcomingOnly: 'true' }).upcomingOnly).toBe(true);
    expect(ShowtimeListQuerySchema.parse({ upcomingOnly: 'false' }).upcomingOnly).toBe(false);
    expect(ShowtimeListQuerySchema.safeParse({ upcomingOnly: 'maybe' }).success).toBe(false);
  });

  it('enforces screen dimensions and format uniqueness on CreateScreenRequestSchema', () => {
    expect(
      CreateScreenRequestSchema.safeParse({
        name: 'Screen 01',
        supportedFormats: ['2D', 'IMAX'],
        rowCount: 12,
        colCount: 16,
      }).success,
    ).toBe(true);

    expect(
      CreateScreenRequestSchema.safeParse({
        name: 'Screen 01',
        supportedFormats: ['2D', '2D'],
        rowCount: 12,
        colCount: 16,
      }).success,
    ).toBe(false);

    expect(
      CreateScreenRequestSchema.safeParse({
        name: 'Screen 01',
        supportedFormats: ['2D'],
        rowCount: 35,
        colCount: 16,
      }).success,
    ).toBe(false);
  });

  it('rejects duplicate seatCode or duplicate grid coordinates in ReplaceScreenSeatsRequestSchema', () => {
    const valid = ReplaceScreenSeatsRequestSchema.safeParse({
      seats: [
        {
          rowLabel: 'A',
          seatNumber: 1,
          seatCode: 'A1',
          gridRow: 0,
          gridCol: 0,
          seatType: 'standard',
        },
        {
          rowLabel: 'A',
          seatNumber: 2,
          seatCode: 'A2',
          gridRow: 0,
          gridCol: 1,
          seatType: 'standard',
        },
      ],
    });
    expect(valid.success).toBe(true);

    const dupCode = ReplaceScreenSeatsRequestSchema.safeParse({
      seats: [
        {
          rowLabel: 'A',
          seatNumber: 1,
          seatCode: 'A1',
          gridRow: 0,
          gridCol: 0,
          seatType: 'standard',
        },
        {
          rowLabel: 'A',
          seatNumber: 1,
          seatCode: 'A1',
          gridRow: 0,
          gridCol: 1,
          seatType: 'standard',
        },
      ],
    });
    expect(dupCode.success).toBe(false);

    const dupCoord = ReplaceScreenSeatsRequestSchema.safeParse({
      seats: [
        {
          rowLabel: 'A',
          seatNumber: 1,
          seatCode: 'A1',
          gridRow: 0,
          gridCol: 0,
          seatType: 'standard',
        },
        {
          rowLabel: 'A',
          seatNumber: 2,
          seatCode: 'A2',
          gridRow: 0,
          gridCol: 0,
          seatType: 'standard',
        },
      ],
    });
    expect(dupCoord.success).toBe(false);
  });

  it('validates optional rowCount in ReplaceScreenSeatsRequestSchema and ScreenSeatsResponseSchema', () => {
    const baseSeat = {
      rowLabel: 'A',
      seatNumber: 1,
      seatCode: 'A1',
      gridRow: 0,
      gridCol: 0,
      seatType: 'standard' as const,
    };

    expect(
      ReplaceScreenSeatsRequestSchema.safeParse({ rowCount: 10, seats: [baseSeat] }).success,
    ).toBe(true);
    expect(
      ReplaceScreenSeatsRequestSchema.safeParse({ rowCount: 1, seats: [baseSeat] }).success,
    ).toBe(true);
    expect(
      ReplaceScreenSeatsRequestSchema.safeParse({ rowCount: 30, seats: [baseSeat] }).success,
    ).toBe(true);
    expect(
      ReplaceScreenSeatsRequestSchema.safeParse({ rowCount: 0, seats: [baseSeat] }).success,
    ).toBe(false);
    expect(
      ReplaceScreenSeatsRequestSchema.safeParse({ rowCount: 31, seats: [baseSeat] }).success,
    ).toBe(false);
    expect(
      ReplaceScreenSeatsRequestSchema.safeParse({ rowCount: 10.5, seats: [baseSeat] }).success,
    ).toBe(false);

    expect(
      ScreenSeatsResponseSchema.parse({
        screenId: UUID_1,
        name: 'Phòng 01',
        rowCount: 8,
        colCount: 13,
        data: [
          {
            id: UUID_2,
            screenId: UUID_1,
            rowLabel: 'A',
            seatNumber: 1,
            seatCode: 'A1',
            gridRow: 0,
            gridCol: 0,
            seatType: 'standard',
            pairGroupCode: null,
            isActive: true,
          },
        ],
      }),
    ).toMatchObject({
      screenId: UUID_1,
      name: 'Phòng 01',
      rowCount: 8,
      colCount: 13,
    });
  });

  it('enforces endsAt > startsAt and valid formats on CreateShowtimeRequestSchema', () => {
    expect(
      CreateShowtimeRequestSchema.safeParse({
        movieId: UUID_1,
        cinemaId: UUID_2,
        screenId: UUID_3,
        format: 'IMAX',
        startsAt: '2026-12-20T12:00:00Z',
        endsAt: '2026-12-20T14:50:00Z',
      }).success,
    ).toBe(true);

    expect(
      CreateShowtimeRequestSchema.safeParse({
        movieId: UUID_1,
        cinemaId: UUID_2,
        screenId: UUID_3,
        format: '2D',
        startsAt: '2026-12-20T14:00:00Z',
        endsAt: '2026-12-20T14:00:00Z',
      }).success,
    ).toBe(false);

    expect(
      CreateShowtimeRequestSchema.safeParse({
        movieId: UUID_1,
        cinemaId: UUID_2,
        screenId: UUID_3,
        format: '4DX',
        startsAt: '2026-12-20T12:00:00Z',
        endsAt: '2026-12-20T14:00:00Z',
      }).success,
    ).toBe(false);
  });

  it('validates CreatePricingRuleRequestSchema date bounds and negative VND rejection', () => {
    expect(
      CreatePricingRuleRequestSchema.safeParse({
        name: 'Weekend VIP Evening',
        format: '3D',
        seatType: 'vip',
        dayType: 'weekend',
        timeSlot: 'evening',
        priceVnd: 135000,
        effectiveFrom: '2026-12-01',
        effectiveTo: '2026-12-31',
      }).success,
    ).toBe(true);

    expect(
      CreatePricingRuleRequestSchema.safeParse({
        name: 'Bad date range',
        format: '2D',
        seatType: 'standard',
        dayType: 'weekday',
        timeSlot: 'morning',
        priceVnd: 75000,
        effectiveFrom: '2026-12-20',
        effectiveTo: '2026-12-01',
      }).success,
    ).toBe(false);

    expect(
      CreatePricingRuleRequestSchema.safeParse({
        name: 'Negative price',
        format: '2D',
        seatType: 'standard',
        dayType: 'weekday',
        timeSlot: 'morning',
        priceVnd: -5000,
        effectiveFrom: '2026-12-01',
      }).success,
    ).toBe(false);
  });

  it('validates ShowtimeSeatMapResponseSchema payload with couple seats and status', () => {
    const result = ShowtimeSeatMapResponseSchema.safeParse({
      showtimeId: UUID_1,
      screenId: UUID_2,
      screenName: 'Screen 01',
      rowCount: 8,
      colCount: 12,
      serverTime: '2026-12-20T11:55:00Z',
      seats: [
        {
          seatId: UUID_3,
          rowLabel: 'K',
          seatNumber: 1,
          seatCode: 'K1',
          gridRow: 7,
          gridCol: 0,
          seatType: 'couple',
          pairGroupCode: 'K1-K2',
          status: 'available',
          priceVnd: 180000,
          heldByCurrentSession: false,
        },
      ],
    });
    expect(result.success).toBe(true);
  });
});
