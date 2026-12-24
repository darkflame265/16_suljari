import words from './ieomalhagi.json';
import { Deck } from './deck';
import { $, allowSleep, beep, button, input, keepAwake, load, pop, save } from './browser';

/** ready: 사회자 없이 시작하기 전. 제시어를 미리 보여주면 3초가 의미 없어서 숨긴다. */
type Phase = 'ready' | 'question' | 'counting' | 'reveal' | 'done';

const TAP_GUARD_MS = 400;
// 만장일치와 같은 주소를 쓰므로 저장 키가 겹치지 않게 한다.
const SETTINGS_KEY = 'ieo-settings';
const SEEN_KEY = 'ieo-seen';

const CATEGORIES = Object.keys(words);
const WORDS: Record<string, Record<string, string[]>> = words;
const ANSWERS: Record<string, string[]> = Object.assign({}, ...Object.values(WORDS));
const categoryOf = (word: string) => CATEGORIES.find((c) => word in WORDS[c]) ?? '';

const raw = (load(SETTINGS_KEY) ?? {}) as Record<string, unknown>;
const settings = {
  mode: raw.mode === 'nohost' ? 'nohost' : 'host',
  always: raw.always === true,
  sound: raw.sound === true,
  categories: CATEGORIES.filter((c) => Array.isArray(raw.categories) && raw.categories.includes(c)),
};
// 처음 왔거나 고른 유형이 없으면 바로 시작할 수 있게 모두 켠다.
if (!settings.categories.length) settings.categories = [...CATEGORIES];
const savedSeen = load(SEEN_KEY);
const deck = new Deck(new Set(Array.isArray(savedSeen) ? savedSeen.filter((w) => w in ANSWERS) : []));
const pool = () => settings.categories.flatMap((c) => Object.keys(WORDS[c]));

// ---------- 시작 화면 ----------
$('categories').innerHTML = `<div class="chips">${CATEGORIES.map(
  (c) => `<label class="chip"><input type="checkbox" value="${c}" /><span>${c}</span></label>`,
).join('')}</div>`;
const chips = [...document.querySelectorAll<HTMLInputElement>('#categories input')];
const radios = [...document.querySelectorAll<HTMLInputElement>('input[name=mode]')];

function renderHome() {
  save(SETTINGS_KEY, settings);
  const host = settings.mode === 'host';
  const on = settings.categories.length;
  radios.forEach((r) => (r.checked = r.value === settings.mode));
  chips.forEach((c) => (c.checked = settings.categories.includes(c.value)));
  input('all').checked = on === CATEGORIES.length;
  input('all').indeterminate = on > 0 && on < CATEGORIES.length;
  input('always').checked = host && settings.always;
  input('always').disabled = !host;
  $('always-help').textContent = host
    ? '버튼을 누르지 않아도 정답이 보여요'
    : '사회자가 있을 때만 쓸 수 있어요';
  const count = pool().length;
  button('start').classList.toggle('blocked', !count);
  button('start').innerHTML = count
    ? `${count}문제로 시작`
    : '아직 시작할 수 없어요<small>문제 유형을 1개 이상 골라주세요</small>';
}

radios.forEach((r) =>
  r.addEventListener('change', () => {
    settings.mode = r.value;
    renderHome();
  }),
);
chips.forEach((c) =>
  c.addEventListener('change', () => {
    settings.categories = CATEGORIES.filter((x) => chips.some((y) => y.value === x && y.checked));
    renderHome();
  }),
);
input('all').addEventListener('change', () => {
  settings.categories = input('all').checked ? [...CATEGORIES] : [];
  renderHome();
});
input('always').addEventListener('change', () => {
  settings.always = input('always').checked;
  renderHome();
});

// ---------- 게임 화면 ----------
let phase: Phase = 'question';
let phaseAt = 0;
let count = 3;
let tick: number | undefined;

function setPhase(next: Phase) {
  clearInterval(tick);
  phase = next;
  phaseAt = performance.now();
  renderGame();
}

function renderGame() {
  const word = deck.current ?? '';
  const nohost = settings.mode === 'nohost';
  $('game').dataset.phase = phase;
  $('category').textContent = phase === 'done' || phase === 'ready' ? '' : categoryOf(word);
  $('question').textContent =
    phase === 'done' ? '준비한 문제를 다 풀었어요!' : phase === 'ready' ? '누구부터 할까요?' : word;
  $('signal').textContent = {
    ready: '버튼을 누르면 앞말이 나오고 바로 3초를 세요',
    question: '앞말을 외치면서 한 명을 가리키세요',
    counting: String(count),
    reveal: (ANSWERS[word] ?? []).join(', '),
    done: '다시 섞으면 처음부터 할 수 있어요',
  }[phase];
  $('note').hidden = phase !== 'reveal';
  button('primary').textContent = {
    ready: '문제 보기',
    question: '정답 보기',
    counting: '정답 보기',
    reveal: '다음 문제',
    done: '다시 섞기',
  }[phase];
  button('back').hidden = phase !== 'question' && phase !== 'reveal';
  button('back').disabled = !deck.canGoBack;
  button('skip').hidden = phase !== 'question';
  button('sound').hidden = !nohost;
  button('sound').textContent = settings.sound ? '소리 켜짐' : '소리 꺼짐';
  button('sound').setAttribute('aria-pressed', String(settings.sound));
}

function sound(freq: number, seconds?: number) {
  if (settings.sound) beep(freq, seconds);
}

function startCountdown() {
  count = 3;
  setPhase('counting');
  pop($('signal'), 1.5);
  sound(440);
  tick = window.setInterval(() => {
    count--;
    if (count > 0) {
      renderGame();
      pop($('signal'), 1.5);
      sound(440);
    } else {
      setPhase('reveal');
      sound(880, 0.4);
    }
  }, 1000);
}

function present(word: string | null) {
  save(SEEN_KEY, [...deck.seen]);
  if (word === null) setPhase('done');
  else if (settings.mode === 'nohost') startCountdown();
  else setPhase(settings.always ? 'reveal' : 'question');
}

/** 연타로 정답이 바로 나오거나 문제가 넘어가는 것을 막는다. */
const tappedTooSoon = () => performance.now() - phaseAt < TAP_GUARD_MS;

button('primary').addEventListener('click', () => {
  if (tappedTooSoon()) return;
  if (phase === 'ready') startCountdown();
  else if (phase === 'question' || phase === 'counting') setPhase('reveal');
  else present(phase === 'done' ? deck.reshuffle() : deck.next());
});
button('back').addEventListener('click', () => {
  deck.back();
  setPhase('reveal');
});
button('skip').addEventListener('click', () => {
  if (!tappedTooSoon()) present(deck.next());
});
button('sound').addEventListener('click', () => {
  settings.sound = !settings.sound;
  save(SETTINGS_KEY, settings);
  renderGame();
  sound(660);
});
document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || $('game').hidden || (e.target as Element).closest('button')) return;
  e.preventDefault();
  if (!e.repeat) button('primary').click();
});
document.addEventListener('visibilitychange', () => {
  if ($('game').hidden) return;
  if (!document.hidden) void keepAwake();
  else if (phase === 'counting') setPhase('ready');
});

// ---------- 화면 전환 (휴대폰 뒤로 가기는 설정 화면으로) ----------
function showGame() {
  const word = deck.start(pool());
  $('home').hidden = true;
  $('game').hidden = false;
  if (word !== null && settings.mode === 'nohost') {
    save(SEEN_KEY, [...deck.seen]);
    setPhase('ready');
  } else present(word);
  scrollTo(0, 0);
  void keepAwake();
}
function showHome() {
  clearInterval(tick);
  $('game').hidden = true;
  $('home').hidden = false;
  allowSleep();
  renderHome();
}
button('start').addEventListener('click', () => {
  if (!pool().length) {
    const section = $('category-section');
    section.scrollIntoView({ block: 'center' });
    section.classList.remove('attention');
    void section.offsetWidth;
    section.classList.add('attention');
    return;
  }
  history.pushState('game', '');
  showGame();
});
button('exit').addEventListener('click', () => history.back());
addEventListener('popstate', (e) => {
  if (e.state === 'game') {
    if (pool().length) showGame();
  } else if (!$('game').hidden) showHome();
});

if (history.state === 'game') history.replaceState(null, '');
renderHome();
