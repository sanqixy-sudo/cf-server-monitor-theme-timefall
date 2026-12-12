import { createApp, h, ref } from "vue";
import { createRouter, createWebHashHistory } from "vue-router";
import { ApiError, assertSaved, json, num, saveBody, site, socketURL, str, stream } from "./bridge";
import type { Adapter, Feed, Fleet, Row } from "./bridge";
import { cfCards, cfSeries, convert, mergeSamples } from "./cf-data";

const meta = document.querySelector<HTMLMetaElement>('meta[name="apiBase"]');
const origins = Array.from(new Set((meta?.content || location.origin).split(",").map(raw => {
  const url = new URL(raw.trim() || location.origin);
  if (url.protocol !== "https:" && url.origin !== location.origin && !["localhost", "127.0.0.1"].includes(url.hostname))
    throw new Error("API_BASE must use HTTPS");
  return url.origin;
})));
const admin = origins[0] + "/admin#/admin";
const View = { render: () => null };
const router = createRouter({
  history: createWebHashHistory(),
  routes: [{ path: "/", component: View }, { path: "/server/:id", component: View },
    { path: "/:any(.*)*", redirect: "/" }],
});
const notice = ref(""), paused = ref(false);
const action = ref<(() => void) | null>(null);
function show(message: string, retry?: () => void) {
  notice.value = message;
  action.value = retry ?? null;
}
function read(key: string) {
  try { return localStorage.getItem(key) || ""; } catch { return ""; }
}
function write(key: string, value: string) {
  try { if (value) localStorage.setItem(key, value); else localStorage.removeItem(key); } catch { /* session only */ }
}
let widget: Promise<void> | undefined;
async function challenge(key: string) {
  if (!key) throw new Error("Turnstile site key missing");
  if (!widget) widget = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Turnstile unavailable"));
    document.head.append(script);
  });
  await widget;
  const box = document.createElement("dialog");
  box.className = "tf-challenge";
  document.body.append(box);
  box.showModal();
  try {
    return await new Promise<string>((resolve, reject) => {
      box.oncancel = () => reject(new Error("Verification cancelled"));
      (window as any).turnstile.render(box, { sitekey: key, theme: "dark", callback: resolve,
        "error-callback": () => reject(new Error("Verification failed")) });
    });
  } finally { box.remove(); }
}

class Backend {
  config: Row = {};
  sys: Row = {};
  rows = new Map<string, Row>();
  stats?: { total: number; online: number };
  verified = "";
  base: string;
  index: number;
  constructor(base: string, index: number) {
    this.base = base;
    this.index = index;
  }
  get authKey() { return this.base === location.origin ? "jwt_token" : "jwt_token:" + this.base; }
  get verificationKey() { return "timefall.verified:" + this.base; }
  id(id: string) { return origins.length === 1 ? id : this.index + ":" + id; }
  async request(path: string, options: RequestInit = {}, token = "") {
    const headers = new Headers(options.headers);
    const jwt = read(this.authKey);
    if (jwt) headers.set("Authorization", "Bearer " + jwt);
    if (token) headers.set("X-Turnstile-Token", token);
    else if (this.verified) headers.set("X-Turnstile-Verified", this.verified);
    try {
      return await json(this.base + path, { ...options, headers });
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) { write(this.authKey, ""); location.assign(this.base + "/admin#/admin"); }
        if (error.status === 403) {
          this.verified = "";
          write(this.verificationKey, "");
          if (path !== "/api/config") show("验证已过期 · Verify again", () => location.reload());
        }
        if (error.status === 409) show("请先在原面板升级数据库 · Database upgrade required");
      }
      throw error;
    }
  }
  async initialize() {
    this.verified = read(this.verificationKey);
    let cfg: Row;
    try { cfg = await this.request("/api/config"); }
    catch (error) {
      if (!(error instanceof ApiError && error.status === 403)) throw error;
      cfg = await this.request("/api/config");
    }
    if (cfg.turnstile_enabled) {
      if (!cfg.verified) {
        this.verified = "";
        cfg = await this.request("/api/config", {}, await challenge(cfg.turnstile_site_key));
        if (!cfg.verified) throw new Error("Verification failed");
      }
      this.verified = cfg.turnstile_verified || this.verified;
    } else this.verified = "";
    write(this.verificationKey, this.verified);
    this.config = cfg;
    if (cfg.is_public === false && !cfg.authorization) {
      location.assign(this.base + "/admin#/admin");
      throw new Error("Sign in");
    }
  }
  merge(updates: Row[]) {
    for (const update of updates) {
      const row = this.rows.get(str(update.serverId));
      if (row && Array.isArray(update.samples)) mergeSamples(row, update.samples);
    }
  }
  async load(id: string, signal: AbortSignal) {
    const packet = await this.request(id ? "/api/server?id=" + encodeURIComponent(id) : "/api/servers");
    if (signal.aborted) return;
    this.rows.clear();
    for (const row of id ? [packet] : packet.servers) this.rows.set(str(row.id), row);
    this.stats = packet.stats;
    this.sys = { ...this.config, ...this.sys, ...packet.sysConfig };
    this.merge(packet.latestReportUpdates ?? []);
  }
  subscribe(id: string, feed: Feed) {
    const stops: (() => void)[] = [];
    const ids = Array.from(this.rows.keys());
    for (let i = 0; i < ids.length; i += 500) {
      const url = socketURL(this.base);
      url.searchParams.set("subscribe", id || "all");
      if (this.base !== location.origin && read(this.authKey)) url.searchParams.set("token", read(this.authKey));
      stops.push(stream(url, feed, packet => {
        if (packet.type === "batchUpdate") this.merge(packet.updates ?? []);
      }, id ? undefined : { type: "subscribe", scope: "all", ids: ids.slice(i, i + 500) }));
    }
    return () => stops.forEach(stop => stop());
  }
}
const sources = origins.map((base, index) => new Backend(base, index));
const primary = sources[0];
function unpack(uuid: string): [Backend, string] {
  if (sources.length === 1) return [primary, uuid];
  const i = uuid.indexOf(":");
  const source = sources[Number(uuid.slice(0, i))];
  if (!source || i < 1) throw new Error("Invalid server ID");
  return [source, uuid.slice(i + 1)];
}
function settings() {
  const config = primary.config;
  const options = { ...config.theme_options?.timefall, ip_geolocation: false };
  delete options.custom_title;
  for (const pseudo of [null, "::after"]) {
    const image = getComputedStyle(document.body, pseudo).backgroundImage.match(/^url\("(.+)"\)$/)?.[1];
    if (image) {
      options.wallpaper_rain_url ||= image;
      options.wallpaper_clear_url ||= image;
      break;
    }
  }
  if (options.wallpaper_source == null) options.wallpaper_source = "local";
  if (options.bgm_source == null) options.bgm_source = "local";
  return options;
}
function start(feed: Feed) {
  const root = document.createElement("div");
  document.body.append(root);
  createApp({ setup: () => () => notice.value ? h("aside", { class: "tf-notice", role: "alert" },
    [notice.value, action.value && h("button", { onClick: action.value }, paused.value ? "继续 / Resume" : "重试 / Retry")]) : null })
    .use(router).mount(root);
  let controller = new AbortController(), tick = 0, timeout = 0, initialized = false;
  let stops: (() => void)[] = [];
  let listActive = false;
  function stop() {
    listActive = false;
    controller.abort();
    clearInterval(tick);
    clearTimeout(timeout);
    stops.forEach(close => close());
    stops = [];
  }
  function publish(active: Backend[], detail: string, first: boolean) {
    const cfg = primary.config;
    const info = site(str(cfg.site_title) || document.title || "CF Server Monitor", settings());
    info.default_language = cfg.default_language;
    info.version = cfg.version;
    info.preferred_theme = cfg.preferred_theme;
    const fleet: Fleet = {
      info, detail, admin: cfg.authorization === true, hours: active.every(s => s.config.authorization) ? 168 : 24,
      nodes: [], snapshot: { online: [], data: Object.create(null) },
    };
    for (const source of active) {
      for (const [id, row] of source.rows) {
        const uuid = source.id(id);
        const { node, record, online } = convert(row, source.sys, uuid);
        fleet.nodes.push(node);
        if (online) fleet.snapshot.online.push(uuid);
        if (row.last_updated || (row.cpu != null && row.timestamp)) fleet.snapshot.data[uuid] = record;
      }
    }
    if (first && active.every(s => s.stats)) fleet.stats = {
      total: active.reduce((total, s) => total + num(s.stats?.total), 0),
      online: active.reduce((total, s) => total + num(s.stats?.online), 0),
    };
    feed.update(fleet);
  }
  async function open() {
    const detail = str(router.currentRoute.value.params.id);
    // A drawer over a live list reuses its subscription and cached node data.
    // Deep links start with the single-server REST endpoint and a narrow socket.
    if (listActive && !paused.value && !document.hidden && (!detail || sources.some(s => [...s.rows.keys()].some(id => s.id(id) === detail)))) {
      publish(sources, detail, false);
      return;
    }
    stop();
    if (document.hidden || paused.value) return;
    show("");
    controller = new AbortController();
    const { signal } = controller;
    try {
      if (!initialized) {
        for (const source of sources) {
          await source.initialize();
          if (signal.aborted) return;
        }
        initialized = true;
      }
      const [single, id] = detail ? unpack(detail) : [primary, ""];
      const active = detail ? [single] : sources;
      await Promise.all(active.map(s => s.load(id, signal)));
      if (signal.aborted) return;
      publish(active, detail, true);
      stops = active.map(s => s.subscribe(id, feed));
      listActive = !detail;
      tick = window.setInterval(() => publish(active, str(router.currentRoute.value.params.id), false), 1000);
      const limits = active.map(s => num(s.config.frontend_ws_timeout_minutes)).filter(x => x > 0);
      if (limits.length) timeout = window.setTimeout(() => {
        stop();
        paused.value = true;
        feed.status("Disconnected");
        show("实时连接已暂停 · Live updates paused", () => { paused.value = false; void open(); });
      }, Math.min(...limits) * 60000);
    } catch (error) {
      if (signal.aborted) return;
      feed.status("Disconnected");
      if (!notice.value) show("连接失败 · " + (error instanceof Error ? error.message : "Error"), open);
    }
  }
  document.addEventListener("visibilitychange", () => { initialized = false; void open(); });
  document.addEventListener("tf:detail", e => {
    const id = (e as CustomEvent<string>).detail;
    void router.push(id ? "/server/" + encodeURIComponent(id) : "/");
  });
  void router.isReady().then(() => { router.afterEach(() => void open()); void open(); });
}
export const platform: Adapter = {
  name: "CF-Server-Monitor", home: "https://github.com/huilang-me/CF-Server-Monitor/", admin, cf: true,
  repo: "cf-server-monitor-theme-timefall", start,
  async save(patch) {
    const original = primary.config.theme_options ?? {};
    const theme_options = { ...original, timefall: { ...original.timefall, ...patch } };
    const result = await primary.request("/api/theme_options", saveBody("POST", { theme_options }));
    assertSaved(result.theme_options.timefall, patch);
    primary.config.theme_options = result.theme_options;
  },
  async history(uuid, hours) {
    const [source, id] = unpack(uuid);
    const rows = await source.request("/api/history/all?id=" + encodeURIComponent(id) + "&hours=" + hours);
    return cfSeries(rows, source.sys);
  },
  async cards(uuid) {
    const [source, id] = unpack(uuid);
    return cfCards(source.rows.get(id) || {}, source.sys);
  },
};
