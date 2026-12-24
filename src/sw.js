/**
 * 인터넷이 끊기거나 느려도 한 번 연 게임이 다시 열리게 하는 서비스 워커.
 * 빌드할 때 vite.config.js가 VERSION과 FILES를 채워 dist/sw.js로 만든다.
 *
 * 배포했는데 옛 화면이 남지 않도록 페이지는 항상 인터넷에서 먼저 받는다.
 * 저장본은 한 번에 통째로 받고 통째로 바꿔서, 옛 화면과 새 코드가 섞이지 않는다.
 */
const VERSION = '__VERSION__';
const FILES = __FILES__;
const PREFIX = 'suljari-';
const CACHE = PREFIX + VERSION;
const SLOW_MS = 3000;

self.addEventListener('install', (e) => {
  self.skipWaiting();
  // 하나라도 못 받으면 설치가 취소되고, 쓰던 저장본이 그대로 남는다.
  e.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).map((key) => caches.delete(key)))),
  );
});

const saved = async (path) => (await caches.open(CACHE)).match(path, { ignoreVary: true });

async function openPage(request) {
  const { pathname } = new URL(request.url);
  const copy = await saved(pathname.endsWith('/') ? pathname : `${pathname}/`).catch(() => undefined);
  const latest = fetch(request);
  if (copy) {
    const slow = new Promise((resolve) => setTimeout(resolve, SLOW_MS));
    const response = await Promise.race([latest, slow]).catch(() => undefined);
    return response && response.status < 500 ? response : copy;
  }
  // 저장하지 않은 주소는 끝까지 기다리고, 연결이 안 되면 첫 화면을 보여준다.
  return latest.catch(async (error) => {
    const home = await saved('/');
    if (home) return home;
    throw error;
  });
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  // 건의하기 전송, 접속 통계 등은 건드리지 않는다.
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  if (request.mode === 'navigate') {
    if (!url.pathname.startsWith('/api/')) e.respondWith(openPage(request));
  } else if (FILES.includes(url.pathname)) {
    e.respondWith(
      saved(url.pathname)
        .catch(() => undefined)
        .then((copy) => copy || fetch(request)),
    );
  }
});
