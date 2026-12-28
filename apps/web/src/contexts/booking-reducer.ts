export type SeatType = 'standard' | 'vip' | 'couple';

export interface SelectedSeat {
  seatId: string;
  code: string;
  type: SeatType;
  unitPrice: number;
}

export interface SelectedCombo {
  comboId: string;
  name: string;
  unitPrice: number;
  quantity: number;
}

export interface GuestContact {
  fullName: string;
  email: string;
  phone: string;
}

export interface PendingBooking {
  bookingCode: string;
  paymentUrl: string | null;
  paymentCheckoutToken: string | null;
  guestManageToken: string | null;
}

export interface BookingState {
  showtimeId: string | null;
  selectedSeats: SelectedSeat[];
  holdId: string | null;
  /** ISO timestamp from the server; the countdown UI derives from it. */
  holdExpiresAt: string | null;
  selectedCombos: Record<string, SelectedCombo>;
  guestContact: GuestContact | null;
  pendingBooking: PendingBooking | null;
}

export type BookingAction =
  | { type: 'INIT_SHOWTIME'; showtimeId: string }
  | { type: 'TOGGLE_SEAT'; seat: SelectedSeat }
  | { type: 'SEATS_HELD'; holdId: string; holdExpiresAt: string }
  | { type: 'SYNC_SEAT_CONFLICT'; takenSeatIds: string[] }
  | { type: 'SET_COMBO_QUANTITY'; combo: SelectedCombo }
  | { type: 'SET_GUEST_CONTACT'; contact: GuestContact }
  | { type: 'SET_PENDING_BOOKING'; pendingBooking: PendingBooking | null }
  | { type: 'RESET_BOOKING' };

// Mirrors MAX_HOLD_SEATS in @ctbs/shared; the API rejects larger holds anyway
export const MAX_SELECTED_SEATS = 8;

export const initialBookingState: BookingState = {
  showtimeId: null,
  selectedSeats: [],
  holdId: null,
  holdExpiresAt: null,
  selectedCombos: {},
  guestContact: null,
  pendingBooking: null,
};

export function bookingReducer(state: BookingState, action: BookingAction): BookingState {
  switch (action.type) {
    case 'INIT_SHOWTIME':
      return action.showtimeId === state.showtimeId
        ? state
        : { ...initialBookingState, showtimeId: action.showtimeId };

    case 'TOGGLE_SEAT': {
      const { seatId } = action.seat;
      if (state.selectedSeats.some((s) => s.seatId === seatId)) {
        return { ...state, selectedSeats: state.selectedSeats.filter((s) => s.seatId !== seatId) };
      }
      if (state.selectedSeats.length >= MAX_SELECTED_SEATS) return state;
      return { ...state, selectedSeats: [...state.selectedSeats, action.seat] };
    }

    case 'SEATS_HELD':
      return { ...state, holdId: action.holdId, holdExpiresAt: action.holdExpiresAt };

    case 'SYNC_SEAT_CONFLICT': {
      const taken = new Set(action.takenSeatIds);
      const selectedSeats = state.selectedSeats.filter((s) => !taken.has(s.seatId));
      return selectedSeats.length === state.selectedSeats.length
        ? state
        : { ...state, selectedSeats };
    }

    case 'SET_COMBO_QUANTITY': {
      const { [action.combo.comboId]: _removed, ...rest } = state.selectedCombos;
      const quantity = Math.floor(action.combo.quantity);
      return {
        ...state,
        selectedCombos:
          quantity > 0 ? { ...rest, [action.combo.comboId]: { ...action.combo, quantity } } : rest,
      };
    }

    case 'SET_GUEST_CONTACT':
      return { ...state, guestContact: action.contact };

    case 'SET_PENDING_BOOKING':
      return { ...state, pendingBooking: action.pendingBooking };

    case 'RESET_BOOKING':
      return initialBookingState;
  }
}

/** Client-side estimate for display only; the server recalculates the real amount. */
export function selectSubtotal(state: BookingState) {
  const seats = state.selectedSeats.reduce((sum, s) => sum + s.unitPrice, 0);
  const combos = Object.values(state.selectedCombos).reduce(
    (sum, c) => sum + c.unitPrice * c.quantity,
    0,
  );
  return { seats, combos, total: seats + combos };
}
