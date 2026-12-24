export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 12;

export interface Round {
  players: number;
  word: string;
  /** 바보 라이어가 보는 단어. 보통 라이어면 null */
  decoy: string | null;
  /** 라이어와 첫 번째로 설명할 사람. 1번부터 센다. */
  liar: number;
  first: number;
}

/** `topic`은 제시어가 들어 있는 주제의 단어들. 바보 라이어의 단어도 여기서 뽑는다. */
export function newRound(word: string, topic: string[], players: number, fool: boolean, random = Math.random): Round {
  const pick = (n: number) => Math.floor(random() * n);
  const others = topic.filter((w) => w !== word);
  return {
    players,
    word,
    decoy: fool ? others[pick(others.length)] : null,
    liar: pick(players) + 1,
    first: pick(players) + 1,
  };
}

/** 이 사람의 화면에 보일 글자 */
export const secretFor = (round: Round, player: number) =>
  player === round.liar ? (round.decoy ?? '당신은 라이어') : round.word;
