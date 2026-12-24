/** 두 게임이 같이 쓰는 브라우저 기능 */
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const button = (id: string) => $<HTMLButtonElement>(id);
export const input = (id: string) => $<HTMLInputElement>(id);

// ---------- 저장 (시크릿 모드 등에서 막혀도 게임은 동작한다) ----------
export function load(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}
export function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 저장 불가 */
  }
}

// ---------- 화면 꺼짐 방지 ----------
let wakeLock: WakeLockSentinel | null = null;
export async function keepAwake() {
  try {
    const lock = await navigator.wakeLock?.request('screen');
    if ($('game').hidden) await lock?.release();
    else wakeLock = lock ?? null;
  } catch {
    /* 지원하지 않거나 절전 모드 */
  }
}
export function allowSleep() {
  void wakeLock?.release();
  wakeLock = null;
}

// ---------- 소리 ----------
let audio: AudioContext | undefined;
export function beep(freq: number, seconds = 0.15) {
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

// ---------- 움직임 ----------
/** 커졌다가 제자리로 돌아온다. 동작 줄이기를 켠 기기에서는 움직이지 않는다. */
export function pop(el: Element, scale: number) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.animate?.(
    [{ transform: `scale(${scale})` }, { transform: 'scale(0.96)', offset: 0.7 }, { transform: 'scale(1)' }],
    { duration: 260, easing: 'ease-out' },
  );
}
document.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement;
  const label = el.closest('.card, .chip');
  if (label && el.checked) pop(label, 1.06);
});
// iOS Safari는 터치 이벤트를 듣고 있어야 :active가 바로 적용된다.
document.addEventListener('touchstart', () => {}, { passive: true });
