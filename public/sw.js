self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {};
  }
  const title = typeof payload.title === "string" ? payload.title : "ABODY LAB";
  const body = typeof payload.body === "string" ? payload.body : "新しいお知らせがあります";
  const deepLink =
    typeof payload.deepLink === "string" && payload.deepLink.startsWith("/") && !payload.deepLink.startsWith("//")
      ? payload.deepLink
      : "/member";
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icons/icon.svg",
      badge: "/icons/icon.svg",
      data: { deepLink, eventId: payload.eventId || null },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const deepLink =
    event.notification.data && typeof event.notification.data.deepLink === "string"
      ? event.notification.data.deepLink
      : "/member";
  const eventId = event.notification.data && event.notification.data.eventId;
  event.waitUntil(
    (async () => {
      if (eventId) {
        try {
          await fetch(`/api/member/notification-events/${encodeURIComponent(eventId)}/opened`, {
            method: "POST",
            credentials: "include",
          });
        } catch {
          // 開封記録に失敗しても画面遷移を止めない。
        }
      }
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const existing = windows.find((client) => "focus" in client);
      if (existing) {
        await existing.focus();
        if ("navigate" in existing) await existing.navigate(deepLink);
        return;
      }
      await self.clients.openWindow(deepLink);
    })()
  );
});
