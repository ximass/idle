/** O navegador responde aos pings do servidor mesmo com a aba minimizada. */
export function connectPresence(token: string, onReconnect: () => void): () => void {
  const url = new URL("/api/presence", window.location.href);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  let socket: WebSocket | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let delay = 1_000;
  let lastMessageAt = 0;
  let needsResync = false;
  let disposed = false;

  function connect() {
    clearTimeout(retry);
    if (disposed || socket !== undefined) return;
    if (!navigator.onLine) {
      needsResync = true;
      return;
    }
    const connection = new WebSocket(url);
    socket = connection;
    lastMessageAt = performance.now();
    connection.addEventListener("open", () => connection.send(token));
    connection.addEventListener("message", (event) => {
      if (disposed) return;
      lastMessageAt = performance.now();
      if (event.data !== "ready") return;
      delay = 1_000;
      if (needsResync) {
        needsResync = false;
        onReconnect();
      }
    });
    connection.addEventListener("close", () => {
      socket = undefined;
      if (disposed) return;
      needsResync = true;
      retry = setTimeout(connect, delay);
      delay = Math.min(delay * 2, 30_000);
    });
  }

  function closeOnNetworkLoss() {
    socket?.close();
  }

  // O servidor controla a presença. A aba visível também detecta quando sua conexão ficou presa.
  const watchdog = setInterval(() => {
    if (!document.hidden && performance.now() - lastMessageAt >= 120_000) closeOnNetworkLoss();
  }, 30_000);
  window.addEventListener("offline", closeOnNetworkLoss);
  window.addEventListener("online", connect);
  connect();
  return () => {
    disposed = true;
    clearTimeout(retry);
    clearInterval(watchdog);
    window.removeEventListener("offline", closeOnNetworkLoss);
    window.removeEventListener("online", connect);
    socket?.close();
  };
}
