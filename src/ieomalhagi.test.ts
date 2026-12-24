import { expect, it } from 'vitest';
import words from './ieomalhagi.json';

const entries = Object.values(words).flatMap((list) => Object.entries(list));

it('앞말과 뒷말은 모두 두 글자이고 정답이 1개 이상 있다', () => {
  const bad = entries.filter(([word, answers]) => !answers.length || [word, ...answers].some((w) => !/^[가-힣]{2}$/.test(w)));
  expect(bad).toEqual([]);
});
it('앞말은 유형이 달라도 겹치지 않고, 정답도 중복이 없다', () => {
  expect(new Set(entries.map(([word]) => word)).size).toBe(entries.length);
  for (const [, answers] of entries) expect(new Set(answers).size).toBe(answers.length);
});
