import words from './ieomalhagi.json';
import { Deck, SCORE_COUNTS } from './deck';
import { showReceipt } from './receipt';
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
  scoreMode: raw.scoreMode === true,
  scoreCount: SCORE_COUNTS.includes(raw.scoreCount as number) ? (raw.scoreCount as number) : SCORE_COUNTS[0],
  categories: CATEGORIES.filter((c) => Array.isArray(raw.categories) && raw.categories.includes(c)),
};
// 처음 왔거나 고른 유형이 없으면 바로 시작할 수 있게 모두 켠다.
if (!settings.categories.length) settings.categories = [...CATEGORIES];
const savedSeen = load(SEEN_KEY);
const deck = new Deck(new Set(Array.isArray(savedSeen) ? savedSeen.filter((w) => w in ANSWERS) : []));
const pool = () => settings.categories.flatMap((c) => Object.keys(WORDS[c]));
/** 점수 모드 한 판의 문제 수 */
const roundSize = () => settings.scoreCount || pool().length;

// ---------- 시작 화면 ----------
$('categories').innerHTML = `<div class="chips">${CATEGORIES.map(
  (c) => `<label class="chip"><input type="checkbox" value="${c}" /><span>${c}</span></label>`,
).join('')}</div>`;
const chips = [...document.querySelectorAll<HTMLInputElement>('#categories input')];
const radios = [...document.querySelectorAll<HTMLInputElement>('input[name=mode]')];
$('score-counts').innerHTML = SCORE_COUNTS.map(
  (n) => `<label class="chip"><input type="radio" name="score-count" value="${n}" /><span>${n ? `${n}문제` : '전부'}</span></label>`,
).join('');
const scoreRadios = [...document.querySelectorAll<HTMLInputElement>('input[name=score-count]')];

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
  input('score-mode').checked = settings.scoreMode;
  $('score-counts').hidden = !settings.scoreMode;
  scoreRadios.forEach((r) => (r.checked = Number(r.value) === settings.scoreCount));
  const count = pool().length;
  button('start').classList.toggle('blocked', !count);
  button('start').innerHTML = count
    ? settings.scoreMode
      ? `${roundSize()}문제 도전 시작`
      : `${count}문제로 시작`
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
input('score-mode').addEventListener('change', () => {
  settings.scoreMode = input('score-mode').checked;
  renderHome();
});
scoreRadios.forEach((r) =>
  r.addEventListener('change', () => {
    settings.scoreCount = Number(r.value);
    renderHome();
  }),
);

// ---------- 게임 화면 ----------
let phase: Phase = 'question';
let phaseAt = 0;
let count = 3;
let tick: number | undefined;
/** 점수 모드에서 이번 판에 답한 앞말과 성공 여부 */
const results = new Map<string, boolean>();
/** `그만하기`를 누른 때의 단계. 이어서 할 때 이 단계로 돌아간다. */
let stoppedAt: Phase | null = null;

function setPhase(next: Phase) {
  clearInterval(tick);
  phase = next;
  phaseAt = performance.now();
  renderGame();
}

function renderGame() {
  const word = deck.current ?? '';
  const nohost = settings.mode === 'nohost';
  const { scoreMode } = settings;
  const scoreDone = scoreMode && phase === 'done';
  // 사회자는 정답을 보지 않고도 바로 판정할 수 있다.
  const judging = scoreMode && (phase === 'question' || phase === 'reveal');
  $('game').dataset.phase = scoreDone ? 'result' : phase;
  $('question').hidden = $('signal').hidden = scoreDone;
  $('printer').hidden = !scoreDone;
  if (scoreDone) {
    showReceipt({
      rows: [...results].map(([w, success]) => ({ text: `${w} → ${ANSWERS[w][0]}`, success })),
      perfect: stoppedAt === null && [...results.values()].every(Boolean),
      game: '이어말하기 게임',
      url: 'manjangilchi.pages.dev/ieomalhagi',
    });
  }
  $('progress').hidden = !scoreMode || phase === 'done';
  const order = [...results.keys()].indexOf(word);
  $('progress').textContent = `${order < 0 ? results.size + 1 : order + 1} / ${roundSize()}`;
  $('category').textContent = phase === 'done' || phase === 'ready' ? '' : categoryOf(word);
  $('question').textContent =
    phase === 'done' ? '준비한 문제를 다 풀었어요!' : phase === 'ready' ? (results.size ? '다음은 누구?' : '누구부터 할까요?') : word;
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
    done: scoreDone ? '한 판 더' : '다시 섞기',
  }[phase];
  button('primary').hidden = judging;
  $('verdict').hidden = !judging;
  button('peek').hidden = !(judging && phase === 'question');
  button('to-home').hidden = button('share').hidden = !scoreDone;
  button('exit').textContent = scoreMode && !scoreDone ? '그만하기' : '← 설정';
  // 준비 화면에서도 방금 누른 결과를 고치러 돌아갈 수 있다.
  button('back').hidden = phase === 'counting' || (phase === 'done' && !scoreMode) || (phase === 'ready' && !results.size);
  button('back').disabled = !scoreDone && !deck.canGoBack;
  button('back').textContent = stoppedAt ? '이어서 하기' : '이전 문제';
  button('skip').hidden = phase !== 'question';
  // 답하지 않은 문제가 지금 문제뿐이면 바꿀 문제가 없다.
  button('skip').disabled = scoreMode && pool().length - results.size <= 1;
  button('sound').hidden = !nohost || scoreDone;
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

/** 점수 모드는 새 문제가 없어도 전에 나온 문제로 채워 한 판을 시작한다. */
function startRound() {
  results.clear();
  stoppedAt = null;
  const word = deck.start(pool()) ?? (settings.scoreMode ? deck.refill([]) : null);
  if (word !== null && settings.mode === 'nohost') presentReady();
  else present(word);
}
function presentReady() {
  save(SEEN_KEY, [...deck.seen]);
  setPhase('ready');
}

function judge(success: boolean) {
  if (tappedTooSoon() || deck.current === null) return;
  results.set(deck.current, success);
  if (results.size >= roundSize()) return setPhase('done');
  const word = deck.nextUnanswered(results);
  // 판정하자마자 3초를 세면 다음 사람이 준비할 틈이 없어서 준비 화면을 먼저 보여준다.
  if (word !== null && settings.mode === 'nohost') presentReady();
  else present(word);
}

/** 점수 모드 도중에 멈추고 지금까지의 결과를 보여준다. 답한 문제가 없으면 false. */
function stopRound() {
  if (!settings.scoreMode || phase === 'done' || !results.size) return false;
  stoppedAt = phase === 'counting' ? 'ready' : phase;
  setPhase('done');
  return true;
}

/** 연타로 정답이 바로 나오거나 문제가 넘어가는 것을 막는다. */
const tappedTooSoon = () => performance.now() - phaseAt < TAP_GUARD_MS;

button('primary').addEventListener('click', () => {
  if (tappedTooSoon()) return;
  if (phase === 'ready') startCountdown();
  else if (phase === 'question' || phase === 'counting') setPhase('reveal');
  else if (phase === 'done' && settings.scoreMode) startRound();
  else present(phase === 'done' ? deck.reshuffle() : deck.next());
});
button('back').addEventListener('click', () => {
  if (stoppedAt) {
    const at = stoppedAt;
    stoppedAt = null;
    return setPhase(at);
  }
  // 결과 화면에서는 마지막 문제로 돌아가 결과를 고칠 수 있다.
  if (phase !== 'done') deck.back();
  setPhase('reveal');
});
button('peek').addEventListener('click', () => {
  if (!tappedTooSoon()) setPhase('reveal');
});
button('success').addEventListener('click', () => judge(true));
button('fail').addEventListener('click', () => judge(false));
button('to-home').addEventListener('click', () => history.back());
button('skip').addEventListener('click', () => {
  if (!tappedTooSoon()) present(settings.scoreMode ? deck.nextUnanswered(results) : deck.next());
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
  if (!e.repeat && !button('primary').hidden) button('primary').click();
});
document.addEventListener('visibilitychange', () => {
  if ($('game').hidden) return;
  if (!document.hidden) void keepAwake();
  else if (phase === 'counting') setPhase('ready');
});

// ---------- 화면 전환 (휴대폰 뒤로 가기는 설정 화면으로) ----------
function showGame() {
  $('home').hidden = true;
  $('game').hidden = false;
  startRound();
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
button('exit').addEventListener('click', () => {
  if (!stopRound()) history.back();
});
addEventListener('popstate', (e) => {
  if (e.state === 'game') {
    if (pool().length) showGame();
  } else if (!$('game').hidden) {
    // 점수 모드 도중에 뒤로 가기를 누르면 점수가 사라지지 않게 결과부터 보여준다.
    if (stopRound()) history.pushState('game', '');
    else showHome();
  }
});

if (history.state === 'game') history.replaceState(null, '');
renderHome();
