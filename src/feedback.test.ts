import { afterEach, describe, expect, it, vi } from 'vitest';
import { onRequestGet, onRequestPost } from '../functions/api/feedback';
import { MAX_MESSAGE, parseFeedback } from './feedback-form';

const valid = { type: '문제 추천', game: '만장일치', message: ' 한국의 라면 ', email: '', token: 't' };
const env = {
  FEEDBACK_TO: 'me@example.com',
  RESEND_API_KEY: 'resend',
  TURNSTILE_SITE_KEY: 'site',
  TURNSTILE_SECRET_KEY: 'secret',
};
const post = (body: unknown, vars: object = env) =>
  onRequestPost({
    request: new Request('https://example.com/api/feedback', { method: 'POST', body: JSON.stringify(body) }),
    env: vars,
  });
/** 봇 확인과 메일 발송의 응답을 정하고, 나간 요청을 볼 수 있게 한다. */
const mockFetch = (human: boolean, mailStatus = 200) => {
  const mock = vi.fn(async (url: string, _init: RequestInit) =>
    url.includes('siteverify') ? Response.json({ success: human }) : Response.json({}, { status: mailStatus }),
  );
  vi.stubGlobal('fetch', mock);
  return mock;
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('건의 내용 확인', () => {
  it('앞뒤 공백을 지우고, 게임과 이메일은 비워도 된다', () => {
    expect(parseFeedback({ ...valid, game: '' })).toMatchObject({ message: '한국의 라면', game: '', email: '' });
  });
  it.each([
    ['없는 유형', { type: '광고' }],
    ['없는 게임', { game: '포커' }],
    ['빈 내용', { message: '  \n ' }],
    ['너무 긴 내용', { message: '가'.repeat(MAX_MESSAGE + 1) }],
    ['잘못된 이메일', { email: 'abc' }],
    ['여러 이메일', { email: 'a@b.com,c@d.com' }],
    ['봇 확인 없음', { token: '' }],
  ])('%s은(는) 받지 않는다', (_, change) => {
    expect(parseFeedback({ ...valid, ...change })).toBeNull();
  });
});

describe('건의 전송', () => {
  it('메일로 보내고, 이메일을 적었으면 바로 답장할 수 있게 한다', async () => {
    const mock = mockFetch(true);
    expect((await post({ ...valid, email: 'you@example.com' })).status).toBe(200);
    const mail = JSON.parse(mock.mock.calls[1][1].body as string);
    expect(mail).toMatchObject({ to: ['me@example.com'], subject: '[술자리 게임] 문제 추천', reply_to: 'you@example.com' });
    expect(mail.text).toContain('한국의 라면');
  });
  it('봇이면 메일을 보내지 않는다', async () => {
    const mock = mockFetch(false);
    expect((await post(valid)).status).toBe(403);
    expect(mock).toHaveBeenCalledTimes(1);
  });
  it('메일 발송이 실패하면 성공으로 알리지 않는다', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockFetch(true, 500);
    expect((await post(valid)).status).toBe(502);
  });
  it('키가 빠져 있으면 받지 않고, 비밀 값을 알려주지 않는다', async () => {
    expect((await post(valid, {})).status).toBe(503);
    const res = onRequestGet({ request: new Request('https://example.com'), env });
    expect(await res.json()).toEqual({ siteKey: 'site' });
  });
});
