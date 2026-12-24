import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import questions from './src/questions.json' with { type: 'json' };
import words from './src/ieomalhagi.json' with { type: 'json' };
import liarWords from './src/liar.json' with { type: 'json' };

const EXAMPLES = 6;
const categories = Object.entries(questions);
const IEO_EXAMPLES = 10;
const ieoCategories = Object.entries(words).map(([name, list]) => [name, Object.entries(list)]);

const LIAR_EXAMPLES = 10;
const liarCategories = Object.entries(liarWords);

const countOf = (groups) => String(groups.flatMap(([, list]) => list).length);
const listOf = (groups, max, format) =>
  groups
    .map(([name, list]) => {
      const items = list.slice(0, max).map((item) => `<li>${format(item)}</li>`);
      return `<h3>${name}</h3><ul>${items.join('')}</ul>`;
    })
    .join('\n');

/** 게임 카드. 첫 화면에는 모두, 게임 페이지에는 자기를 뺀 나머지를 작게 넣는다. */
const GAMES = [
  {
    path: '/manjangilchi/',
    name: '만장일치',
    demo: '<span class="demo same" aria-hidden="true"><b>치킨!</b><b>치킨!</b><b>치킨!</b></span>',
    text: '하나, 둘, 셋! 모두 같은 답을 외치면 성공',
    short: '동시에 같은 답 외치기',
  },
  {
    path: '/ieomalhagi/',
    name: '이어말하기',
    demo: '<span class="demo word" aria-hidden="true"><b>롯데</b><b>월드!</b></span>',
    text: '앞 두 글자를 듣고 3초 안에 뒷말 잇기',
    short: '3초 안에 뒷말 잇기',
  },
  {
    path: '/liar/',
    name: '라이어 게임',
    demo: '<span class="demo secret" aria-hidden="true"><b>판다</b><b>라이어</b><b>판다</b></span>',
    text: '제시어를 모르는 라이어 한 명 찾기',
    short: '숨은 라이어 찾기',
  },
];
const cardsOf = (games, text) =>
  games
    .map(
      (game) =>
        `<li><a class="game-card" href="${game.path}">${game.demo}<strong>${game.name}</strong><span>${game[text]}</span></a></li>`,
    )
    .join('\n');
const gameCards = () => ({
  name: 'game-cards',
  transformIndexHtml: (html, { path }) =>
    html
      .replace('<!--game-cards-->', cardsOf(GAMES, 'text'))
      .replace('<!--other-games-->', cardsOf(GAMES.filter((game) => !path.startsWith(game.path)), 'short')),
});

/** 검색 로봇도 읽을 수 있게 게임들의 예시와 문제 수를 HTML에 넣는다. */
const examples = () => ({
  name: 'question-examples',
  transformIndexHtml: (html) =>
    html
      .replaceAll('%QUESTION_COUNT%', countOf(categories))
      .replace('<!--question-examples-->', listOf(categories, EXAMPLES, (q) => q))
      .replaceAll('%LIAR_COUNT%', countOf(liarCategories))
      .replace('<!--liar-examples-->', listOf(liarCategories, LIAR_EXAMPLES, (word) => word))
      .replaceAll('%IEO_COUNT%', countOf(ieoCategories))
      .replace(
        '<!--ieo-examples-->',
        listOf(ieoCategories, IEO_EXAMPLES, ([word, answers]) => `${word} → ${answers.join(', ')}`),
      ),
});

/** 검색엔진 소유 확인 정보. private/는 git에 올리지 않고 빌드할 때만 넣는다. */
const siteVerification = () => ({
  name: 'site-verification',
  transformIndexHtml: (html) =>
    html.replace(
      /[ \t]*<!--site-verification-->\r?\n/,
      existsSync('private/head.html') ? readFileSync('private/head.html', 'utf8') : '',
    ),
  generateBundle() {
    if (!existsSync('private/public')) {
      this.warn('private/가 없어 소유 확인 정보 없이 빌드합니다. 이 상태로 배포하지 마세요.');
      return;
    }
    for (const fileName of readdirSync('private/public'))
      this.emitFile({ type: 'asset', fileName, source: readFileSync(`private/public/${fileName}`) });
  },
});

/** 접속 통계(Google Analytics). 본 사이트에서만 켜서 로컬과 미리보기 접속은 세지 않는다. */
const GA_ID = 'G-KP55EPLQN2';
const analytics = () => ({
  name: 'analytics',
  transformIndexHtml: () => [
    {
      tag: 'script',
      injectTo: 'head',
      children: `
if (location.hostname === 'suljari.pages.dev') {
  window.dataLayer = window.dataLayer || [];
  function gtag() { dataLayer.push(arguments); }
  gtag('js', new Date());
  gtag('config', '${GA_ID}', { allow_google_signals: false, allow_ad_personalization_signals: false });
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=${GA_ID}';
  document.head.append(s);
}
`,
    },
  ],
});

export default defineConfig({
  plugins: [gameCards(), examples(), siteVerification(), analytics()],
  build: { rolldownOptions: { input: ['index.html', 'manjangilchi/index.html', 'ieomalhagi/index.html', 'liar/index.html', 'privacy/index.html', 'feedback/index.html', '404.html'] } },
});
