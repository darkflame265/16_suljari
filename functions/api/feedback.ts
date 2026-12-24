/**
 * 건의하기 전송. 받는 주소와 키는 저장소에 두지 않고 Cloudflare Pages 환경 변수로만 넣는다.
 * 로컬에서는 `.dev.vars`에 적는다.
 */
import { MAX_MESSAGE, parseFeedback } from '../../src/feedback-form';

interface Env {
  /** 받는 메일 주소. Resend에 도메인을 등록하지 않으면 Resend 가입 메일과 같아야 한다. */
  FEEDBACK_TO?: string;
  RESEND_API_KEY?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
}
interface Context {
  request: Request;
  env: Env;
}

const TIMEOUT_MS = 8_000;
const MAX_BODY = MAX_MESSAGE * 12 + 5_000;

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

const isReady = (env: Env) =>
  Boolean(env.FEEDBACK_TO && env.RESEND_API_KEY && env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY);

/** 화면에서 봇 확인을 띄울 때 쓰는 공개 키를 알려준다. */
export const onRequestGet = ({ env }: Context) =>
  isReady(env) ? json({ siteKey: env.TURNSTILE_SITE_KEY }) : json({ error: 'not-ready' }, 503);

export async function onRequestPost({ request, env }: Context) {
  if (!isReady(env)) return json({ error: 'not-ready' }, 503);

  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY) return json({ error: 'invalid' }, 413);
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'invalid' }, 400);
  }
  const feedback = parseFeedback(body);
  if (!feedback) return json({ error: 'invalid' }, 400);

  try {
    if (!(await isHuman(feedback.token, request, env))) return json({ error: 'bot' }, 403);
    const sent = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: '술자리 게임 건의 <onboarding@resend.dev>',
        to: [env.FEEDBACK_TO],
        subject: `[술자리 게임] ${feedback.type}`,
        text: [
          `유형: ${feedback.type}`,
          `게임: ${feedback.game || '선택 안 함'}`,
          `답장 받을 이메일: ${feedback.email || '없음'}`,
          '',
          feedback.message,
        ].join('\n'),
        ...(feedback.email && { reply_to: feedback.email }),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (sent.ok) return json({ ok: true });
    console.error('Resend', sent.status, await sent.text());
  } catch (e) {
    console.error('feedback', e);
  }
  return json({ error: 'send-failed' }, 502);
}

async function isHuman(token: string, request: Request, env: Env) {
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      secret: env.TURNSTILE_SECRET_KEY,
      response: token,
      remoteip: request.headers.get('CF-Connecting-IP') ?? undefined,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const result = (await res.json()) as { success?: boolean };
  return result.success === true;
}
