/** 건의하기 화면과 서버(functions/api/feedback.ts)가 같이 쓰는 입력 규칙 */
export const MAX_MESSAGE = 500;
export const MAX_EMAIL = 200;
export const TYPES = ['문제 추천', '문제 오류', '버그 신고', '기타'];
export const GAMES = ['만장일치', '이어말하기', '라이어 게임'];

export interface Feedback {
  type: string;
  game: string;
  message: string;
  email: string;
  /** 봇 확인(Turnstile) 결과 */
  token: string;
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** 받은 값을 확인해서 정리한다. 하나라도 맞지 않으면 null */
export function parseFeedback(body: unknown): Feedback | null {
  if (typeof body !== 'object' || body === null) return null;
  const data = body as Record<string, unknown>;
  const type = text(data.type);
  const game = text(data.game);
  const message = text(data.message).replace(/\r\n?/g, '\n');
  const email = text(data.email);
  const token = text(data.token);
  if (!TYPES.includes(type) || (game && !GAMES.includes(game))) return null;
  if (!message || message.length > MAX_MESSAGE) return null;
  if (email && (email.length > MAX_EMAIL || !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(email))) return null;
  if (!token || token.length > 2048) return null;
  return { type, game, message, email, token };
}
