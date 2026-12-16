export type SwipeAction = "like" | "pass" | "super";
export type SwipeDecision<P> = {
  actor: string;
  person: P;
  action: SwipeAction;
  clientId: string;
};
export type SwipeReceipt = { id: string; matched: boolean };
export type QueueState = { count: number; error: string; retryAt: number };
type Options<P> = {
  send: (decision: SwipeDecision<P>) => Promise<SwipeReceipt>;
  changed: (state: QueueState) => void;
  accepted: (decision: SwipeDecision<P>, receipt: SwipeReceipt) => void;
  rejected: (decisions: SwipeDecision<P>[], error: Error) => void;
  drained: () => void;
};
// Session-scoped and ordered. Ambiguous failures retain the original key.
// No request for a new account can inherit an old account's backlog.
export class DiscoveryQueue<P> {
  private items: SwipeDecision<P>[] = [];
  private generation = 0;
  private running = false;
  private error = "";
  private retryAt = 0;
  constructor(
    private options: Options<P>,
    readonly capacity = 8,
  ) {}
  get state(): QueueState {
    return {
      count: this.items.length,
      error: this.error,
      retryAt: this.retryAt,
    };
  }
  enqueue(decision: SwipeDecision<P>) {
    if (this.error || this.items.length >= this.capacity) return false;
    this.items.push(decision);
    this.emit();
    void this.run();
    return true;
  }
  retry() {
    if (Date.now() < this.retryAt) return;
    this.error = "";
    this.retryAt = 0;
    this.emit();
    void this.run();
  }
  reset() {
    this.generation++;
    this.items = [];
    this.running = false;
    this.error = "";
    this.retryAt = 0;
    this.emit();
  }
  private emit() {
    this.options.changed(this.state);
  }
  private async run() {
    if (this.running || this.error || !this.items.length) return;
    const generation = this.generation;
    this.running = true;
    try {
      while (this.items.length && generation === this.generation) {
        const decision = this.items[0];
        try {
          const receipt = await this.options.send(decision);
          if (generation !== this.generation) return;
          if (receipt.id !== decision.clientId)
            throw new Error("Your decision was not confirmed. Please retry.");
          this.items.shift();
          this.options.accepted(decision, receipt);
          this.emit();
        } catch (cause) {
          if (generation !== this.generation) return;
          const error = cause as Error & {
            status?: number;
            retryAfter?: number;
          };
          if (!error.status || error.status >= 500 || error.status === 429) {
            this.error = error.message;
            this.retryAt = Date.now() + (error.retryAfter || 0) * 1000;
            this.emit();
            return;
          }
          // A definitive rejection invalidates speculative later decisions.
          // Restore them, then re-read eligibility from the server.
          const rejected = this.items.splice(0);
          this.options.rejected(rejected, error);
          this.emit();
          return;
        }
      }
      if (generation === this.generation && !this.items.length)
        this.options.drained();
    } finally {
      if (generation === this.generation) this.running = false;
    }
  }
}
