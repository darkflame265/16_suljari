import {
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

type Phase = 'question' | 'counting' | 'reveal' | 'done';

const THINK_MS = 5_000;
const AUTO_NEXT_MS = 10_000;
const TAP_GUARD_MS = 400;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (id: string) => $<HTMLButtonElement>(id);
const input = (id: string) => $<HTMLInputElement>(id);

// ---------- 저장 (시크릿 모드 등에서 막혀도 게임은 동작한다) ----------
function load(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}
function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 저장 불가 */
  }
}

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
  input('auto').checked = settings.autoNext;
  input('auto').disabled = !settings.countdown;
  $('auto-help').textContent = settings.countdown
    ? '답을 외치고 10초 뒤 넘어가요'
    : '카운트다운을 켜야 쓸 수 있어요';
  const count = poolOf(settings.categories).length;
  button('start').classList.toggle('blocked', !count);
  button('start').innerHTML = count
    ? `${count}문제로 시작`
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
  if (!settings.countdown) settings.autoCount = settings.autoNext = false;
  renderHome();
});
input('auto-count').addEventListener('change', () => {
  settings.autoCount = input('auto-count').checked;
  renderHome();
});
input('auto').addEventListener('change', () => {
  settings.autoNext = input('auto').checked;
  renderHome();
});

// ---------- 게임 화면 ----------
let phase: Phase = 'question';
let count = 3;
let phaseAt = 0;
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

function startAuto(text: string, ms: number, run: () => void) {
  stopAuto();
  const bar = $('auto-bar');
  bar.querySelector('p')!.textContent = `${text} 화면을 누르면 멈춰요.`;
  bar.style.setProperty('--auto-ms', `${ms}ms`);
  void bar.offsetWidth; // 숨긴 상태를 반영해야 막대가 처음부터 다시 줄어든다.
  bar.hidden = false;
  autoTimer = window.setTimeout(run, ms);
}

function setPhase(next: Phase) {
  phase = next;
  phaseAt = performance.now();
  renderGame();
}

function renderGame() {
  const q = deck.current ?? '';
  $('game').dataset.phase = phase;
  $('question').textContent = phase === 'done' ? '준비한 문제를 다 풀었어요!' : q;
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
    done: '다시 섞기',
  }[phase];
  button('back').hidden = phase === 'counting' || phase === 'done';
  button('back').disabled = !deck.canGoBack;
  button('skip').hidden = phase !== 'question' || !settings.countdown;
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
  if (hasQuestion && settings.autoCount) startAuto('곧 카운트다운을 시작해요.', THINK_MS, startCountdown);
}

function nextQuestion() {
  stopTimers();
  presentQuestion(deck.next() !== null);
}

function startCountdown() {
  stopTimers();
  count = 3;
  setPhase('counting');
  beep(440);
  tick = window.setInterval(() => {
    count--;
    if (count > 0) {
      renderGame();
      beep(440);
      return;
    }
    clearInterval(tick);
    setPhase('reveal');
    beep(880, 0.4);
    remember();
    if (settings.autoNext) {
      startAuto('곧 다음 문제로 넘어가요.', AUTO_NEXT_MS, nextQuestion);
    }
  }, 1000);
}

function cancelCountdown() {
  stopTimers();
  setPhase('question');
}

button('primary').addEventListener('click', () => {
  // 연타 때문에 카운트다운이 바로 취소되거나 문제가 넘어가는 것을 막는다.
  const guarded = phase === 'counting' || phase === 'reveal';
  if (guarded && performance.now() - phaseAt < TAP_GUARD_MS) return;
  if (phase === 'counting') cancelCountdown();
  else if (phase === 'done') {
    presentQuestion(deck.reshuffle() !== null);
  } else if (phase === 'question' && settings.countdown) startCountdown();
  else nextQuestion();
});
button('back').addEventListener('click', () => {
  stopTimers();
  deck.back();
  setPhase('question');
  remember();
});
button('skip').addEventListener('click', nextQuestion);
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
  if (!e.repeat) button('primary').click();
});

// ---------- 화면 전환 (휴대폰 뒤로 가기는 설정 화면으로) ----------
function showGame() {
  deck.start(poolOf(settings.categories), resume);
  $('home').hidden = true;
  $('game').hidden = false;
  presentQuestion(deck.current !== null);
  scrollTo(0, 0);
  void keepAwake();
}
function showHome() {
  stopTimers();
  // 답을 이미 외친 문제는 이어가지 않는다.
  resume = phase === 'question' || phase === 'counting' ? deck.current : null;
  $('game').hidden = true;
  $('home').hidden = false;
  void wakeLock?.release();
  wakeLock = null;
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
button('exit').addEventListener('click', () => history.back());
addEventListener('popstate', (e) => {
  if (e.state === 'game') {
    if (poolOf(settings.categories).length) showGame();
  } else if (!$('game').hidden) showHome();
});

// ---------- 화면 꺼짐 방지, 소리 ----------
let wakeLock: WakeLockSentinel | null = null;
async function keepAwake() {
  try {
    const lock = await navigator.wakeLock?.request('screen');
    if ($('game').hidden) await lock?.release();
    else wakeLock = lock ?? null;
  } catch {
    /* 지원하지 않거나 절전 모드 */
  }
}
document.addEventListener('visibilitychange', () => {
  if ($('game').hidden) return;
  if (document.hidden) {
    stopAuto();
    if (phase === 'counting') cancelCountdown();
  } else void keepAwake();
});

let audio: AudioContext | undefined;
function beep(freq: number, seconds = 0.15) {
  if (!settings.sound) return;
  audio ??= new AudioContext();
  void audio.resume();
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.3, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + seconds);
  osc.connect(gain).connect(audio.destination);
  osc.start();
  osc.stop(audio.currentTime + seconds);
}

if (history.state === 'game') history.replaceState(null, '');
// 삭제되거나 바뀐 문제는 기록에서 정리한다.
const known = new Set(Object.values(QUESTIONS).flat());
deck.seen.forEach((q) => known.has(q) || deck.seen.delete(q));
renderHome();
