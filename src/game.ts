import data from './questions.json';

export { Deck } from './deck';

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

/** 내기 모드에서 고를 수 있는 한 판의 문제 수. 0은 전부. 유형별 최소 문제 수(20개)를 넘기지 않는다. */
export const BET_COUNTS = [10, 20, 0];

export interface Settings {
  mode: Mode;
  countdown: boolean;
  autoCount: boolean;
  bet: boolean;
  betCount: number;
  sound: boolean;
  categories: Category[];
}

/** 모드를 고르면 그 모드에 맞는 기본 설정으로 맞춘다. */
export const modeDefaults = (mode: Mode) => ({
  mode,
  countdown: mode === 'nohost',
  autoCount: false,
});

export const defaultSettings = (): Settings => ({
  ...modeDefaults('nohost'),
  bet: false,
  betCount: 10,
  sound: false,
  categories: [...GENERAL],
});

/** 저장된 값을 검증한다. 없어진 유형은 버리고, 남은 유형이 없으면 바로 시작할 수 있게 기본값을 쓴다. */
export function restoreSettings(raw: unknown): Settings {
  const base = defaultSettings();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<Settings>;
  const mode: Mode = r.mode === 'host' ? 'host' : 'nohost';
  const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
  const categories = Array.isArray(r.categories) ? normalize(r.categories) : [];
  const countdown = bool(r.countdown, modeDefaults(mode).countdown);
  return {
    mode,
    countdown,
    autoCount: countdown && bool(r.autoCount, false),
    bet: bool(r.bet, false),
    betCount: BET_COUNTS.includes(r.betCount as number) ? (r.betCount as number) : base.betCount,
    sound: bool(r.sound, false),
    categories: categories.length ? categories : base.categories,
  };
}

export const poolOf = (categories: Category[]) => categories.flatMap((c) => QUESTIONS[c]);

export const categoryOf = (question: string) =>
  (Object.keys(QUESTIONS) as Category[]).find((c) => QUESTIONS[c].includes(question));
