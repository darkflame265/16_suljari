import { $, button } from './browser';
import { shareReceipt } from './share';
import type { Receipt } from './share';

/** 점수 모드 결과를 보여주는 계산서. 점수 아래 문구와 도장 문구는 각 게임의 HTML에 있다. */
let shown: Receipt | null = null;

export function showReceipt(receipt: Omit<Receipt, 'label' | 'stamp'>) {
  const { rows, perfect } = receipt;
  shown = { ...receipt, label: $('score-label').textContent!, stamp: $('stamp').textContent! };
  $('score').textContent = `${rows.filter((r) => r.success).length} / ${rows.length}`;
  $('stamp').hidden = !perfect;
  $('score-label').hidden = perfect;
  $('receipt-list').replaceChildren(
    ...rows.map(({ text, success }) => {
      const li = document.createElement('li');
      const name = document.createElement('span');
      const mark = document.createElement('b');
      name.textContent = text;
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
button('share').addEventListener('click', () => {
  if (shown) void shareReceipt(shown);
});
