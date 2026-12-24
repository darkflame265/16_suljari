/** 중복 없이 문제를 뽑고, 이전 문제로 돌아갈 수 있는 덱. */
export class Deck {
  private pool: string[] = [];
  private history: string[] = [];
  private pos = -1;

  constructor(
    public seen: Set<string> = new Set(),
    private random: () => number = Math.random,
  ) {}

  get current(): string | null {
    return this.history[this.pos] ?? null;
  }

  get canGoBack() {
    return this.pos > 0;
  }

  /** 아직 풀지 않은 `resume` 문제가 새 범위에도 있으면 그 문제부터 이어간다. */
  start(pool: string[], resume: string | null = null) {
    this.pool = pool;
    this.history = [];
    this.pos = -1;
    if (resume && pool.includes(resume)) {
      this.seen.add(resume);
      this.history = [resume];
      this.pos = 0;
      return resume;
    }
    return this.next();
  }

  /** 남은 문제가 없으면 null을 돌려주고 현재 위치는 그대로 둔다. */
  next(): string | null {
    if (this.pos < this.history.length - 1) return this.history[++this.pos];
    const left = this.pool.filter((q) => !this.seen.has(q));
    if (!left.length) return null;
    const q = left[Math.floor(this.random() * left.length)];
    this.seen.add(q);
    this.history.push(q);
    this.pos = this.history.length - 1;
    return q;
  }

  back() {
    if (this.canGoBack) this.pos--;
    return this.current;
  }

  /** 새 문제가 떨어졌을 때 `keep`만 빼고 다시 섞어 이어서 뽑는다. 방금 본 문제도 바로 나오지 않는다. */
  refill(keep: Iterable<string>) {
    const used = new Set(keep);
    if (this.current) used.add(this.current);
    this.pool.forEach((q) => used.has(q) || this.seen.delete(q));
    return this.next();
  }

  reshuffle() {
    this.pool.forEach((q) => this.seen.delete(q));
    return this.start(this.pool);
  }
}
