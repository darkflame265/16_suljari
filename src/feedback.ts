/** 건의하기 화면. 보내기에 실패해도 쓴 내용은 그대로 남긴다. */
import { $, button, input } from './browser';
import { GAMES, MAX_EMAIL, MAX_MESSAGE, TYPES } from './feedback-form';

interface Turnstile {
  render(el: HTMLElement, options: Record<string, unknown>): string;
  reset(id: string): void;
}
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

const TIMEOUT_MS = 20_000;
const PLACEHOLDERS: Record<string, string> = {
  '문제 추천': '예: 한국의 라면',
  '문제 오류': '어떤 문제가 어떻게 이상한지 적어주세요',
  '버그 신고': '무엇을 하다가 어떻게 됐는지, 쓰는 휴대폰 기종도 적어주시면 좋아요',
  기타: '하고 싶은 말을 자유롭게 적어주세요',
};

const form = $<HTMLFormElement>('form');
const message = $<HTMLTextAreaElement>('message');
const chips = (name: string, values: string[], required: boolean) =>
  values
    .map(
      (v) =>
        `<label class="chip"><input type="radio" name="${name}" value="${v}"${required ? ' required' : ''} /><span>${v}</span></label>`,
    )
    .join('');
$('types').innerHTML = chips('type', TYPES, true);
$('games').innerHTML = chips('game', GAMES, false);
input('email').maxLength = MAX_EMAIL;
message.maxLength = MAX_MESSAGE;

const picked = (name: string) => form.querySelector<HTMLInputElement>(`input[name=${name}]:checked`)?.value ?? '';
/** 게임에서 들어왔으면 그 게임을 미리 골라둔다. */
const from = new URLSearchParams(location.search).get('game');
form.querySelectorAll<HTMLInputElement>('input[name=game]').forEach((r) => (r.checked = r.value === from));

function renderForm() {
  message.placeholder = PLACEHOLDERS[picked('type')] ?? '유형을 먼저 골라주세요';
  $('length').textContent = `${message.value.length} / ${MAX_MESSAGE}`;
}
form.addEventListener('input', renderForm);
renderForm();

// ---------- 봇 확인 (대부분 화면에 보이지 않고 끝난다) ----------
let widget: string | null = null;
let token = '';
let sending = false;
let setup: Promise<void> | null = null;
let onToken: ((ok: boolean) => void) | null = null;

function gotToken(value: string) {
  token = value;
  onToken?.(value !== '');
}

async function setupTurnstile() {
  const res = await fetch('/api/feedback', { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error('not-ready');
  const { siteKey } = (await res.json()) as { siteKey: string };
  if (!window.turnstile)
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('turnstile'));
      document.head.append(script);
    });
  widget = window.turnstile!.render($('bot-check'), {
    sitekey: siteKey,
    theme: 'dark',
    size: 'flexible',
    language: 'ko',
    appearance: 'interaction-only',
    callback: gotToken,
    'expired-callback': () => (token = ''),
    'error-callback': () => {
      gotToken('');
      return true;
    },
  });
}
/** 불러오지 못했으면 다음에 다시 시도한다. */
const prepare = () =>
  (setup ??= setupTurnstile().catch((e) => {
    setup = null;
    throw e;
  }));
prepare().catch(() => {});

async function getToken() {
  await prepare();
  if (token) return token;
  // 직접 눌러야 하는 확인이 뜰 수 있어서 시간제한 없이 기다린다.
  const ok = await new Promise<boolean>((resolve) => (onToken = resolve));
  onToken = null;
  if (!ok) throw new Error('turnstile');
  return token;
}
function resetToken() {
  token = '';
  if (widget !== null) window.turnstile?.reset(widget);
}

// ---------- 보내기 ----------
function setSending(on: boolean) {
  sending = on;
  button('send').disabled = on;
  button('send').textContent = on ? '보내는 중…' : '보내기';
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (sending) return;
  $('error').textContent = '';
  if (!message.value.trim()) {
    $('error').textContent = '내용을 적어주세요.';
    return message.focus();
  }
  setSending(true);
  try {
    const body = JSON.stringify({
      type: picked('type'),
      game: picked('game'),
      message: message.value,
      email: input('email').value,
      token: await getToken(),
    });
    const res = await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(String(res.status));
    message.value = '';
    renderForm();
    form.hidden = true;
    $('done').hidden = false;
    $('done').focus();
  } catch {
    $('error').textContent = '보내지 못했어요. 쓴 내용은 그대로 있으니 잠시 후 다시 눌러주세요.';
  } finally {
    // 봇 확인 결과는 한 번만 쓸 수 있다.
    resetToken();
    setSending(false);
  }
});
button('more').addEventListener('click', () => {
  $('done').hidden = true;
  form.hidden = false;
  message.focus();
});
