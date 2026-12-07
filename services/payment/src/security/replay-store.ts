export interface ReplayStore {
  /** Atomically claim an event ID until the inclusive expiry epoch second. */
  claim(eventId: string, expiresAt: number, nowSeconds?: number): Promise<boolean>;
}

export class InMemoryReplayStore implements ReplayStore {
  private readonly claims = new Map<string, number>();

  constructor(
    private readonly nowSeconds: () => number = () => Math.floor(Date.now() / 1000),
    private readonly maxEntries = 10_000,
  ) {}

  async claim(eventId: string, expiresAt: number, nowSeconds?: number): Promise<boolean> {
    const now = nowSeconds ?? this.nowSeconds();
    if (
      !Number.isSafeInteger(now) ||
      now < 0 ||
      !Number.isSafeInteger(expiresAt) ||
      expiresAt < now
    ) {
      throw new Error('Replay claim expiry is invalid or has passed');
    }
    const currentExpiry = this.claims.get(eventId);
    if (currentExpiry !== undefined && currentExpiry >= now) {
      return false;
    }
    if (this.claims.size >= this.maxEntries) {
      this.cleanup(now);
      if (this.claims.size >= this.maxEntries) throw new Error('Replay store capacity exceeded');
    }
    this.claims.set(eventId, expiresAt);
    return true;
  }

  cleanup(now = this.nowSeconds()): void {
    for (const [eventId, expiresAt] of this.claims) {
      if (expiresAt < now) this.claims.delete(eventId);
    }
  }

  get size(): number {
    return this.claims.size;
  }
}
