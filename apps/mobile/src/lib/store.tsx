import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useMemo,
  useState,
} from "react";
import {
  browserAuth,
  apiHeaders,
  apiCredentials,
  resumeSession,
  sessionFromSignIn,
  checkSession,
} from "./auth";
import {
  restoreCredentials,
  saveCredentials,
  clearCredentials,
  saveServer,
} from "./storage";
import { defaultServer, connectionSettingsEnabled } from "./connection";
import { watchLive } from "./live";
import { isForeground, listenForResume } from "./lifecycle";
import { Person, State, Post } from "./types";
import { randomUUID } from "expo-crypto";
import { DiscoveryQueue, QueueState, SwipeAction } from "./discoveryQueue";
import { reconcile } from "./reconcile";
import { featured, projectDemo } from "./portraits";
import { DemoConfig } from "./demo";
import { clearGameDrafts } from "./gameDrafts";
import { clearGameConversations } from "./gameChatBridge";
const DEFAULT_URL = defaultServer;
type Store = {
  data: State | null;
  token: string | null;
  url: string;
  ready: boolean;
  bootstrapError: string;
  retryBootstrap: () => void;
  loading: boolean;
  notice: string;
  sessionError: string;
  sessionLoading: boolean;
  sessionKey: number;
  storageWarning: boolean;
  demoMode: boolean | null;
  demoConfig: DemoConfig | null;
  demoConfigError: string;
  loadDemoConfig: () => Promise<void>;
  resetDemo: () => Promise<void>;
  loadMoreMatches: () => Promise<void>;
  loadMoreStories: () => Promise<void>;
  clearSavedSignIn: () => Promise<void>;
  setUrl: (v: string) => void;
  toast: (s: string) => void;
  request: <T = any>(
    path: string,
    body?: unknown,
    method?: string,
    scope?: "start" | "social" | "chat",
  ) => Promise<T>;
  refresh: () => Promise<void>;
  patchPost: (id: string, value: Post | null) => void;
  swipeQueue: QueueState;
  swipeError: string;
  clearSwipeError: () => void;
  decideDiscovery: (
    person: Person,
    action: SwipeAction,
    session: number,
  ) => boolean;
  retryDiscovery: () => void;
  refillDiscovery: () => Promise<void>;
  discoveryMatches: Person[];
  dismissDiscoveryMatch: () => void;
  forgetDiscoveryDecision: (target?: string) => void;
  signIn: (path: string, body: unknown) => Promise<void>;
  signOut: () => Promise<void>;
};
const MediaSession = createContext<Pick<Store, "url" | "token" | "sessionKey">>(
  { url: "", token: null, sessionKey: 0 },
);
export const useMediaSession = () => useContext(MediaSession);
const Context = createContext<Store>(null as unknown as Store);
export const useStore = () => useContext(Context);
type Actions = Pick<
  Store,
  | "request"
  | "url"
  | "token"
  | "sessionKey"
  | "refresh"
  | "toast"
  | "patchPost"
  | "loadMoreMatches"
  | "loadMoreStories"
>;
const ActionsContext = createContext<Actions>(null as unknown as Actions);
export const useActions = () => useContext(ActionsContext);
type Slice<K extends keyof State> = Actions & { data: Pick<State, K> | null };
type Account = Slice<"me" | "features"> &
  Pick<Store, "ready" | "demoMode" | "signOut" | "resetDemo"> & {
    unread: number;
  };
const AccountContext = createContext<Account>(null as unknown as Account);
export const useAccount = () => useContext(AccountContext);
type Conversation = Slice<"me" | "features" | "games"> & { live: boolean };
const ConversationContext = createContext<Conversation>(
  null as unknown as Conversation,
);
export const useConversationStore = () => useContext(ConversationContext);
type Feed = Slice<"me" | "matches" | "feed" | "partial">;
const FeedContext = createContext<Feed>(null as unknown as Feed);
export const useFeed = () => useContext(FeedContext);
type Social = Slice<
  | "me"
  | "matches"
  | "partial"
  | "stories"
  | "storiesNextCursor"
  | "matchesNextCursor"
>;
const SocialContext = createContext<Social>(null as unknown as Social);
export const useSocialStore = () => useContext(SocialContext);
type Deck = Slice<"discover" | "me" | "undoId" | "features"> &
  { unreadNotifications: number } &
  Pick<
    Store,
    | "demoMode"
    | "swipeQueue"
    | "swipeError"
    | "clearSwipeError"
    | "decideDiscovery"
    | "retryDiscovery"
    | "refillDiscovery"
    | "discoveryMatches"
    | "dismissDiscoveryMatch"
    | "forgetDiscoveryDecision"
  >;
const DeckContext = createContext<Deck>(null as unknown as Deck);
export const useDeck = () => useContext(DeckContext);
export function Provider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null),
    [url, setUrlValue] = useState(DEFAULT_URL),
    [data, setData] = useState<State | null>(null),
    [ready, setReady] = useState(false),
    [loading, setLoading] = useState(false),
    [notice, setNotice] = useState("");
  const [sessionError, setSessionError] = useState("");
  const [sessionLoading, setSessionLoading] = useState(false);
  const [sessionKey, setSessionKey] = useState(0);
  const [storageWarning, setStorageWarning] = useState(false);
  const [bootstrapError, setBootstrapError] = useState("");
  const [bootstrapAttempt, setBootstrapAttempt] = useState(0);
  const retryBootstrap = () => {
    setReady(false);
    setBootstrapError("");
    setBootstrapAttempt((n) => n + 1);
  };
  const [demoMode, setDemoMode] = useState<boolean | null>(null);
  const [demoConfig, setDemoConfig] = useState<DemoConfig | null>(null);
  const [demoConfigError, setDemoConfigError] = useState("");
  const credentialWrites = useRef<Promise<unknown>>(Promise.resolve());
  const persistCredentials = useCallback((write: () => Promise<void>) => {
    const pending = credentialWrites.current.catch(() => {}).then(write);
    credentialWrites.current = pending;
    return pending;
  }, []);
  const [swipeQueue, setSwipeQueue] = useState<QueueState>({
    count: 0,
    error: "",
    retryAt: 0,
  });
  const [swipeError, setSwipeError] = useState("");
  const [discoveryMatches, setDiscoveryMatches] = useState<Person[]>([]);
  const decisions = useRef(new Set<string>());
  const swipeWorker = useRef<DiscoveryQueue<Person> | null>(null);
  const refillFlight = useRef<Promise<void> | null>(null);
  const refreshSequence = useRef(0);
  const tokenRef = useRef<string | null>(null);
  const urlRef = useRef(DEFAULT_URL);
  const epoch = useRef(0);
  const accountRef = useRef<string | undefined>(undefined);
  const reads = useRef(new Map<string, Promise<any>>());
  const dataRef = useRef<State | null>(null);
  const loadedPages = useRef({ matches: 1, stories: 1 });
  const pageFlights = useRef(new Map<string, Promise<void>>());
  useEffect(() => {
    dataRef.current = data;
  }, [data]);
  const refreshFlight = useRef<Promise<void> | null>(null);
  const refreshQueued = useRef(false);
  const toast = useCallback((s: string) => setNotice(s), []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        {
          const saved = await restoreCredentials(DEFAULT_URL);
          const server = saved.server;
          const restored = browserAuth
            ? await resumeSession(server)
            : saved.session;
          if (!mounted) return;
          urlRef.current = server;
          setUrlValue(server);
          tokenRef.current = restored;
          setToken(tokenRef.current);
        }
      } catch {
        if (mounted) {
          if (browserAuth)
            setBootstrapError(
              "We couldn’t restore your sign-in. Check your connection and try again.",
            );
          else
            toast(
              "Could not restore your saved sign-in. Please sign in again.",
            );
        }
      } finally {
        if (mounted) setReady(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [toast, bootstrapAttempt]);
  const saveToken = useCallback(
    async (t: string | null) => {
      const started = epoch.current,
        server = urlRef.current;
      if (t) {
        await persistCredentials(async () => {
          if (started !== epoch.current || server !== urlRef.current)
            throw new Error("Your session changed. Please sign in again.");
          await saveCredentials(server, t);
        });
        if (started !== epoch.current || server !== urlRef.current)
          throw new Error("Your session changed. Please sign in again.");
      }
      if (t) setStorageWarning(false);
      epoch.current++;
      swipeWorker.current?.reset();
      decisions.current.clear();
      dataRef.current = null;
      setDiscoveryMatches([]);
      setSwipeError("");
      setSessionKey((value) => value + 1);
      reads.current.clear();
      loadedPages.current = { matches: 1, stories: 1 };
      pageFlights.current.clear();
      if (!t || t !== tokenRef.current) {
        const previousAccount = accountRef.current;
        accountRef.current = undefined;
        clearGameConversations(previousAccount);
        void clearGameDrafts(previousAccount).catch(() =>
          toast(
            "Could not clear saved game drafts. Please retry signing out before closing the app.",
          ),
        );
      }
      tokenRef.current = t;
      setToken(t);
      setData(null);
      setSessionError("");
      if (!t) {
        try {
          await persistCredentials(async () => {
            await clearCredentials();
          });
          setStorageWarning(false);
        } catch {
          setStorageWarning(true);
        }
      }
    },
    [toast, persistCredentials],
  );
  const setUrl = (s: string) => {
    if (!connectionSettingsEnabled) return;
    const value = s.trim().replace(/\/$/, "");
    try {
      const parsed = new URL(value);
      if (
        !["http:", "https:"].includes(parsed.protocol) ||
        parsed.username ||
        parsed.password ||
        parsed.search ||
        parsed.hash ||
        parsed.pathname !== "/"
      )
        throw new Error();
    } catch {
      toast("Enter a server address such as http://10.0.2.2:4100.");
      return;
    }
    if (value === urlRef.current) return;
    setDemoMode(null);
    setDemoConfig(null);
    setDemoConfigError("");
    urlRef.current = value;
    // A bearer token belongs to its server and must never follow an address change.
    void saveToken(null);
    setUrlValue(value);
    void persistCredentials(() => saveServer(value)).catch(() =>
      toast("Server changed for this session. Could not save the address."),
    );
  };
  const request = useCallback(
    <T = any,>(
      path: string,
      body?: unknown,
      method?: string,
      scope?: "start" | "social" | "chat",
    ): Promise<T> => {
      const started = epoch.current,
        server = urlRef.current;
      const requestToken = tokenRef.current;
      const verb = method || (body === undefined ? "GET" : "POST");
      const key = `${started}:${server}:${path}:${scope ?? ""}`;
      if (verb !== "GET") reads.current.clear();
      if (verb === "GET" && reads.current.has(key))
        return reads.current.get(key)!;
      const run = async (): Promise<T> => {
        const controller = new AbortController(),
          timer = setTimeout(
            () => controller.abort(),
            path === "/demo/reset" ? 120000 : 15000,
          );
        try {
          const response = await fetch(server + "/v1" + path, {
            method: verb,
            credentials: apiCredentials,
            headers: {
              "Content-Type": "application/json",
              ...apiHeaders(requestToken),
              ...(scope ? { "X-Sangai-State": scope } : {}),
            },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: controller.signal,
          });
          if (!path.startsWith("/auth/")) checkSession(response, requestToken);
          let result: any;
          try {
            result = await response.json();
          } catch {
            result = null;
          }
          if (!response.ok) {
            if (
              response.status === 401 &&
              started === epoch.current &&
              server === urlRef.current &&
              requestToken &&
              requestToken === tokenRef.current
            ) {
              await saveToken(null);
              setData(null);
            }
            const error = new Error(
              result?.message ||
                "Could not complete that action. Please try again.",
            ) as Error & { status: number; retryAfter?: number };
            error.status = response.status;
            error.retryAfter =
              Number(response.headers.get("Retry-After")) || undefined;
            throw error;
          }
          if (result === null)
            throw new Error(
              "The server response could not load. Please try again.",
            );
          if (
            started !== epoch.current ||
            server !== urlRef.current ||
            requestToken !== tokenRef.current
          ) {
            const error = new Error(
              "Your session changed. Please reopen this screen.",
            );
            error.name = "SessionChangedError";
            throw error;
          }
          return result;
        } catch (e: any) {
          if (
            e?.name === "BrowserSessionChangedError" &&
            started === epoch.current
          ) {
            await saveToken(null);
            setReady(false);
            setBootstrapAttempt((n) => n + 1);
          }
          if (
            e?.name === "AbortError" ||
            /fetch failed|failed to fetch|network request failed|ConnectException|ECONNREFUSED/i.test(
              String(e?.message || ""),
            )
          )
            throw new Error(
              "Cannot reach the beta server. Check your connection and try again.",
            );
          throw e;
        } finally {
          clearTimeout(timer);
        }
      };
      const pending = run();
      if (verb === "GET") {
        reads.current.set(key, pending);
        void pending
          .finally(() => {
            if (reads.current.get(key) === pending) reads.current.delete(key);
          })
          .catch(() => {});
      }
      return pending;
    },
    [saveToken],
  );
  const syncState = useCallback(
    (
      onDiscover?: () => void,
      mode: "full" | "check" | "social" = "full",
    ): Promise<void> => {
      if (!tokenRef.current) return Promise.resolve();
      if (refreshFlight.current) {
        refreshQueued.current = true;
        return refreshFlight.current;
      }
      const run = async () => {
        do {
          refreshQueued.current = false;
          const started = epoch.current;
          const sequence = ++refreshSequence.current;
          const initial = !dataRef.current;
          const revision = dataRef.current?.revision;
          const check = mode === "check" && revision;
          const social = mode === "social" && !initial;
          mode = "full";
          if (initial) setSessionLoading(true);
          try {
            type Snapshot = State & {
              socialOnly?: boolean;
              unchanged?: boolean;
            };
            let next = await request<Snapshot>(
              check ? "/state?since=" + encodeURIComponent(check) : "/state",
              undefined,
              "GET",
              initial ? "start" : social ? "social" : undefined,
            );
            if (next.unchanged && check) continue;
            if (
              social &&
              next.socialOnly &&
              dataRef.current?.me.id === next.me.id
            ) {
              next.discover = dataRef.current.discover;
              next.undoId = dataRef.current.undoId;
            }
            // Older servers have thirty fixtures and an eight-card first page.
            // Only request additional eligible candidates if the first page
            // contains no featured profile. Never invent or unhide a candidate.
            if (
              next.me.demo &&
              featured(next.me) &&
              next.discover.length >= 8 &&
              !next.discover.some(featured)
            ) {
              let cursor: string | null = null;
              for (let i = 0; i < 3; i++) {
                const page: {
                  items: State["discover"];
                  nextCursor: string | null;
                } = await request(
                  `/discovery?limit=10` +
                    (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""),
                );
                next.discover = page.items.filter(featured);
                cursor = page.nextCursor;
                if (next.discover.length || !cursor) break;
              }
            }
            // Only servers advertising a partial snapshot need the second read.
            // Keep the active swipe deck intact while the other tabs hydrate.
            if (next.partial) {
              if (
                started !== epoch.current ||
                sequence !== refreshSequence.current
              )
                continue;
              const firstRevision = next.revision;
              const first = projectDemo(next);
              accountRef.current = first.me.id;
              dataRef.current = first;
              setData(first);
              onDiscover?.();
              setSessionLoading(false);
              setSessionError("");
              next = await request<Snapshot>(
                "/state",
                undefined,
                "GET",
                "social",
              );
              if (
                started !== epoch.current ||
                sequence !== refreshSequence.current
              )
                continue;
              if (firstRevision && next.revision !== firstRevision)
                refreshQueued.current = true;
              if (next.socialOnly && dataRef.current?.me.id === next.me.id) {
                next.discover = dataRef.current.discover;
                next.undoId = dataRef.current.undoId;
              }
            }
            // Refresh all pages the user explicitly opened. Re-projecting through
            // the server drops revoked people/stories rather than retaining stale
            // cached tail pages after a block, expiry or preference change.
            for (const kind of ["matches", "stories"] as const) {
              const cursorKey =
                kind === "matches" ? "matchesNextCursor" : "storiesNextCursor";
              for (
                let page = 1;
                page < loadedPages.current[kind] && next[cursorKey];
                page++
              ) {
                const params = new URLSearchParams(
                  next[cursorKey] as Record<string, string>,
                );
                const more = await request<{ items: any[]; nextCursor: any }>(
                  `/${kind}?limit=30&${params}`,
                );
                (next[kind] as any[]) = [
                  ...new Map(
                    [...next[kind], ...more.items].map((item) => [
                      item.id,
                      item,
                    ]),
                  ).values(),
                ];
                next[cursorKey] = more.nextCursor;
              }
            }
            if (
              started === epoch.current &&
              sequence === refreshSequence.current
            ) {
              accountRef.current = next.me.id;
              const projected = projectDemo(next);
              projected.discover = projected.discover.filter(
                (p) => !decisions.current.has(p.id),
              );
              const current = dataRef.current;
              const stable =
                current?.me.id === projected.me.id
                  ? reconcile(current, projected)
                  : projected;
              dataRef.current = stable;
              setData(stable);
              setSessionError("");
            }
          } catch (e: any) {
            if (
              started === epoch.current &&
              sequence === refreshSequence.current
            ) {
              setSessionError(e.message);
              if (e.name !== "SessionChangedError") toast(e.message);
            }
          } finally {
            if (sequence === refreshSequence.current) setSessionLoading(false);
          }
        } while (refreshQueued.current && tokenRef.current);
      };
      const pending = run().finally(() => {
        refreshFlight.current = null;
      });
      refreshFlight.current = pending;
      return pending;
    },
    [request, toast],
  );
  const refresh = useCallback(() => syncState(), [syncState]);
  const refillDiscovery = useCallback((): Promise<void> => {
    if (!tokenRef.current || !dataRef.current) return Promise.resolve();
    if (refillFlight.current) return refillFlight.current;
    const started = epoch.current;
    const sequence = refreshSequence.current;
    const pending = (async () => {
      const items: Person[] = [];
      let cursor: string | null = null;
      // Skip speculative pending decisions without waiting for their writes.
      for (let page = 0; page < 3; page++) {
        const result: { items: Person[]; nextCursor: string | null } =
          await request(
            "/discovery?limit=10" +
              (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""),
          );
        items.push(...result.items.filter((p) => !decisions.current.has(p.id)));
        cursor = result.nextCursor;
        if (items.length >= 8 || !cursor) break;
      }
      if (started !== epoch.current || sequence !== refreshSequence.current)
        return;
      setData((current) => {
        if (!current) return current;
        const next = {
          ...current,
          discover: [
            ...new Map(
              [...current.discover, ...items]
                .filter((p) => !decisions.current.has(p.id))
                .map((p) => [p.id, p]),
            ).values(),
          ],
        };
        dataRef.current = next;
        return next;
      });
    })()
      .catch(() => {
        // The existing stack stays usable. Retry from an empty deck or on resume.
      })
      .finally(() => {
        if (refillFlight.current === pending) refillFlight.current = null;
      });
    refillFlight.current = pending;
    return pending;
  }, [request]);
  const queueOptions = {
    refill: refillDiscovery,
    send: (decision: import("./discoveryQueue").SwipeDecision<Person>) =>
      request<import("./discoveryQueue").SwipeReceipt>(
        "/discovery/" + decision.person.id,
        { action: decision.action, clientId: decision.clientId },
      ),
    changed: setSwipeQueue,
    accepted: (
      decision: import("./discoveryQueue").SwipeDecision<Person>,
      receipt: import("./discoveryQueue").SwipeReceipt,
    ) => {
      setData((current) =>
        current?.me.id === decision.actor
          ? { ...current, undoId: receipt.matched ? null : receipt.id }
          : current,
      );
      if (receipt.matched)
        setDiscoveryMatches((current) => [...current, decision.person]);
    },
    rejected: (
      rejected: import("./discoveryQueue").SwipeDecision<Person>[],
      error: Error,
    ) => {
      for (const decision of rejected)
        decisions.current.delete(decision.person.id);
      const actor = rejected[0]?.actor;
      setData((current) => {
        if (current?.me.id !== actor) return current;
        const next = {
          ...current,
          discover: [
            ...new Map(
              [...rejected.map((d) => d.person), ...current.discover].map(
                (p) => [p.id, p],
              ),
            ).values(),
          ],
        };
        dataRef.current = next;
        return next;
      });
      setSwipeError(error.message);
      void refresh();
    },
    drained: () => {
      // One last attempt if pending writes hid every remaining candidate.
      if (!dataRef.current?.discover.length) void refillDiscovery();
    },
  };
  const queueOptionsRef = useRef(queueOptions);
  useEffect(() => {
    queueOptionsRef.current = queueOptions;
  });
  const decideDiscovery = useCallback(
    (person: Person, action: SwipeAction, session: number) => {
      if (session !== epoch.current) return false;
      const actor = dataRef.current?.me.id;
      if (
        !actor ||
        dataRef.current?.discover[0]?.id !== person.id ||
        decisions.current.has(person.id)
      )
        return false;
      if (!swipeWorker.current) {
        swipeWorker.current = new DiscoveryQueue<Person>({
          send: (d) => queueOptionsRef.current.send(d),
          changed: (s) => queueOptionsRef.current.changed(s),
          accepted: (d, r) => queueOptionsRef.current.accepted(d, r),
          rejected: (d, e) => queueOptionsRef.current.rejected(d, e),
          drained: () => queueOptionsRef.current.drained(),
        });
      }
      decisions.current.add(person.id);
      if (
        !swipeWorker.current.enqueue({
          actor,
          person,
          action,
          clientId: randomUUID(),
        })
      ) {
        decisions.current.delete(person.id);
        return false;
      }
      // Warm a batch at the low-water mark even if the first write is slow.
      // A refill merges with the stack and filters pending IDs again on arrival.
      if (dataRef.current.discover.length <= 5)
        void queueOptionsRef.current.refill();
      setData((current) => {
        if (current?.me.id !== actor) return current;
        const next = {
          ...current,
          discover: current.discover.filter((p) => p.id !== person.id),
        };
        dataRef.current = next;
        return next;
      });
      return true;
    },
    [],
  );
  const loadMorePage = useCallback(
    (kind: "matches" | "stories"): Promise<void> => {
      const cursorKey =
        kind === "matches" ? "matchesNextCursor" : "storiesNextCursor";
      const cursor = dataRef.current?.[cursorKey];
      if (!cursor) return Promise.resolve();
      const existing = pageFlights.current.get(kind);
      if (existing) return existing;
      const started = epoch.current;
      const startedSequence = refreshSequence.current;
      const pending = (async () => {
        const params = new URLSearchParams(cursor as Record<string, string>);
        const page = await request<{ items: any[]; nextCursor: any }>(
          `/${kind}?limit=30&${params}`,
        );
        if (started !== epoch.current) return;
        loadedPages.current[kind]++;
        // An older page cannot append people/media that a newer bootstrap
        // already revoked. Preserve the requested depth and re-read it through
        // the current server projection instead of committing the stale page.
        if (startedSequence !== refreshSequence.current) {
          await refresh();
          return;
        }
        setData((current) => {
          if (
            !current ||
            started !== epoch.current ||
            startedSequence !== refreshSequence.current
          )
            return current;
          return projectDemo({
            ...current,
            [kind]: [
              ...new Map(
                [...current[kind], ...page.items].map((item) => [
                  item.id,
                  item,
                ]),
              ).values(),
            ],
            [cursorKey]: page.nextCursor,
          });
        });
        if (refreshFlight.current) {
          refreshQueued.current = true;
        }
      })().finally(() => {
        if (pageFlights.current.get(kind) === pending)
          pageFlights.current.delete(kind);
      });
      pageFlights.current.set(kind, pending);
      return pending;
    },
    [request, refresh],
  );
  const loadDemoConfig = useCallback(async () => {
    const server = urlRef.current;
    try {
      const config = await request<DemoConfig>("/demo/config");
      if (server !== urlRef.current) return;
      setDemoMode(config.enabled === true);
      setDemoConfig(config);
      setDemoConfigError("");
    } catch (e: any) {
      if (server !== urlRef.current) return;
      // A session switch can invalidate a concurrent public read; retry it via
      // the same request guard instead of displaying a misleading offline state.
      if (e.name === "SessionChangedError") return;
      setDemoConfigError(e.message);
    }
  }, [request]);
  useEffect(() => {
    if (!ready) return;
    const initial = setTimeout(() => void loadDemoConfig(), 0);
    return () => clearTimeout(initial);
  }, [ready, url, loadDemoConfig]);
  useEffect(() => {
    if (!token) return;
    const first = setTimeout(() => {
      if (!refreshFlight.current && !dataRef.current) void refresh();
    }, 0);
    const unsubscribe = listenForResume(() => void refresh());
    return () => {
      clearTimeout(first);
      unsubscribe();
    };
  }, [token, refresh]);
  const hasLive = !!data?.revision && !!(data.me.demo || data.me.onboarded_at);
  useEffect(() => {
    if (!token) return;
    let online = false,
      lastFull = Date.now(),
      force = false;
    let debounce: ReturnType<typeof setTimeout> | undefined;
    const close = hasLive
      ? watchLive(
          url,
          request,
          undefined,
          (event) => {
            online = true;
            if (!event.revision || event.revision === dataRef.current?.revision)
              return;
            if (event.mode !== "social") force = true;
            if (!debounce)
              debounce = setTimeout(() => {
                debounce = undefined;
                if (isForeground())
                  void syncState(undefined, force ? "check" : "social");
                force = false;
              }, 300);
          },
          (status) => {
            online = false;
            if (status === 401 || status === 403) void refresh();
          },
        )
      : undefined;
    const timer = setInterval(() => {
      if (!isForeground() || refreshFlight.current) return;
      // Wall-clock expiry, changed eligibility and lost events need a periodic
      // authoritative reconciliation even on an otherwise silent connection.
      if (Date.now() - lastFull >= 60000) {
        lastFull = Date.now();
        void refresh();
      } else if (!online) void syncState(undefined, "check");
    }, 12000);
    return () => {
      clearTimeout(debounce);
      clearInterval(timer);
      close?.();
    };
  }, [token, sessionKey, url, refresh, request, syncState, hasLive]);
  const signIn = async (path: string, body: unknown) => {
    setLoading(true);
    try {
      const result = await request<{ token?: string; csrfToken?: string }>(
        path,
        body,
      );
      await saveToken(sessionFromSignIn(result));
      // Allow the sign-in route to navigate when the first card is ready.
      // Existing servers and onboarding still resolve after the full response.
      await new Promise<void>((resolve, reject) => {
        void syncState(resolve).then(resolve, reject);
      });
    } finally {
      setLoading(false);
    }
  };
  const signOut = useCallback(async () => {
    if (browserAuth) {
      // A failed request cannot clear an HttpOnly cookie. Keep the account
      // visible and let the user retry instead of claiming persistent logout.
      try {
        if (tokenRef.current) await request("/logout", {});
      } catch (error) {
        toast("Could not sign out. Reconnect and try again.");
        throw error;
      }
      await saveToken(null);
      return;
    }
    try {
      if (tokenRef.current) await request("/logout", {});
    } finally {
      await saveToken(null);
      setData(null);
    }
  }, [request, saveToken, toast]);
  const currentUser = data?.me;
  const resetDemo = useCallback(async () => {
    if (!demoMode || !currentUser?.demo)
      throw new Error("Enter a demo profile first.");
    const account = currentUser.id;
    await request("/demo/reset", { confirm: true });
    clearGameConversations(account);
    void clearGameDrafts(account).catch(() =>
      toast(
        "The demo world was restored, but saved game drafts could not be cleared on this device.",
      ),
    );
    // Retain the server identity while invalidating every old account projection
    // and remounting Chat/game screens after the shared world is restored.
    epoch.current++;
    swipeWorker.current?.reset();
    decisions.current.clear();
    setDiscoveryMatches([]);
    setSwipeError("");
    setSessionKey((value) => value + 1);
    reads.current.clear();
    loadedPages.current = { matches: 1, stories: 1 };
    pageFlights.current.clear();
    dataRef.current = null;
    setData(null);
    await refresh();
    toast("Demo restored. Your sample profiles are ready.");
  }, [demoMode, currentUser, refresh, request, toast]);
  const media = useMemo(
    () => ({ url, token, sessionKey }),
    [url, token, sessionKey],
  );
  const {
    me,
    features,
    games,
    matches,
    stories,
    storiesNextCursor,
    matchesNextCursor,
    partial,
    discover,
    undoId,
  } = data ?? {};
  const owner = me?.id;
  const actions = useMemo<Actions>(
    () => ({
      url,
      token,
      sessionKey,
      request,
      refresh,
      toast,
      loadMoreMatches: () => loadMorePage("matches"),
      loadMoreStories: () => loadMorePage("stories"),
      patchPost: (id, value) => {
        if (token !== tokenRef.current || owner !== accountRef.current) return;
        setData((current) => {
          if (!current || !current.feed.some((p) => p.id === id))
            return current;
          const next = {
            ...current,
            feed: value
              ? current.feed.map((p) => (p.id === id ? value : p))
              : current.feed.filter((p) => p.id !== id),
          };
          dataRef.current = next;
          return next;
        });
        // A request started before the write could still return its old snapshot.
        if (refreshFlight.current) refreshQueued.current = true;
      },
    }),
    [url, token, sessionKey, request, refresh, toast, loadMorePage, owner],
  );
  const unread = useMemo(
    () =>
      matches?.reduce((count, match) => count + (match.unread || 0), 0) ?? 0,
    [matches],
  );
  const account = useMemo<Account>(
    () => ({
      ...actions,
      signOut,
      resetDemo,
      demoMode,
      ready,
      unread,
      data: me ? { me, features } : null,
    }),
    [actions, signOut, resetDemo, demoMode, ready, unread, me, features],
  );
  const conversation = useMemo<Conversation>(
    () => ({
      ...actions,
      live: hasLive,
      data: me && games ? { me, features, games } : null,
    }),
    [actions, hasLive, me, features, games],
  );
  const feed = data?.feed;
  const moments = useMemo<Feed>(
    () => ({
      ...actions,
      data: me && matches && feed ? { me, matches, feed, partial } : null,
    }),
    [actions, me, matches, feed, partial],
  );
  const social = useMemo<Social>(
    () => ({
      ...actions,
      data:
        me && matches && stories
          ? {
              me,
              matches,
              stories,
              storiesNextCursor,
              matchesNextCursor,
              partial,
            }
          : null,
    }),
    [
      actions,
      me,
      matches,
      stories,
      storiesNextCursor,
      matchesNextCursor,
      partial,
    ],
  );
  const deckActions = useMemo<
    Pick<
      Deck,
      | "swipeQueue"
      | "swipeError"
      | "clearSwipeError"
      | "decideDiscovery"
      | "retryDiscovery"
      | "refillDiscovery"
      | "discoveryMatches"
      | "dismissDiscoveryMatch"
      | "forgetDiscoveryDecision"
    >
  >(
    () => ({
      swipeQueue,
      swipeError,
      clearSwipeError: () => setSwipeError(""),
      decideDiscovery,
      retryDiscovery: () => swipeWorker.current?.retry(),
      refillDiscovery,
      discoveryMatches,
      dismissDiscoveryMatch: () =>
        setDiscoveryMatches((current) => current.slice(1)),
      forgetDiscoveryDecision: (target) => {
        refreshSequence.current++;
        if (target) decisions.current.delete(target);
        else decisions.current.clear();
      },
    }),
    [
      swipeQueue,
      swipeError,
      decideDiscovery,
      refillDiscovery,
      discoveryMatches,
    ],
  );
  const notifications = data?.notifications;
  const unreadNotifications = useMemo(
    () => notifications?.reduce((count, n) => (n.read ? count : count + 1), 0) ?? 0,
    [notifications],
  );
  const deck = useMemo<Deck>(
    () => ({
      ...actions,
      ...deckActions,
      unreadNotifications,
      demoMode,
      data:
        me && discover
          ? { me, features, discover, undoId: undoId ?? null }
          : null,
    }),
    [actions, deckActions, unreadNotifications, demoMode, me, features, discover, undoId],
  );
  return (
    <ActionsContext.Provider value={actions}>
      <AccountContext.Provider value={account}>
        <ConversationContext.Provider value={conversation}>
          <FeedContext.Provider value={moments}>
            <SocialContext.Provider value={social}>
              <DeckContext.Provider value={deck}>
                <MediaSession.Provider value={media}>
                  <Context.Provider
                    value={{
                      data,
                      token,
                      url,
                      ready,
                      bootstrapError,
                      retryBootstrap,
                      loading,
                      notice,
                      sessionError,
                      sessionLoading,
                      sessionKey,
                      storageWarning,
                      demoMode,
                      demoConfig,
                      demoConfigError,
                      loadDemoConfig,
                      resetDemo,
                      loadMoreMatches: () => loadMorePage("matches"),
                      loadMoreStories: () => loadMorePage("stories"),
                      clearSavedSignIn: () => saveToken(null),
                      setUrl,
                      toast,
                      request,
                      refresh,
                      patchPost: actions.patchPost,
                      ...deckActions,
                      signIn,
                      signOut,
                    }}
                  >
                    {children}
                  </Context.Provider>
                </MediaSession.Provider>
              </DeckContext.Provider>
            </SocialContext.Provider>
          </FeedContext.Provider>
        </ConversationContext.Provider>
      </AccountContext.Provider>
    </ActionsContext.Provider>
  );
}
