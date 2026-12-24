/** 점수 모드 결과를 공유용 계산서 이미지로 그려서 내보낸다. */
export interface Receipt {
  rows: { text: string; success: boolean }[];
  /** 한 판을 끝까지 하고 모두 성공했는지. 도장을 찍는다. */
  perfect: boolean;
  /** 점수 아래 문구 */
  label: string;
  stamp: string;
  game: string;
  url: string;
}

const FILE_NAME = 'manjangilchi.png';
const FONT = "'Apple SD Gothic Neo', 'Noto Sans KR', 'Malgun Gothic', system-ui, sans-serif";
const MAX_ROWS = 20;

const SCALE = 3;
const WIDTH = 400;
const MARGIN = 28;
const LEFT = MARGIN + 24;
const RIGHT = WIDTH - LEFT;
const CENTER = WIDTH / 2;
const LINE = 23;
const TOOTH = 8;

const INK = '#1d2b24';
const RED = '#c8321f';
const GREEN = '#17694a';

/** 너비를 넘는 문제는 띄어쓰기에서 줄을 바꾼다. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const joined = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
    if (lines.length && ctx.measureText(joined).width <= width) lines[lines.length - 1] = joined;
    else lines.push(word);
  }
  return lines;
}

function drawReceipt(receipt: Receipt) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = (weight: number, size: number) => (ctx.font = `${weight} ${size}px ${FONT}`);

  font(400, 16);
  const rows = receipt.rows
    .slice(0, MAX_ROWS)
    .map((r) => ({ lines: wrap(ctx, r.text, RIGHT - LEFT - 36), success: r.success }));
  const rest = receipt.rows.length - rows.length;
  const rowsHeight = rows.reduce((sum, r) => sum + r.lines.length * LINE + 8, 0) + (rest ? LINE + 8 : 0);

  const listTop = MARGIN + 208;
  const listEnd = listTop + rowsHeight;
  const paperEnd = listEnd + 84;
  // 크기를 바꾸면 그리기 상태가 초기화되므로 글꼴과 배율은 이 뒤에 정한다.
  canvas.width = WIDTH * SCALE;
  canvas.height = (paperEnd + MARGIN) * SCALE;
  ctx.scale(SCALE, SCALE);

  const text = (value: string, x: number, y: number, color: string, align: CanvasTextAlign) => {
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(value, x, y);
  };
  const dash = (y: number) => {
    ctx.strokeStyle = '#b9ad92';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(LEFT, y);
    ctx.lineTo(RIGHT, y);
    ctx.stroke();
    ctx.setLineDash([]);
  };

  ctx.fillStyle = '#0d2b20';
  ctx.fillRect(0, 0, WIDTH, paperEnd + MARGIN);

  // 아래쪽이 지그재그로 뜯긴 종이
  const teeth = Math.round((WIDTH - MARGIN * 2) / (TOOTH * 2));
  const tooth = (WIDTH - MARGIN * 2) / teeth;
  ctx.fillStyle = '#fff8e7';
  ctx.beginPath();
  ctx.moveTo(MARGIN, MARGIN);
  ctx.lineTo(WIDTH - MARGIN, MARGIN);
  ctx.lineTo(WIDTH - MARGIN, paperEnd - TOOTH);
  for (let i = 0; i < teeth; i++) {
    const x = WIDTH - MARGIN - i * tooth;
    ctx.lineTo(x - tooth / 2, paperEnd);
    ctx.lineTo(x - tooth, paperEnd - TOOTH);
  }
  ctx.fill();

  font(800, 20);
  text('계  산  서', CENTER, MARGIN + 38, INK, 'center');
  dash(MARGIN + 56);

  const wins = receipt.rows.filter((r) => r.success).length;
  font(900, 64);
  text(`${wins} / ${receipt.rows.length}`, CENTER, MARGIN + 126, INK, 'center');
  if (receipt.perfect) {
    ctx.save();
    ctx.translate(CENTER, MARGIN + 162);
    ctx.rotate((-6 * Math.PI) / 180);
    font(900, 27);
    const half = ctx.measureText(receipt.stamp).width / 2 + 14;
    ctx.strokeStyle = RED;
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.strokeRect(-half, -20, half * 2, 40);
    text(receipt.stamp, 0, 10, RED, 'center');
    ctx.restore();
  } else {
    font(700, 18);
    text(receipt.label, CENTER, MARGIN + 164, INK, 'center');
  }
  dash(MARGIN + 194);

  let y = listTop + 17;
  for (const { lines, success } of rows) {
    font(900, 17);
    text(success ? 'O' : 'X', RIGHT, y, success ? GREEN : RED, 'right');
    font(400, 16);
    for (const line of lines) {
      text(line, LEFT, y, INK, 'left');
      y += LINE;
    }
    y += 8;
  }
  if (rest) {
    font(400, 16);
    text(`외 ${rest}문제`, LEFT, y, INK, 'left');
  }

  dash(listEnd + 6);
  font(800, 16);
  text(receipt.game, CENTER, listEnd + 34, INK, 'center');
  font(400, 15);
  text(receipt.url, CENTER, listEnd + 56, INK, 'center');
  return canvas;
}

function download(blob: Blob) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = FILE_NAME;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/** 공유 창을 연다. 이미지 공유를 지원하지 않는 브라우저에서는 이미지를 저장한다. */
export async function shareReceipt(receipt: Receipt) {
  const canvas = drawReceipt(receipt);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  if (!blob) return;
  // 글이나 링크를 같이 넘기면 이미지를 빼고 보내는 앱이 있어서 이미지만 넘긴다.
  const data = { files: [new File([blob], FILE_NAME, { type: 'image/png' })] };
  if (!navigator.canShare?.(data)) return download(blob);
  try {
    await navigator.share(data);
  } catch (e) {
    // 공유 창을 닫았거나 이미 열려 있을 때는 저장하지 않는다.
    const { name } = e as Error;
    if (name !== 'AbortError' && name !== 'InvalidStateError') download(blob);
  }
}
