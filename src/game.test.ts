import { describe, expect, it } from 'vitest';
import { CATEGORIES, CATEGORY_GROUPS, GENERAL, QUESTIONS, defaultSettings, modeDefaults, poolOf, restoreSettings, toggleCategory } from './game';
import { Deck } from './deck';

describe('문제 데이터', () => {
  it('유형마다 20개 이상이고 전체에 중복이 없다', () => {
    const all = Object.values(QUESTIONS).flat();
    for (const list of Object.values(QUESTIONS)) expect(list.length).toBeGreaterThanOrEqual(20);
    expect(new Set(all).size).toBe(all.length);
  });
  it('짧은 명사형으로 쓴다 (AGENTS.md의 문제 작성 규칙)', () => {
    const bad = Object.values(QUESTIONS).flat().filter((q) => /[?？()]|제외|(하면|다면|은|는)$/.test(q));
    expect(bad).toEqual([]);
  });
  it('유형은 8개이고 기본으로는 일반 유형을 모두 고른다', () => {
    expect(CATEGORIES).toHaveLength(8);
    expect(defaultSettings().categories).toEqual(GENERAL);
    expect(restoreSettings({ categories: [] }).categories).toEqual(GENERAL);
  });
  it('시작 화면의 묶음에 모든 유형이 한 번씩 들어간다', () => {
    expect(CATEGORY_GROUPS.flatMap((g) => g.categories).sort()).toEqual([...CATEGORIES].sort());
  });
});

describe('설정', () => {
  it('모드별 기본값', () => {
    expect(modeDefaults('host')).toMatchObject({ countdown: false, autoCount: false });
    expect(modeDefaults('nohost')).toMatchObject({ countdown: true, autoCount: false });
  });
  it('저장값을 복원하되 없어진 유형은 버리고, 카운트다운이 꺼졌으면 자동 카운트다운도 끈다', () => {
    const s = restoreSettings({ mode: 'host', countdown: false, autoCount: true, categories: ['음식', '19금', '없음'] });
    expect(s).toMatchObject({ mode: 'host', autoCount: false, categories: ['음식'] });
  });
  it('점수 모드 설정을 복원하고, 없는 문제 수는 기본값으로 바꾼다', () => {
    expect(restoreSettings({ scoreMode: true, scoreCount: 20 })).toMatchObject({ scoreMode: true, scoreCount: 20 });
    expect(restoreSettings({ scoreMode: true, scoreCount: 0 })).toMatchObject({ scoreMode: true, scoreCount: 0 });
    expect(restoreSettings({ scoreMode: true, scoreCount: 5 })).toMatchObject({ scoreMode: true, scoreCount: 10 });
  });
  it('특수 유형은 단독으로만 선택된다', () => {
    expect(toggleCategory(['음식', '인물'], '둘 중 하나', true)).toEqual(['둘 중 하나']);
    expect(toggleCategory(['둘 중 하나'], '우리끼리', true)).toEqual(['우리끼리']);
    expect(toggleCategory(['둘 중 하나'], '음식', true)).toEqual(['음식']);
    expect(toggleCategory(['음식'], '브랜드', true).sort()).toEqual(['브랜드', '음식']);
    expect(toggleCategory(['둘 중 하나'], '둘 중 하나', false)).toEqual([]);
  });
  it('예전에 섞어서 저장한 선택도 규칙에 맞게 고친다', () => {
    expect(restoreSettings({ categories: ['둘 중 하나', '음식'] }).categories).toEqual(['음식']);
    expect(restoreSettings({ categories: ['둘 중 하나', '우리끼리'] }).categories).toEqual(['둘 중 하나']);
  });
  it('깨진 저장값은 기본값으로', () => {
    expect(restoreSettings(null)).toEqual(defaultSettings());
    expect(restoreSettings({ categories: 3, sound: 'x' })).toEqual(defaultSettings());
  });
});

describe('덱', () => {
  it('점수 모드는 답한 문제를 건너뛰고, 새 문제가 없으면 전에 나온 문제로 채운다', () => {
    const d = new Deck(new Set(['가', '나', '다']));
    const answered = new Map<string, boolean>();
    let q = d.start(['가', '나', '다']) ?? d.refill([]);
    while (q !== null && answered.size < 3) {
      expect(answered.has(q)).toBe(false);
      answered.set(q, true);
      if (answered.size === 2) d.back(); // 되돌아가 고친 뒤에도 답한 문제는 다시 안 나온다.
      q = d.nextUnanswered(answered);
    }
    expect(answered.size).toBe(3);
  });
  it('중복 없이 모두 뽑고 끝나면 null', () => {
    const d = new Deck();
    const pool = poolOf(['음식']);
    const got = [d.start(pool)];
    for (let i = 1; i < pool.length; i++) got.push(d.next());
    expect(new Set(got)).toEqual(new Set(pool));
    expect(d.next()).toBeNull();
    expect(d.current).toBe(got[pool.length - 1]);
    expect(d.reshuffle()).not.toBeNull();
    expect(d.seen.size).toBe(1);
  });
  it('이전으로 갔다가 다음을 누르면 같은 문제로 돌아온다', () => {
    const d = new Deck();
    const a = d.start(['a', 'b', 'c']);
    const b = d.next();
    expect(d.back()).toBe(a);
    expect(d.canGoBack).toBe(false);
    expect(d.next()).toBe(b);
  });
  it('범위에서 빠진 문제는 이어가지 않는다', () => {
    const d = new Deck();
    expect(d.start(['a', 'b'], 'b')).toBe('b');
    expect(d.start(['c'], 'b')).toBe('c');
  });
  it('새 문제가 떨어지면 이번 판에 답한 문제와 방금 본 문제를 빼고 채운다', () => {
    const d = new Deck(new Set(['x', 'a', 'b']));
    d.start(['a', 'b', 'c', 'd']);
    d.next();
    expect(d.next()).toBeNull();
    const last = d.current!;
    const answered = last === 'c' ? 'd' : 'c';
    const more = [d.refill([answered]), d.next()];
    expect(more.sort()).toEqual(['a', 'b']);
    expect(d.seen.has('x')).toBe(true);
  });
  it('다시 섞기는 다른 유형의 기록을 지우지 않는다', () => {
    const d = new Deck(new Set(['x', 'a']));
    d.start(['a']);
    d.reshuffle();
    expect([...d.seen].sort()).toEqual(['a', 'x']);
  });
});
