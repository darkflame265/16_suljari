import {
  BET_COUNTS,
  CATEGORY_GROUPS,
  Deck,
  GENERAL,
  QUESTIONS,
  categoryOf,
  modeDefaults,
  poolOf,
  restoreSettings,
  toggleCategory,
} from './game';
import type { Category, Mode } from './game';
import { $, allowSleep, beep as playBeep, button, input, keepAwake, load, pop, save } from './browser';

type Phase = 'question' | 'counting' | 'reveal' | 'done';

const THINK_MS = 5_000;
const TAP_GUARD_MS = 400;

// 유형 구성이 바뀌면 키를 올린다. 그대로 두면 예전 방문자에게 새 유형이 꺼진 채로 보인다.
const SETTINGS_KEY = 'settings-v2';
const settings = restoreSettings(load(SETTINGS_KEY));
const savedSeen = load('seen');
const deck = new Deck(new Set(Array.isArray(savedSeen) ? savedSeen : []));
const savedCurrent = load('current');
let resume: string | null = typeof savedCurrent === 'string' ? savedCurrent : null;

// ---------- 시작 화면 ----------
const chip = (c: Category) =>
  `<label class="chip"><input type="checkbox" value="${c}" /><span>${c}</span></label>`;
$('categories').innerHTML = CATEGORY_GROUPS.map(
  ({ name, help, categories }) =>
    `<div role="group" aria-label="${name}"><h2>${name}<small>${help}</small></h2><div class="chips">${categories.map(chip).join('')}</div></div>`,
).join('');
const chips = [...document.querySelectorAll<HTMLInputElement>('#categories input')];
const radios = [...document.querySelectorAll<HTMLInputElement>('input[name=mode]')];
$('bet-counts').innerHTML = BET_COUNTS.map(
  (n) => `<label class="chip"><input type="radio" name="bet-count" value="${n}" /><span>${n ? `${n}문제` : '전부'}</span></label>`,
).join('');
const betRadios = [...document.querySelectorAll<HTMLInputElement>('input[name=bet-count]')];

/** 내기 모드 한 판의 문제 수 */
const roundSize = () => settings.betCount || poolOf(settings.categories).length;

function renderHome() {
  save(SETTINGS_KEY, settings);
  const has = (c: Category) => settings.categories.includes(c);
  radios.forEach((r) => (r.checked = r.value === settings.mode));
  chips.forEach((c) => (c.checked = has(c.value as Category)));
  const on = GENERAL.filter(has).length;
  input('all').checked = on === GENERAL.length;
  input('all').indeterminate = on > 0 && on < GENERAL.length;
  input('countdown').checked = settings.countdown;
  input('auto-count').checked = settings.autoCount;
  input('auto-count').disabled = !settings.countdown;
  $('auto-count-help').textContent = settings.countdown
    ? '문제가 나오고 5초 뒤 저절로 세기 시작해요'
    : '카운트다운을 켜야 쓸 수 있어요';
  input('bet').checked = settings.bet;
  $('bet-counts').hidden = !settings.bet;
  betRadios.forEach((r) => (r.checked = Number(r.value) === settings.betCount));
  const count = poolOf(settings.categories).length;
  button('start').classList.toggle('blocked', !count);
  button('start').innerHTML = count
    ? settings.bet
      ? `${roundSize()}문제 내기 시작`
      : `${count}문제로 시작`
    : '아직 시작할 수 없어요<small>문제 유형을 1개 이상 골라주세요</small>';
}

radios.forEach((r) =>
  r.addEventListener('change', () => {
    Object.assign(settings, modeDefaults(r.value as Mode));
    renderHome();
  }),
);
chips.forEach((c) =>
  c.addEventListener('change', () => {
    settings.categories = toggleCategory(settings.categories, c.value as Category, c.checked);
    renderHome();
  }),
);
input('all').addEventListener('change', () => {
  settings.categories = input('all').checked ? [...GENERAL] : [];
  renderHome();
});
input('countdown').addEventListener('change', () => {
  settings.countdown = input('countdown').checked;
  if (!settings.countdown) settings.autoCount = false;
  renderHome();
});
input('auto-count').addEventListener('change', () => {
  settings.autoCount = input('auto-count').checked;
  renderHome();
});
input('bet').addEventListener('change', () => {
  settings.bet = input('bet').checked;
  renderHome();
});
betRadios.forEach((r) =>
  r.addEventListener('change', () => {
    settings.betCount = Number(r.value);
    renderHome();
  }),
);

// ---------- 게임 화면 ----------
let phase: Phase = 'question';
let count = 3;
let phaseAt = 0;
/** 내기 모드에서 이번 판에 답한 문제와 성공 여부 */
const results = new Map<string, boolean>();
/** `그만하기`를 누른 때의 단계. 이어서 할 때 이 단계로 돌아간다. */
let stoppedAt: Phase | null = null;
let tick: number | undefined;
let autoTimer: number | undefined;

function stopTimers() {
  clearInterval(tick);
  stopAuto();
}
function stopAuto() {
  clearTimeout(autoTimer);
  autoTimer = undefined;
  $('auto-bar').hidden = true;
}

/** 생각할 시간을 준 뒤 카운트다운을 시작한다. 다음 문제로는 사람이 직접 넘긴다. */
function startAuto() {
  stopAuto();
  const bar = $('auto-bar');
  bar.querySelector('p')!.textContent = '곧 카운트다운을 시작해요. 화면을 누르면 멈춰요.';
  bar.style.setProperty('--auto-ms', `${THINK_MS}ms`);
  void bar.offsetWidth; // 숨긴 상태를 반영해야 막대가 처음부터 다시 줄어든다.
  bar.hidden = false;
  autoTimer = window.setTimeout(startCountdown, THINK_MS);
}

function setPhase(next: Phase) {
  phase = next;
  phaseAt = performance.now();
  renderGame();
}

/** 내기 결과를 계산서로 보여준다. 한 판을 끝까지 하고 모두 성공했을 때만 도장을 찍는다. */
function renderReceipt() {
  const wins = [...results.values()].filter(Boolean).length;
  $('score').textContent = `${wins} / ${results.size}`;
  const perfect = stoppedAt === null && wins === results.size;
  $('stamp').hidden = !perfect;
  $('score-label').hidden = perfect;
  $('receipt-list').replaceChildren(
    ...[...results].map(([q, success]) => {
      const li = document.createElement('li');
      const name = document.createElement('span');
      const mark = document.createElement('b');
      name.textContent = q;
      mark.textContent = success ? 'O' : 'X';
      mark.className = success ? 'win' : 'lose';
      mark.setAttribute('aria-label', success ? '성공' : '실패');
      mark.setAttribute('role', 'img');
      li.append(name, mark);
      return li;
    }),
  );
  $('receipt-list').scrollTop = 0;
  markMore();
}

/** 계산서 목록에 아래로 더 볼 내용이 있는지 표시한다. */
function markMore() {
  const list = $('receipt-list');
  list.classList.toggle('more', list.scrollHeight - list.scrollTop - list.clientHeight > 4);
}
$('receipt-list').addEventListener('scroll', markMore, { passive: true });
addEventListener('resize', markMore);

function renderGame() {
  const q = deck.current ?? '';
  const { bet } = settings;
  const betDone = bet && phase === 'done';
  // 카운트다운이 없으면 답을 외친 때를 알 수 없어서 처음부터 결과를 고르게 한다.
  const judging = bet && (phase === 'reveal' || (phase === 'question' && !settings.countdown));
  $('game').dataset.phase = betDone ? 'result' : phase;
  $('question').hidden = $('signal').hidden = betDone;
  $('receipt').hidden = !betDone;
  if (betDone) renderReceipt();
  $('question').textContent = phase === 'done' ? '준비한 문제를 다 풀었어요!' : q;
  $('progress').hidden = !bet || phase === 'done';
  const order = [...results.keys()].indexOf(q);
  $('progress').textContent = `${order < 0 ? results.size + 1 : order + 1} / ${roundSize()}`;
  $('category').textContent = phase === 'done' ? '' : (categoryOf(q) ?? '');
  $('signal').textContent = {
    question: settings.countdown
      ? '마음속으로 답을 정하세요'
      : settings.mode === 'host'
        ? '문제를 읽고 하나, 둘, 셋을 외쳐주세요'
        : '다 같이 하나, 둘, 셋!',
    counting: String(count),
    reveal: '동시에 말하기!',
    done: '다시 섞으면 처음부터 할 수 있어요',
  }[phase];
  button('primary').textContent = {
    question: settings.countdown ? '카운트다운 시작' : '다음 문제',
    counting: '취소',
    reveal: '다음 문제',
    done: betDone ? '한 판 더' : '다시 섞기',
  }[phase];
  button('primary').hidden = judging;
  $('verdict').hidden = !judging;
  button('to-home').hidden = !betDone;
  button('back').hidden = phase === 'counting' || (phase === 'done' && !bet);
  button('back').disabled = !betDone && !deck.canGoBack;
  button('back').textContent = stoppedAt ? '이어서 하기' : '이전 문제';
  button('exit').textContent = bet && !betDone ? '그만하기' : '← 설정';
  button('skip').hidden = phase !== 'question' || !(settings.countdown || bet);
  // 답하지 않은 문제가 지금 문제뿐이면 바꿀 문제가 없다.
  button('skip').disabled = bet && poolOf(settings.categories).length - results.size <= 1;
  button('again').hidden = phase !== 'reveal';
  button('sound').hidden = !settings.countdown;
  button('sound').textContent = settings.sound ? '소리 켜짐' : '소리 꺼짐';
  button('sound').setAttribute('aria-pressed', String(settings.sound));
}

function remember() {
  save('seen', [...deck.seen]);
  save('current', phase === 'question' ? deck.current : null);
}

/** 새 문제를 보여주고, 설정에 따라 카운트다운을 예약한다. */
function presentQuestion(hasQuestion: boolean) {
  setPhase(hasQuestion ? 'question' : 'done');
  remember();
  if (hasQuestion && settings.autoCount) startAuto();
}

function nextQuestion() {
  stopTimers();
  let q = deck.next();
  // 되돌아가 결과를 고친 뒤에는 이미 답한 문제를 건너뛴다.
  while (q !== null && results.has(q)) q = deck.next();
  if (q === null && settings.bet) q = deck.refill(results.keys());
  presentQuestion(q !== null);
}

/** 내기 모드는 새 문제가 없어도 전에 나온 문제로 채워 한 판을 시작한다. */
function startRound(from: string | null = null) {
  results.clear();
  stoppedAt = null;
  const q = deck.start(poolOf(settings.categories), from) ?? (settings.bet ? deck.refill([]) : null);
  presentQuestion(q !== null);
}

function judge(success: boolean) {
  if (tappedTooSoon() || deck.current === null) return;
  results.set(deck.current, success);
  if (results.size < roundSize()) return nextQuestion();
  stopTimers();
  setPhase('done');
  remember();
}

/** 내기 도중에 멈추고 지금까지의 결과를 보여준다. 답한 문제가 없으면 false. */
function stopRound() {
  if (!settings.bet || phase === 'done' || !results.size) return false;
  stopTimers();
  stoppedAt = phase === 'counting' ? 'question' : phase;
  setPhase('done');
  return true;
}
function resumeRound(at: Phase) {
  stoppedAt = null;
  if (at === 'question') presentQuestion(true);
  else setPhase(at);
}

function startCountdown() {
  stopTimers();
  count = 3;
  setPhase('counting');
  pop($('signal'), 1.5);
  beep(440);
  tick = window.setInterval(() => {
    count--;
    if (count > 0) {
      renderGame();
      pop($('signal'), 1.5);
      beep(440);
      return;
    }
    clearInterval(tick);
    setPhase('reveal');
    beep(880, 0.4);
    remember();
  }, 1000);
}

function cancelCountdown() {
  stopTimers();
  setPhase('question');
}

/** 연타 때문에 카운트다운이 바로 취소되거나 문제를 못 보고 넘어가는 것을 막는다. */
const tappedTooSoon = () => performance.now() - phaseAt < TAP_GUARD_MS;

button('primary').addEventListener('click', () => {
  if (tappedTooSoon()) return;
  if (phase === 'counting') cancelCountdown();
  else if (phase === 'done' && settings.bet) startRound();
  else if (phase === 'done') {
    presentQuestion(deck.reshuffle() !== null);
  } else if (phase === 'question' && settings.countdown) startCountdown();
  else nextQuestion();
});
button('back').addEventListener('click', () => {
  if (stoppedAt) return resumeRound(stoppedAt);
  stopTimers();
  // 결과 화면에서는 마지막 문제로 돌아가 결과를 고칠 수 있다.
  if (phase !== 'done') deck.back();
  const answered = deck.current !== null && results.has(deck.current);
  setPhase(answered && settings.countdown ? 'reveal' : 'question');
  remember();
});
button('skip').addEventListener('click', () => {
  if (!tappedTooSoon()) nextQuestion();
});
button('success').addEventListener('click', () => judge(true));
button('fail').addEventListener('click', () => judge(false));
button('to-home').addEventListener('click', () => history.back());
button('again').addEventListener('click', startCountdown);
button('sound').addEventListener('click', () => {
  settings.sound = !settings.sound;
  save(SETTINGS_KEY, settings);
  renderGame();
  beep(660);
});
$('game').addEventListener('pointerdown', (e) => {
  if (!(e.target as Element).closest('button')) stopAuto();
});
document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || $('game').hidden || (e.target as Element).closest('button')) return;
  e.preventDefault();
  if (!e.repeat && !button('primary').hidden) button('primary').click();
});

// ---------- 화면 전환 (휴대폰 뒤로 가기는 설정 화면으로) ----------
function showGame() {
  $('home').hidden = true;
  $('game').hidden = false;
  startRound(resume);
  scrollTo(0, 0);
  void keepAwake();
}
function showHome() {
  stopTimers();
  // 답을 이미 외친 문제는 이어가지 않는다.
  const at = stoppedAt ?? phase;
  const unanswered = (at === 'question' || at === 'counting') && !results.has(deck.current ?? '');
  resume = unanswered ? deck.current : null;
  $('game').hidden = true;
  $('home').hidden = false;
  allowSleep();
  renderHome();
}
button('start').addEventListener('click', () => {
  if (!poolOf(settings.categories).length) {
    // 막혀 있을 때 누르면 골라야 할 곳으로 데려간다.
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
    if (poolOf(settings.categories).length) showGame();
  } else if (!$('game').hidden) {
    // 내기 도중에 뒤로 가기를 누르면 점수가 사라지지 않게 결과부터 보여준다.
    if (stopRound()) history.pushState('game', '');
    else showHome();
  }
});

// ---------- 화면을 벗어났을 때, 소리 ----------
document.addEventListener('visibilitychange', () => {
  if ($('game').hidden) return;
  if (document.hidden) {
    stopAuto();
    if (phase === 'counting') cancelCountdown();
  } else void keepAwake();
});

function beep(freq: number, seconds?: number) {
  if (settings.sound) playBeep(freq, seconds);
}

if (history.state === 'game') history.replaceState(null, '');
// 삭제되거나 바뀐 문제는 기록에서 정리한다.
const known = new Set(Object.values(QUESTIONS).flat());
deck.seen.forEach((q) => known.has(q) || deck.seen.delete(q));
renderHome();
