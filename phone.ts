type Pending = { resolve(value: unknown): void; reject(error: Error): void };
function connectPhone() {
  const waiting = new Map<number, Pending>();
  let sequence = 0;
  const channel = new Promise<MessagePort>((resolve, reject) => {
    const timeout = setTimeout(
      () =>
        reject(
          Error(
            "The secure Android connection could not start. Reopen Applyfolio.",
          ),
        ),
      15000,
    );
    function receive(e: MessageEvent) {
      if (
        e.data !== "applyfolio:ready" ||
        e.ports.length !== 1 ||
        window.top !== window
      )
        return;
      window.removeEventListener("message", receive);
      clearTimeout(timeout);
      const port = e.ports[0];
      port.onmessage = (message: MessageEvent<string>) => {
        const reply = JSON.parse(message.data);
        const pending = waiting.get(reply.id);
        if (!pending) return;
        waiting.delete(reply.id);
        if (reply.error) pending.reject(Error(reply.error));
        else pending.resolve(reply.value);
      };
      resolve(port);
    }
    window.addEventListener("message", receive);
  });
  return async function request<T>(op: string, data?: unknown): Promise<T> {
    const port = await channel;
    const id = ++sequence;
    return new Promise<T>((resolve, reject) => {
      waiting.set(id, { resolve: (v) => resolve(v as T), reject });
      try {
        port.postMessage(JSON.stringify({ id, op, data }));
      } catch (err) {
        waiting.delete(id);
        reject(err);
      }
    });
  };
}
export const phone =
  typeof window !== "undefined" &&
  window.location.origin === "https://appassets.androidplatform.net"
    ? connectPhone()
    : undefined;
declare global {
  interface Window {
    applyfolioBack?: () => boolean;
  }
}
