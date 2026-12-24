/** 게임들의 시작 화면과 화면 전환에서 똑같이 쓰는 동작 */
import { $, allowSleep, button, input, keepAwake } from './browser';
import { SCORE_COUNTS } from './deck';

interface ScoreSettings {
  scoreMode: boolean;
  scoreCount: number;
}

export const checkboxChip = (value: string) =>
  `<label class="chip"><input type="checkbox" value="${value}" /><span>${value}</span></label>`;

/** 점수 모드 스위치와 문제 수 버튼을 만들고, 설정을 화면에 반영하는 함수를 돌려준다. */
export function setupScoreMode(settings: ScoreSettings, onChange: () => void) {
  $('score-counts').innerHTML = SCORE_COUNTS.map(
    (n) => `<label class="chip"><input type="radio" name="score-count" value="${n}" /><span>${n ? `${n}문제` : '전부'}</span></label>`,
  ).join('');
  const radios = [...document.querySelectorAll<HTMLInputElement>('input[name=score-count]')];
  input('score-mode').addEventListener('change', () => {
    settings.scoreMode = input('score-mode').checked;
    onChange();
  });
  radios.forEach((r) =>
    r.addEventListener('change', () => {
      settings.scoreCount = Number(r.value);
      onChange();
    }),
  );
  return () => {
    input('score-mode').checked = settings.scoreMode;
    $('score-counts').hidden = !settings.scoreMode;
    radios.forEach((r) => (r.checked = Number(r.value) === settings.scoreCount));
  };
}

/** 시작 버튼에 문구를 넣는다. `label`이 없으면 `missing`을 골라야 한다고 알린다. */
export function setStart(label: string | null, missing: string) {
  button('start').classList.toggle('blocked', !label);
  button('start').innerHTML = label ?? `아직 시작할 수 없어요<small>${missing} 1개 이상 골라주세요</small>`;
}

/** `total`은 고른 유형의 전체 문제 수, `round`는 점수 모드 한 판의 문제 수 */
export function renderStart(total: number, scoreMode: boolean, round: number) {
  setStart(total ? (scoreMode ? `${round}문제 도전 시작` : `${total}문제로 시작`) : null, '문제 유형을');
}

/** 지금 문제가 이번 판의 몇 번째인지. 이미 답한 문제로 돌아가면 그때의 순서를 보여준다. */
export function progressText(results: ReadonlyMap<string, boolean>, current: string, round: number) {
  const order = [...results.keys()].indexOf(current);
  return `${order < 0 ? results.size + 1 : order + 1} / ${round}`;
}

/** 막혀 있을 때 시작을 누르면 골라야 할 곳으로 데려간다. */
function pointToCategories() {
  const section = $('category-section');
  section.scrollIntoView({ block: 'center' });
  section.classList.remove('attention');
  void section.offsetWidth;
  section.classList.add('attention');
}

/** 시작, 나가기, 휴대폰 뒤로 가기(설정 화면으로), 스페이스바를 연결한다. */
export function setupNavigation(game: {
  canStart: () => boolean;
  start: () => void;
  /** 나가기 전에 보여줄 것(점수 결과, 나가기 확인)이 있으면 보여주고 true */
  stopRound: () => boolean;
  /** 설정 화면으로 나가기 직전에 진행 중인 것을 정리한다. */
  leave: () => void;
  renderHome: () => void;
}) {
  const showGame = () => {
    $('home').hidden = true;
    $('game').hidden = false;
    game.start();
    scrollTo(0, 0);
    void keepAwake();
  };
  const showHome = () => {
    game.leave();
    $('game').hidden = true;
    $('home').hidden = false;
    allowSleep();
    game.renderHome();
  };

  button('start').addEventListener('click', () => {
    if (!game.canStart()) return pointToCategories();
    history.pushState('game', '');
    showGame();
  });
  button('exit').addEventListener('click', () => {
    if (!game.stopRound()) history.back();
  });
  button('to-home').addEventListener('click', () => history.back());
  addEventListener('popstate', (e) => {
    if (e.state === 'game') {
      if (game.canStart()) showGame();
    } else if (!$('game').hidden) {
      // 점수 모드 도중에 뒤로 가기를 누르면 점수가 사라지지 않게 결과부터 보여준다.
      if (game.stopRound()) history.pushState('game', '');
      else showHome();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || $('game').hidden || (e.target as Element).closest('button')) return;
    e.preventDefault();
    if (!e.repeat && !button('primary').hidden) button('primary').click();
  });

  if (history.state === 'game') history.replaceState(null, '');
}
