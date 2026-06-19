const CACHE_NAME = 'sungkonghee-pwa-v2';
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './manifest.json',
  './icon.png'
];

// 설치 이벤트 - 캐시 저장
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[SW] 캐시 오픈:', CACHE_NAME);
      return cache.addAll(ASSETS_TO_CACHE);
    })
  );
  self.skipWaiting();
});

// 활성화 이벤트 - 구 캐시 삭제 및 클라이언트 Claim
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => {
            console.log('[SW] 구 캐시 삭제:', name);
            return caches.delete(name);
          })
      );
    }).then(() => {
      console.log('[SW] 서비스 워커 활성화 완료');
      return self.clients.claim();
    })
  );
});

// 페치 이벤트 - 네트워크 우선, 실패 시 캐시 (Stale-While-Revalidate 전략 변형)
self.addEventListener('fetch', (event) => {
  // HTML 문서는 네트워크 우선, 실패 시 캐시
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (!response || response.status !== 200 || response.type !== 'basic') {
            return response;
          }
          const responseToCache = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
          return response;
        })
        .catch(() => {
          console.log('[SW] 오프라인 감지, 캐시에서 제공');
          return caches.match('./index.html');
        })
    );
    return;
  }

  // 정적 자산은 캐시 우선, 백그라운드에서 업데이트
  event.respondWith(
    caches.match(event.request)
      .then((cachedResponse) => {
        if (cachedResponse) {
          // 캐시된 응답을 반환하면서 백그라운드에서 최신 버전 fetch
          fetch(event.request)
            .then((networkResponse) => {
              if (networkResponse && networkResponse.status === 200) {
                caches.open(CACHE_NAME).then((cache) => {
                  cache.put(event.request, networkResponse.clone());
                });
              }
            })
            .catch(() => {}); // 오프라인이면 무시
          return cachedResponse;
        }
        // 캐시에 없으면 네트워크 요청
        return fetch(event.request)
          .then((response) => {
            if (!response || response.status !== 200 || response.type !== 'basic') {
              return response;
            }
            const responseToCache = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseToCache);
            });
            return response;
          })
          .catch(() => {
            // 완전히 오프라인일 때 기본 페이지 제공
            return caches.match('./index.html');
          });
      })
  );
});

// 백그라운드 동기화 지원
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-data') {
    event.waitUntil(syncData());
  }
});

async function syncData() {
  console.log('[SW] 백그라운드 동기화 실행');
  // 오프라인 중 변경된 데이터 동기화 로직
  try {
    // 실제 구현 시에는 여기에 API 호출 코드 추가
    const response = await fetch('/api/sync', { method: 'POST' });
    if (response.ok) {
      console.log('[SW] 동기화 성공');
    }
  } catch (error) {
    console.error('[SW] 동기화 실패:', error);
  }
}

// 푸시 알림 지원
self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  const title = data.title || 'StudyAI 알림';
  const options = {
    body: data.body || '새로운 학습 콘텐츠가 업데이트되었습니다!',
    icon: './icon.png',
    badge: './icon.png',
    vibrate: [100, 50, 100],
    data: { url: data.url || './index.html' },
    actions: [
      { action: 'open', title: '열기' },
      { action: 'dismiss', title: '닫기' }
    ],
    tag: 'studyai-notification',
    renotify: true
  };
  
  event.waitUntil(
    self.registration.showNotification(title, options)
  );
});

// 알림 클릭 시 앱 열기
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  
  if (event.action === 'dismiss') {
    return;
  }
  
  const urlToOpen = event.notification.data?.url || './index.html';
  
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        // 이미 열린 창이 있으면 포커스
        for (let client of clientList) {
          if (client.url.includes(urlToOpen) && 'focus' in client) {
            return client.focus();
          }
        }
        // 없으면 새 창 열기
        if (clients.openWindow) {
          return clients.openWindow(urlToOpen);
        }
      })
  );
});

// 주기적인 백그라운드 동기화 (Periodic Background Sync)
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'daily-content-update') {
    event.waitUntil(updateDailyContent());
  }
});

async function updateDailyContent() {
  console.log('[SW] 일일 콘텐츠 업데이트 실행');
  try {
    // 매일 새로운 문제나 학습 자료 확인
    const response = await fetch('/api/daily-update');
    if (response.ok) {
      const data = await response.json();
      // 새로운 콘텐츠 캐시에 추가
      const cache = await caches.open(CACHE_NAME);
      await cache.add(data.contentUrl);
      console.log('[SW] 일일 콘텐츠 업데이트 완료');
    }
  } catch (error) {
    console.error('[SW] 일일 업데이트 실패:', error);
  }
}
