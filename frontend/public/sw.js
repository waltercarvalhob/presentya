// Service worker da PresentYá: recebe as notificações de ofertas mesmo com o site fechado.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.title || "PresentYá", {
      body: d.body || "Confira as ofertas de hoje!",
      icon: "/icone-192.png",
      badge: "/icone-192.png",
      ...(d.image ? { image: d.image } : {}),
      tag: "presentya-ofertas",
      renotify: true,
      // Botões da notificação (Android e computador; o iPhone mostra só a notificação, sem botões).
      actions: [
        { action: "whatsapp", title: "💬 WhatsApp" },
        { action: "instagram", title: "📷 Instagram" },
      ],
      data: { url: d.url || "/ofertas" },
    }),
    // Página de ofertas aberta? Ela atualiza na hora, sem a pessoa recarregar.
    self.clients.matchAll({ type: "window" }).then((abas) => abas.forEach((c) => c.postMessage({ tipo: "ofertas" }))),
  ]));
});

// Tocar na notificação abre (ou traz para frente) a página de ofertas. Os botões abrem a página, que leva
// direto ao WhatsApp (com a mensagem do robô pronta) ou ao Instagram da loja.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const destino = ["whatsapp", "instagram"].includes(e.action)
    ? `/ofertas?origem=notificacao&abrir=${e.action}&t=${Date.now()}`
    : e.notification.data?.url || "/ofertas";
  const url = new URL(destino, self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((abertas) => {
    const aba = abertas.find((c) => c.url.startsWith(self.location.origin));
    if (aba) return aba.navigate(url).then((c) => (c || aba).focus()).catch(() => self.clients.openWindow(url));
    return self.clients.openWindow(url);
  }));
});
