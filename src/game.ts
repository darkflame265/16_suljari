import data from './questions.json';

export type Category = keyof typeof data;
export type Mode = 'host' | 'nohost';

export const QUESTIONS: Record<Category, string[]> = data;
export const CATEGORIES = Object.keys(data) as Category[];

/** 시작 화면에서 유형을 묶어 보여주는 순서. 여기 없는 유형은 '일반'에 들어간다. */
const SPECIAL: Category[] = ['둘 중 하나', '셋 중 하나', '우리끼리'];
export const GENERAL = CATEGORIES.filter((c) => !SPECIAL.includes(c));
export const CATEGORY_GROUPS = [
  { name: '일반', help: '여러 개 고를 수 있어요', categories: GENERAL },
  { name: '특수', help: '하나만 골라서 해요', categories: SPECIAL },
];

/** 특수 유형은 단독으로만 고를 수 있다. 일반 유형을 고르면 특수 유형은 풀린다. */
export function toggleCategory(selected: Category[], c: Category, on: boolean): Category[] {
  if (!on) return selected.filter((x) => x !== c);
  if (SPECIAL.includes(c)) return [c];
  return GENERAL.filter((x) => x === c || selected.includes(x));
}

/** 예전에 섞어서 저장한 선택은 일반 유형만 남긴다. 특수만 여러 개면 첫 번째만 남긴다. */
function normalize(selected: Category[]): Category[] {
  const general = GENERAL.filter((c) => selected.includes(c));
  return general.length ? general : SPECIAL.filter((c) => selected.includes(c)).slice(0, 1);
}

export interface Settings {
  mode: Mode;
  countdown: boolean;
  autoCount: boolean;
  autoNext: boolean;
  sound: boolean;
  categories: Category[];
}

/** 모드를 고르면 그 모드에 맞는 기본 설정으로 맞춘다. */
export const modeDefaults = (mode: Mode) => ({
  mode,
  countdown: mode === 'nohost',
  autoCount: false,
  autoNext: false,
});

export const defaultSettings = (): Settings => ({
  ...modeDefaults('nohost'),
  sound: false,
  categories: [],
});

/** 저장된 값을 검증한다. 없어진 유형은 버린다. */
export function restoreSettings(raw: unknown): Settings {
  const base = defaultSettings();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<Settings>;
  const mode: Mode = r.mode === 'host' ? 'host' : 'nohost';
  const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
  const countdown = bool(r.countdown, modeDefaults(mode).countdown);
  return {
    mode,
    countdown,
    autoCount: countdown && bool(r.autoCount, false),
    autoNext: countdown && bool(r.autoNext, false),
    sound: bool(r.sound, false),
    categories: Array.isArray(r.categories)
      ? normalize(r.categories)
      : base.categories,
  };
}

export const poolOf = (categories: Category[]) => categories.flatMap((c) => QUESTIONS[c]);

export const categoryOf = (question: string) =>
  (Object.keys(QUESTIONS) as Category[]).find((c) => QUESTIONS[c].includes(question));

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

  reshuffle() {
    this.pool.forEach((q) => this.seen.delete(q));
    return this.start(this.pool);
  }
}
