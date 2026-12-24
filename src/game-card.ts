/** 첫 화면과 게임 페이지 아래쪽의 게임 카드. 손가락을 대고 있는 동안 카드가 커지고 빛나게 한다. */
// :active는 링크를 길게 누르면 풀려서 직접 표시한다. 화면을 밀기 시작하면 pointercancel로 풀린다.
document.querySelectorAll<HTMLElement>('.game-card').forEach((card) => {
  let touching = false;
  const release = () => {
    touching = false;
    card.classList.remove('touched');
  };
  card.draggable = false;
  card.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    touching = true;
    card.classList.add('touched');
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) card.addEventListener(type, release);
  // 길게 눌렀을 때 링크 메뉴가 떠서 효과가 끊기지 않게 한다. 마우스 오른쪽 메뉴는 그대로 둔다.
  card.addEventListener('contextmenu', (e) => touching && e.preventDefault());
});
