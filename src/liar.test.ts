import { expect, it } from 'vitest';
import words from './liar.json';
import { newRound, secretFor } from './liar-round';

const all = Object.values(words).flat();
const seen = (round: ReturnType<typeof newRound>) =>
  Array.from({ length: round.players }, (_, i) => secretFor(round, i + 1));

it('주제마다 제시어가 20개 이상이고, 주제가 달라도 겹치지 않는다', () => {
  for (const list of Object.values(words)) expect(list.length).toBeGreaterThanOrEqual(20);
  expect(new Set(all).size).toBe(all.length);
  expect(all.filter((w) => w !== w.trim() || !w)).toEqual([]);
});
it('라이어 한 명만 제시어를 보지 못한다', () => {
  for (let i = 0; i < 200; i++) {
    const round = newRound('치킨', words.음식, 5, false);
    expect(seen(round).filter((w) => w === '치킨')).toHaveLength(4);
    expect(secretFor(round, round.liar)).toBe('당신은 라이어');
    expect(round.first).toBeGreaterThanOrEqual(1);
    expect(round.first).toBeLessThanOrEqual(5);
  }
});
it('바보 라이어는 같은 주제의 다른 단어를 본다', () => {
  for (let i = 0; i < 200; i++) {
    const round = newRound('치킨', words.음식, 3, true);
    const other = secretFor(round, round.liar);
    expect(other).not.toBe('치킨');
    expect(words.음식).toContain(other);
    expect(seen(round).filter((w) => w === '치킨')).toHaveLength(2);
  }
});
it('누구나 라이어가 될 수 있다', () => {
  const liars = new Set(Array.from({ length: 500 }, () => newRound('치킨', words.음식, 4, false).liar));
  expect([...liars].sort()).toEqual([1, 2, 3, 4]);
});
