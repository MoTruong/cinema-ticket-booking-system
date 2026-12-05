export interface ReplayStore {
  /** Atomically claim an event ID until the inclusive expiry epoch second. */
  claim(eventId: string, expiresAt: number): Promise<boolean>;
}

export class InMemoryReplayStore implements ReplayStore {
  private readonly claims = new Map<string, number>();

  constructor(private readonly nowSeconds: () => number = () => Math.floor(Date.now() / 1000)) {}

  async claim(eventId: string, expiresAt: number): Promise<boolean> {
    const now = this.nowSeconds();
    this.cleanup(now);
    const currentExpiry = this.claims.get(eventId);
    if (currentExpiry !== undefined && currentExpiry >= now) {
      return false;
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
