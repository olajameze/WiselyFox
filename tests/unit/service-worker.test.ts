import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

type CacheKey = string | { url: string };
type WorkerEvent = {
  request?: { method: string; url: string; mode: string };
  respondWith?: (response: Promise<Response> | Response) => void;
  waitUntil?: (promise: Promise<unknown>) => void;
};
type WorkerListener = (event: unknown) => void;

const serviceWorkerSource = readFileSync(resolve(process.cwd(), "public", "sw.js"), "utf8");

function cacheKey(key: CacheKey) {
  return typeof key === "string" ? key : key.url;
}

function createWorker(
  fetcher: (request: unknown) => Promise<Response> = async () => new Response("online"),
) {
  const listeners = new Map<string, WorkerListener>();
  const responses = new Map<string, Response>();
  const deletedCaches: string[] = [];

  const cache = {
    addAll: vi.fn(async (paths: string[]) => {
      void paths;
    }),
    match: vi.fn(async (key: CacheKey) => responses.get(cacheKey(key))),
    put: vi.fn(async (key: CacheKey, response: Response) => {
      responses.set(cacheKey(key), response);
    }),
  };
  const caches = {
    open: vi.fn(async () => cache),
    keys: vi.fn(async () => ["wiselyfox-v6", "wiselyfox-pwa-v6", "unrelated-cache"]),
    delete: vi.fn(async (name: string) => {
      deletedCaches.push(name);
      return true;
    }),
  };
  const self = {
    addEventListener: (name: string, listener: WorkerListener) => {
      listeners.set(name, listener);
    },
    skipWaiting: vi.fn(async () => undefined),
    location: { origin: "https://wiselyfox.test" },
    clients: {
      claim: vi.fn(async () => undefined),
      matchAll: vi.fn(async () => []),
      openWindow: vi.fn(async () => undefined),
    },
    registration: {
      showNotification: vi.fn(async () => undefined),
    },
  };

  runInNewContext(serviceWorkerSource, { self, caches, fetch: fetcher, URL, Response });

  return { listeners, cache, caches, deletedCaches, responses };
}

async function dispatchLifecycle(listener: WorkerListener | undefined): Promise<void> {
  const pending: Promise<unknown>[] = [];
  listener?.({
    waitUntil: (promise: Promise<unknown>) => pending.push(promise),
  } satisfies WorkerEvent);
  await Promise.all(pending);
}

async function dispatchFetch(
  listener: WorkerListener | undefined,
  request: NonNullable<WorkerEvent["request"]>,
) {
  let responsePromise: Promise<Response> | undefined;
  const pending: Promise<unknown>[] = [];

  listener?.({
    request,
    respondWith: (response: Promise<Response> | Response) => {
      responsePromise = Promise.resolve(response);
    },
    waitUntil: (promise: Promise<unknown>) => pending.push(promise),
  } satisfies WorkerEvent);

  if (!responsePromise) return undefined;
  const response = await responsePromise;
  await Promise.all(pending);
  return response;
}

describe("service worker cache isolation", () => {
  it("precaches only the generic offline page and public static assets", async () => {
    const worker = createWorker();
    await dispatchLifecycle(worker.listeners.get("install"));

    const precache = worker.cache.addAll.mock.calls[0]?.[0] ?? [];
    expect(precache).toContain("/offline.html");
    expect(precache).toContain("/icons/icon-192.png");
    expect(precache).not.toContain("/");
    expect(precache).not.toContain("/login");
    expect(precache).not.toContain("/learn/offline");
    expect(precache).not.toContain("/learn/rewards");
    expect(precache.some((path) => path.startsWith("/parent"))).toBe(false);
    expect(precache.some((path) => path.startsWith("/admin"))).toBe(false);
    expect(precache.some((path) => path.startsWith("/tutor"))).toBe(false);
  });

  it("never caches a private navigation and uses only the generic offline fallback", async () => {
    const fetcher = vi.fn(async (request: unknown) => {
      void request;
      return new Response("private account page");
    });
    const worker = createWorker(fetcher);
    const request = {
      method: "GET",
      url: "https://wiselyfox.test/parent/dashboard",
      mode: "navigate",
    };

    const onlineResponse = await dispatchFetch(worker.listeners.get("fetch"), request);
    expect(await onlineResponse?.text()).toBe("private account page");
    expect(worker.cache.put).not.toHaveBeenCalled();

    worker.responses.set("/offline.html", new Response("generic offline page"));
    fetcher.mockRejectedValueOnce(new Error("network unavailable"));

    const offlineResponse = await dispatchFetch(worker.listeners.get("fetch"), request);
    expect(await offlineResponse?.text()).toBe("generic offline page");
    expect(worker.cache.match).toHaveBeenCalledTimes(1);
    expect(worker.cache.match).toHaveBeenCalledWith("/offline.html");
    expect(worker.cache.put).not.toHaveBeenCalled();
  });

  it("removes old WiselyFox page caches without deleting unrelated origin caches", async () => {
    const worker = createWorker();
    await dispatchLifecycle(worker.listeners.get("activate"));

    expect(worker.deletedCaches).toEqual(["wiselyfox-v6", "wiselyfox-pwa-v6"]);
    expect(worker.deletedCaches).not.toContain("unrelated-cache");
  });
});
