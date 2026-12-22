import { isForeground, listenForVisibility } from "./lifecycle";
type Signal = {
  mode: string;
  revision?: string;
  cursor?: string;
  typing?: boolean;
};
// No session credentials in the URL, cookies alone never authenticate this
// socket. The one-use ticket comes from the authenticated, CSRF-protected API.
export function watchLive(
  url: string,
  request: (path: string, body: unknown) => Promise<{ ticket: string }>,
  peer: string | undefined,
  signal: (event: Signal) => void,
  offline: (status?: number) => void,
) {
  let ended = false,
    epoch = 0,
    failures = 0;
  let current: WebSocket | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function stop() {
    epoch++;
    clearTimeout(timer);
    const old = current;
    current = undefined;
    old?.close();
  }
  async function connect() {
    if (ended || !isForeground() || typeof WebSocket === "undefined") return;
    const generation = ++epoch;
    const lost = (status?: number) => {
      if (ended || generation !== epoch) return;
      stop();
      offline(status);
      if (![401, 403, 404].includes(status ?? 0))
        timer = setTimeout(
          connect,
          Math.min(60000, 2000 * 2 ** Math.min(failures++, 5)),
        );
    };
    try {
      const grant = await request("/live/ticket", peer ? { peer } : {});
      if (ended || generation !== epoch) return;
      const socket = new WebSocket(url.replace(/^http/, "ws") + "/v1/live");
      current = socket;
      timer = setTimeout(lost, 6500);
      socket.onopen = () => {
        if (epoch === generation) socket.send(grant.ticket);
      };
      socket.onmessage = (event) => {
        if (epoch !== generation || !isForeground()) return;
        clearTimeout(timer);
        failures = 0;
        timer = setTimeout(lost, 28000);
        try {
          signal(JSON.parse(String(event.data)));
        } catch {
          lost();
        }
      };
      socket.onclose = (event) =>
        lost(event.code === 4001 ? 401 : event.code === 4003 ? 403 : undefined);
      socket.onerror = () => lost();
    } catch (error: any) {
      lost(error.status);
    }
  }
  void connect();
  const unsub = listenForVisibility((visible) => {
    stop();
    if (visible) void connect();
    else offline();
  });
  return () => {
    ended = true;
    unsub();
    stop();
  };
}
