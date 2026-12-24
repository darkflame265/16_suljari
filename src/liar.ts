import './game-card';
import words from './liar.json';
import { Deck } from './deck';
import { MAX_PLAYERS, MIN_PLAYERS, newRound, secretFor } from './liar-round';
import type { Round } from './liar-round';
import { checkboxChip, setStart, setupNavigation } from './screen';
import { $, beep, button, input, keepAwake, load, pop, save } from './browser';

/** pass: 휴대폰을 돌려가며 제시어 확인, talk: 설명, point: 지목, liar: 라이어 공개, reveal: 제시어 공개 */
type Phase = 'pass' | 'talk' | 'counting' | 'point' | 'liar' | 'reveal';

const TAP_GUARD_MS = 400;
/** 이보다 짧게 누르면 제대로 못 본 것으로 친다. */
const MIN_LOOK_MS = 400;
// 다른 게임과 같은 주소를 쓰므로 저장 키가 겹치지 않게 한다.
const SETTINGS_KEY = 'liar-settings';
const SEEN_KEY = 'liar-seen';

const WORDS: Record<string, string[]> = words;
const CATEGORIES = Object.keys(WORDS);
const categoryOf = (word: string) => CATEGORIES.find((c) => WORDS[c].includes(word))!;

const raw = (load(SETTINGS_KEY) ?? {}) as Record<string, unknown>;
const players = Number(raw.players);
const settings = {
  players: Number.isInteger(players) && players >= MIN_PLAYERS && players <= MAX_PLAYERS ? players : 4,
  fool: raw.fool === true,
  sound: raw.sound === true,
  categories: CATEGORIES.filter((c) => Array.isArray(raw.categories) && raw.categories.includes(c)),
};
// 처음 왔거나 고른 주제가 없으면 바로 시작할 수 있게 모두 켠다.
if (!settings.categories.length) settings.categories = [...CATEGORIES];
const savedSeen = load(SEEN_KEY);
const deck = new Deck(new Set(Array.isArray(savedSeen) ? savedSeen : []));
const pool = () => settings.categories.flatMap((c) => WORDS[c]);

// ---------- 시작 화면 ----------
$('categories').innerHTML = `<div class="chips">${CATEGORIES.map(checkboxChip).join('')}</div>`;
const chips = [...document.querySelectorAll<HTMLInputElement>('#categories input')];

function renderHome() {
  save(SETTINGS_KEY, settings);
  const on = settings.categories.length;
  $('players').textContent = `${settings.players}명`;
  button('fewer').disabled = settings.players <= MIN_PLAYERS;
  button('more').disabled = settings.players >= MAX_PLAYERS;
  chips.forEach((c) => (c.checked = settings.categories.includes(c.value)));
  input('all').checked = on === CATEGORIES.length;
  input('all').indeterminate = on > 0 && on < CATEGORIES.length;
  input('fool').checked = settings.fool;
  setStart(on ? `${settings.players}명이서 시작` : null, '주제를');
}

function changePlayers(by: number) {
  settings.players += by;
  renderHome();
  pop($('players'), 1.15);
}
button('fewer').addEventListener('click', () => changePlayers(-1));
button('more').addEventListener('click', () => changePlayers(1));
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
input('fool').addEventListener('change', () => {
  settings.fool = input('fool').checked;
  renderHome();
});

// ---------- 게임 화면 ----------
let round: Round;
let phase: Phase = 'pass';
let phaseAt = 0;
let count = 3;
let tick: number | undefined;
/** 지금 확인할 사람 */
let player = 1;
/** 지금 사람이 제시어를 확인했는지 */
let checked = false;
/** 제시어를 보이기 시작한 때. 가려져 있으면 null */
let shownAt: number | null = null;
let leaving = false;

/** 글자와 같은 색으로 그리는 선 아이콘 */
const icon = (paths: string) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const EYE = icon('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>');
const ARROW = icon('<path d="M4 12h16M13 5l7 7-7 7"/>');
const CHECK = icon('<path d="M4 12.5l5.5 5.5L20 7"/>');

const leave = $<HTMLDialogElement>('leave');

function setPhase(next: Phase) {
  clearInterval(tick);
  phase = next;
  phaseAt = performance.now();
  renderGame();
}

function renderGame() {
  const pass = phase === 'pass';
  const last = player === round.players;
  $('game').dataset.phase = phase;
  $('category').textContent = pass ? `${player} / ${round.players}` : `주제: ${categoryOf(round.word)}`;
  $('question').textContent = {
    pass: `${player}번 차례`,
    talk: `${round.first}번부터 설명하세요`,
    counting: '라이어는 누구?',
    point: '지목!',
    liar: `라이어는 ${round.liar}번!`,
    reveal: '제시어는',
  }[phase];
  $('secret').hidden = !pass;
  if (pass) renderSecret();
  $('signal').hidden = pass;
  $('signal').textContent = {
    pass: '',
    talk: round.decoy ? '한마디씩 돌아가며 설명해요. 내가 라이어일 수도 있어요!' : '한마디씩 돌아가며 설명해요. 너무 자세하면 라이어가 눈치채요!',
    counting: String(count),
    point: '라이어 같은 사람을 손가락으로 가리키세요',
    liar: '잡혔다면 제시어를 맞힐 마지막 기회!',
    reveal: round.word,
  }[phase];
  $('note').hidden = phase !== 'reveal' || !round.decoy;
  $('note').textContent = `라이어가 본 단어: ${round.decoy}`;

  // 보기와 넘기기는 자리를 바꾸지 않는다. 다시 보려다 차례를 넘기는 실수를 막는다.
  button('hold').hidden = !pass;
  button('hold').innerHTML = EYE + (checked ? `${player}번 다시 보기` : '누르고 있는 동안 보기');
  button('hold').classList.toggle('seen', checked);
  button('primary').disabled = phase === 'counting' || (pass && !checked);
  button('primary').innerHTML = {
    pass: last ? `모두 확인했어요${CHECK}` : `${player + 1}번에게 넘기기${ARROW}`,
    talk: '라이어 지목하기',
    counting: '가리킬 준비!',
    point: '라이어 공개',
    liar: '제시어 공개',
    reveal: '한 판 더',
  }[phase];
  $('sub').hidden = pass;
  button('revote').hidden = phase !== 'point';
  button('to-home').hidden = phase !== 'reveal';
  button('sound').textContent = settings.sound ? '소리 켜짐' : '소리 꺼짐';
  button('sound').setAttribute('aria-pressed', String(settings.sound));
}

/** 제시어는 보고 있는 동안에만 화면(DOM)에 넣는다. */
function renderSecret(hint?: string) {
  const line = document.createElement('span');
  if (shownAt === null) {
    line.textContent = hint ?? (checked ? `내 번호는 ${player}번! 기억해 두세요` : '다른 사람이 못 보게 가리고 확인하세요');
    $('secret').replaceChildren(line);
    return;
  }
  const word = document.createElement('strong');
  line.textContent = `주제: ${categoryOf(round.word)}`;
  word.textContent = secretFor(round, player);
  $('secret').replaceChildren(line, word);
}

function showSecret() {
  if (phase !== 'pass' || shownAt !== null || leave.open) return;
  shownAt = performance.now();
  renderSecret();
}

function hideSecret() {
  if (shownAt === null) return;
  const looked = performance.now() - shownAt >= MIN_LOOK_MS;
  shownAt = null;
  if (!looked && !checked) return renderSecret('버튼을 꾹 누르고 있어야 보여요');
  checked = true;
  // 손을 떼자마자 `넘기기`가 눌리지 않게 연타 방지를 다시 시작한다.
  setPhase('pass');
}

const hold = button('hold');
hold.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  // 손가락이 버튼 밖으로 밀려도 떼기 전까지는 계속 보여준다.
  hold.setPointerCapture(e.pointerId);
  showSecret();
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) hold.addEventListener(type, hideSecret);
// 길게 눌렀을 때 메뉴가 뜨지 않게 한다.
hold.addEventListener('contextmenu', (e) => e.preventDefault());
// setupNavigation보다 먼저 등록해야 스페이스바로 넘기자마자 다음 사람의 제시어가 보이지 않는다.
document.addEventListener('keydown', (e) => {
  if ($('game').hidden || e.repeat || phase !== 'pass') return;
  const target = (e.target as Element).closest('button');
  const onHold = target?.id === 'hold';
  if (onHold ? e.code === 'Space' || e.code === 'Enter' : e.code === 'Space' && !target && !checked) showSecret();
});
document.addEventListener('keyup', (e) => {
  if (e.code === 'Space' || e.code === 'Enter') hideSecret();
});
addEventListener('blur', hideSecret);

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
      setPhase('point');
      pop($('question'), 1.5);
      sound(880, 0.4);
    }
  }, 1000);
}

function startRound() {
  const word = deck.start(pool()) ?? deck.refill([])!;
  save(SEEN_KEY, [...deck.seen]);
  round = newRound(word, WORDS[categoryOf(word)], settings.players, settings.fool);
  player = 1;
  checked = false;
  shownAt = null;
  leaving = false;
  setPhase('pass');
}

function passOn() {
  if (player === round.players) return setPhase('talk');
  player++;
  checked = false;
  setPhase('pass');
  pop($('question'), 1.2);
}

/** 연타로 다음 단계가 바로 넘어가는 것을 막는다. */
const tappedTooSoon = () => performance.now() - phaseAt < TAP_GUARD_MS;

button('primary').addEventListener('click', () => {
  if (tappedTooSoon() || shownAt !== null) return;
  if (phase === 'pass') passOn();
  else if (phase === 'talk') startCountdown();
  else if (phase === 'point') {
    setPhase('liar');
    pop($('question'), 1.5);
  } else if (phase === 'liar') {
    setPhase('reveal');
    pop($('signal'), 1.5);
  } else if (phase === 'reveal') startRound();
});
button('revote').addEventListener('click', () => {
  if (!tappedTooSoon()) startCountdown();
});
button('sound').addEventListener('click', () => {
  settings.sound = !settings.sound;
  save(SETTINGS_KEY, settings);
  renderGame();
  sound(660);
});
document.addEventListener('visibilitychange', () => {
  if ($('game').hidden) return;
  if (!document.hidden) return void keepAwake();
  hideSecret();
  if (phase === 'counting') setPhase('talk');
});

// ---------- 화면 전환 ----------
button('leave-no').addEventListener('click', () => leave.close());
button('leave-yes').addEventListener('click', () => {
  leaving = true;
  leave.close();
  history.back();
});
setupNavigation({
  canStart: () => pool().length > 0,
  start: startRound,
  /** 한 판이 끝나기 전에 나가려 하면 먼저 물어본다. */
  stopRound: () => {
    if (leaving || phase === 'reveal') return false;
    hideSecret();
    if (phase === 'counting') setPhase('talk');
    if (!leave.open) leave.showModal();
    return true;
  },
  leave: () => clearInterval(tick),
  renderHome,
});
renderHome();
