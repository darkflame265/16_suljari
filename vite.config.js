import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import questions from './src/questions.json' with { type: 'json' };

const EXAMPLES = 6;
const categories = Object.entries(questions);

/** 검색 로봇도 읽을 수 있게 questions.json의 예시 질문을 HTML에 넣는다. */
const examples = () => ({
  name: 'question-examples',
  transformIndexHtml: (html) =>
    html
      .replaceAll('%QUESTION_COUNT%', String(categories.flatMap(([, list]) => list).length))
      .replace(
        '<!--question-examples-->',
        categories
          .map(
            ([category, list]) =>
              `<h3>${category}</h3><ul>${list
                .slice(0, EXAMPLES)
                .map((q) => `<li>${q}</li>`)
                .join('')}</ul>`,
          )
          .join('\n'),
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

export default defineConfig({ plugins: [examples(), siteVerification()] });
