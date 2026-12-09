import { compilePaperQuery, makeLocalSearchPlan } from "../lib/library-search.mjs";
import { createChineseSearchPlan } from "./chinese-search.mjs";
import { enrichPaperMetadata } from "./paper-metadata.mjs";
import { normalizeText, researchTopics, safeURL } from "../lib/workbench-model.mjs";

const SESSION_DAYS = 30;
const USERNAME = /^[a-z0-9][a-z0-9_-]{2,39}$/;
const COOKIE = "__Host-rw_session";
const encoder = new TextEncoder();
const respond = (body, status = 200, headers = {}) => Response.json(body, {
  status, headers: { "Cache-Control": "no-store", ...headers },
});
const random = () => crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
async function hash(value) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)))].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
async function passwordKey(password, salt) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bytes = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: encoder.encode(salt), iterations: 100000 }, key, 256);
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
function equal(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}
async function readBody(request) {
  if (!request.headers.get("content-type")?.includes("application/json")) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks = [];
  let length = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > 40000) { await reader.cancel(); throw new Error("请求内容过长"); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return JSON.parse(new TextDecoder().decode(bytes));
}
function session(request) {
  const match = request.headers.get("cookie")?.match(/(?:^|;\s*)__Host-rw_session=([a-z0-9_-]+)\.([a-f0-9]{64})(?:;|$)/);
  return match && USERNAME.test(match[1]) ? { username: match[1], token: match[2] } : null;
}
function cookie(username, token, expires = false) {
  return COOKIE + "=" + (expires ? "" : username + "." + token)
    + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + (expires ? 0 : SESSION_DAYS * 86400);
}
function validPassword(value) {
  return typeof value === "string" && value.length >= 12 && value.length <= 256;
}
function cleanPaper(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const paper = {};
  for (const key of ["title_en", "title_zh", "venue", "doi", "arxiv_id"]) {
    if (typeof value[key] === "string") paper[key] = value[key].slice(0, key.startsWith("title") ? 1200 : 200);
  }
  if (Number.isInteger(value.year)) paper.year = value.year;
  for (const key of ["url", "pdf_url", "code_url"]) if (safeURL(value[key])) paper[key] = safeURL(value[key]);
  if (Array.isArray(value.authors)) paper.authors = value.authors.filter(name => typeof name === "string").slice(0, 80).map(name => name.slice(0, 160));
  return paper;
}
export function documentPatch(body) {
  if (!body || typeof body.id !== "string" || !body.id || body.id.length > 1000 || !Number.isSafeInteger(body.baseRevision) || body.baseRevision < 0) return null;
  const patch = {};
  for (const key of ["favorite", "read"]) if (typeof body.patch?.[key] === "boolean") patch[key] = body.patch[key];
  if (body.patch?.paper) patch.paper = cleanPaper(body.patch.paper);
  if (body.patch?.status !== undefined) {
    if (!["inbox", "reading", "read", "reproducing", "done"].includes(body.patch.status)) return null;
    patch.status = body.patch.status;
  }
  for (const [key, limit] of [["note", 20000], ["project", 120]]) {
    if (body.patch?.[key] !== undefined) {
      if (typeof body.patch[key] !== "string" || body.patch[key].length > limit) return null;
      patch[key] = body.patch[key];
    }
  }
  return Object.keys(patch).length ? { id: body.id, baseRevision: body.baseRevision, patch } : null;
}

export class ResearchStore {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }
  async allowed(token) {
    if (!token) return false;
    const entry = await this.ctx.storage.get("session:" + await hash(token));
    return !!entry && entry.expiresAt > Date.now();
  }
  async createSession(username) {
    const token = random();
    const active = await this.ctx.storage.list({ prefix: "session:" });
    const expired = [...active].filter(([, entry]) => entry.expiresAt <= Date.now()).map(([key]) => key);
    if (expired.length) await this.ctx.storage.delete(expired);
    if (active.size - expired.length >= 20) await this.ctx.storage.delete([...active.keys()].filter(key => !expired.includes(key)).slice(0, active.size - expired.length - 19));
    await this.ctx.storage.put("session:" + await hash(token), { expiresAt: Date.now() + SESSION_DAYS * 86400000 });
    return respond({ user: { username } }, 200, { "Set-Cookie": cookie(username, token) });
  }
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/limit") {
      const bucket = await this.ctx.storage.get("bucket") || { count: 0, until: 0 };
      if (bucket.until < Date.now()) { bucket.count = 0; bucket.until = Date.now() + 10 * 60000; }
      bucket.count++;
      await this.ctx.storage.put("bucket", bucket);
      return respond({ allowed: bucket.count <= 35 }, bucket.count <= 35 ? 200 : 429);
    }
    if (url.pathname === "/catalog") return this.catalog(request);
    if (url.pathname === "/query") return this.queryPlan(request);
    const username = request.headers.get("X-Research-User");
    if (["/register", "/login", "/recover"].includes(url.pathname)) {
      let body;
      try { body = await readBody(request); } catch { return respond({ error: "无效的请求内容" }, 400); }
      if (!body || !USERNAME.test(username || "") || !validPassword(body.password)) return respond({ error: "用户名需为 3–40 位小写字母、数字、下划线或短横线，密码至少 12 位" }, 400);
      const account = await this.ctx.storage.get("account");
      if (url.pathname === "/register") {
        if (account) return respond({ error: "该用户名已被使用" }, 409);
        const salt = random();
        const recoveryCode = random();
        const password = await passwordKey(body.password, salt);
        const recovery = await hash(recoveryCode);
        const created = await this.ctx.storage.transaction(async storage => {
          if (await storage.get("account")) return false;
          await storage.put("account", { username, salt, password, recovery });
          return true;
        });
        if (!created) return respond({ error: "该用户名已被使用" }, 409);
        const response = await this.createSession(username);
        return respond({ user: { username }, recoveryCode }, 201, { "Set-Cookie": response.headers.get("Set-Cookie") });
      }
      if (url.pathname === "/recover") {
        if (!account || typeof body.recoveryCode !== "string" || !equal(await hash(body.recoveryCode), account.recovery)) return respond({ error: "用户名或恢复码有误" }, 401);
        const salt = random();
        const password = await passwordKey(body.password, salt);
        await this.ctx.storage.transaction(async storage => {
          const current = await storage.get("account");
          if (current.recovery !== account.recovery) throw new Error("账户已更新，请重试");
          const sessions = await storage.list({ prefix: "session:" });
          if (sessions.size) await storage.delete([...sessions.keys()]);
          await storage.put("account", { ...current, salt, password });
        });
        return this.createSession(username);
      }
      const salt = account?.salt || "missing-account-salt";
      const derived = await passwordKey(body.password, salt);
      if (!account || !equal(derived, account.password)) return respond({ error: "用户名或密码有误" }, 401);
      return this.createSession(username);
    }
    const token = request.headers.get("X-Research-Token");
    if (!await this.allowed(token)) return respond({ error: "请先登录", user: null }, 401);
    if (url.pathname === "/logout") {
      await this.ctx.storage.delete("session:" + await hash(token));
      return respond({ ok: true }, 200, { "Set-Cookie": cookie("", "", true) });
    }
    if (url.pathname === "/session") return respond({ enabled: true, user: { username } });
    const sql = this.ctx.storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS documents (id TEXT PRIMARY KEY, revision INTEGER NOT NULL, data TEXT NOT NULL, updatedAt TEXT NOT NULL)");
    if (url.pathname === "/state") {
      const documents = sql.exec("SELECT id, revision, data, updatedAt FROM documents ORDER BY updatedAt DESC").toArray()
        .map(row => ({ id: row.id, revision: row.revision, ...JSON.parse(row.data), updatedAt: row.updatedAt }));
      return respond({ documents });
    }
    if (url.pathname === "/document") {
      let body;
      try { body = documentPatch(await readBody(request)); } catch { return respond({ error: "无效的请求内容" }, 400); }
      if (!body) return respond({ error: "文献记录格式有误" }, 400);
      return this.ctx.storage.transactionSync(() => {
        const row = sql.exec("SELECT revision, data, updatedAt FROM documents WHERE id = ?", body.id).toArray()[0];
        const revision = row?.revision || 0;
        if (revision !== body.baseRevision) return respond({ error: "其他设备已更新这条记录，请载入云端版本后重试",
          current: row ? { id: body.id, revision, ...JSON.parse(row.data), updatedAt: row.updatedAt } : null }, 409);
        const data = { ...(row ? JSON.parse(row.data) : {}), ...body.patch };
        const updatedAt = new Date().toISOString();
        sql.exec("INSERT INTO documents(id,revision,data,updatedAt) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,data=excluded.data,updatedAt=excluded.updatedAt",
          body.id, revision + 1, JSON.stringify(data), updatedAt);
        return respond({ document: { id: body.id, revision: revision + 1, ...data, updatedAt } });
      });
    }
    return respond({ error: "Not found" }, 404);
  }

  async queryPlan(request) {
    const { query, bucket } = await request.json();
    const cached = await this.ctx.storage.get("search-plan-v1");
    if (cached?.expiresAt > Date.now()) return respond(cached.plan);
    if (this.pendingQuery) return respond(await this.pendingQuery);
    this.pendingQuery = (async () => {
      const limiter = this.env.RESEARCH.get(this.env.RESEARCH.idFromName("search-rate:" + bucket));
      const allowed = await limiter.fetch("https://store/limit");
      if (allowed.status === 429) return { ...makeLocalSearchPlan(query), notice: "中文转换请求较多，稍后可以重试。" };
      const plan = await createChineseSearchPlan(query, this.env);
      if (plan.source === "ai") await this.ctx.storage.put("search-plan-v1", { plan, expiresAt: Date.now() + 7 * 86400000 });
      return plan;
    })();
    try { return respond(await this.pendingQuery); }
    finally { this.pendingQuery = null; }
  }

  async catalog(request) {
    const { collection, query = "", plan = null, topic = "", offset = 0, limit = 30, countOnly = false, id = null } = await request.json();
    if (!collection?.hash || !/^\/library-data\/[a-z]+-\d{4}\.json$/.test(collection.file || "")) return respond({ error: "无效的论文集" }, 400);
    // Public conference data stays in immutable assets, so first use does not
    // consume database row writes from the free plan's daily allocation.
    const response = await this.env.ASSETS.fetch(new Request("https://assets.internal" + collection.file));
    if (!response.ok) return respond({ error: "论文集加载失败" }, 503);
    const payload = await response.json();
    if (!Array.isArray(payload.items) || payload.items.length !== collection.count) return respond({ error: "论文集校验未通过" }, 503);
    if (id) return respond({ paper: payload.items.find(paper => paper.id === id) || null });
    const scorePaper = compilePaperQuery(plan || makeLocalSearchPlan(query));
    const matches = [];
    for (const item of payload.items) {
      if (topic && !(item.topics || researchTopics(item.title_en)).includes(topic)) continue;
      const score = scorePaper(item);
      if (score >= 0) matches.push({ item, score });
    }
    const count = matches.length;
    const items = countOnly ? [] : matches.sort((a, b) => b.score - a.score || normalizeText(a.item.title_en).localeCompare(normalizeText(b.item.title_en)) || a.item.id.localeCompare(b.item.id))
      .slice(offset, offset + limit).map(row => row.item);
    return respond({ count, items });
  }
}

export async function accountAPI(request, env) {
  if (!env.RESEARCH) return respond({ enabled: false, error: "云端账号服务尚未部署" }, 503);
  const url = new URL(request.url);
  const action = url.pathname.replace("/api/account/", "");
  const methods = { session: "GET", state: "GET", register: "POST", login: "POST", recover: "POST", logout: "POST", document: "PUT" };
  if (!methods[action]) return respond({ error: "Not found" }, 404);
  if (request.method !== methods[action]) return respond({ error: "Method not allowed" }, 405);
  if (request.method !== "GET" && request.headers.get("origin") !== url.origin) return respond({ error: "请从本站发起操作" }, 403);
  let identity = session(request);
  let body;
  if (["register", "login", "recover"].includes(action)) {
    const ip = request.headers.get("CF-Connecting-IP") || "local";
    const limiter = env.RESEARCH.get(env.RESEARCH.idFromName("rate:" + await hash(ip)));
    const allowed = await limiter.fetch("https://store/limit");
    if (allowed.status === 429) return respond({ error: "操作频繁，请十分钟后重试" }, 429);
    try { body = await readBody(request); } catch { return respond({ error: "无效的请求内容" }, 400); }
    const username = typeof body?.username === "string" ? body.username.toLowerCase().trim() : "";
    if (!USERNAME.test(username)) return respond({ error: "用户名需为 3–40 位小写字母、数字、下划线或短横线" }, 400);
    identity = { username };
  }
  if (!identity) return action === "session" ? respond({ enabled: true, user: null }) : respond({ error: "请先登录" }, 401);
  const headers = new Headers({ "Content-Type": "application/json" });
  headers.set("X-Research-User", identity.username);
  headers.set("X-Research-Token", identity.token || "");
  const stub = env.RESEARCH.get(env.RESEARCH.idFromName("user:" + identity.username));
  const internal = new Request("https://store/" + action, {
    method: request.method, headers, duplex: "half", ...(request.method !== "GET" ? { body: body ? JSON.stringify(body) : request.body } : {}),
  });
  return stub.fetch(internal);
}

export async function libraryAPI(request, env, manifest) {
  if (request.method !== "GET") return respond({ error: "Method not allowed" }, 405);
  if (!env.RESEARCH) return respond({ error: "论文检索服务尚未部署" }, 503);
  const url = new URL(request.url);
  if (url.pathname === "/api/library/detail") {
    const collection = manifest.collections.find(item => item.key === url.searchParams.get("collection"));
    const id = url.searchParams.get("id");
    if (!collection?.count || !id || id.length > 1000) return respond({ error: "无效的文献标识" }, 400);
    const stub = env.RESEARCH.get(env.RESEARCH.idFromName("catalog:" + collection.key));
    const result = await stub.fetch("https://store/catalog", { method: "POST", body: JSON.stringify({ collection, id }) });
    if (!result.ok) return respond({ error: "论文详情暂时不可用" }, 503);
    const { paper } = await result.json();
    if (!paper) return respond({ error: "找不到这篇论文" }, 404);
    try { return respond({ paper: await enrichPaperMetadata(paper) }); }
    catch { return respond({ paper, notice: "暂时无法补取摘要，可打开原文查看" }); }
  }
  const query = (url.searchParams.get("q") || "").trim();
  const venue = url.searchParams.get("venue") || "";
  const year = url.searchParams.get("year") || "";
  const topic = url.searchParams.get("topic") || "";
  const offset = Number(url.searchParams.get("offset") || 0);
  const limit = 30;
  if (query.length > 200 || !Number.isSafeInteger(offset) || offset < 0 || (topic && !["vision", "learning", "robotics"].includes(topic))) return respond({ error: "检索条件有误" }, 400);
  let plan = makeLocalSearchPlan(query);
  if (plan.unresolved && env.AI_API_KEY) {
    try {
      const stub = env.RESEARCH.get(env.RESEARCH.idFromName("search-plan-v1:" + await hash(plan.original)));
      const result = await stub.fetch("https://store/query", { method: "POST", body: JSON.stringify({ query, bucket: await hash(request.headers.get("CF-Connecting-IP") || "local") }) });
      if (result.ok) plan = await result.json();
    } catch { plan.notice = "中文转换暂时不可用，已按原始关键词检索。"; }
  }
  if (plan.unresolved && !plan.notice) plan.notice = "部分中文尚未转换，可尝试在检索框补充对应英文术语。";
  const selected = manifest.collections.filter(collection => collection.count && (!venue || collection.venue === venue) && (!year || String(collection.year) === year));
  async function search(collection, countOnly, start = 0, length = limit) {
    const stub = env.RESEARCH.get(env.RESEARCH.idFromName("catalog:" + collection.key));
    const res = await stub.fetch("https://store/catalog", { method: "POST", body: JSON.stringify({ collection, query, plan, topic, offset: start, limit: length, countOnly }) });
    if (!res.ok) throw new Error("论文集正在更新，请重试");
    return res.json();
  }
  try {
    const counts = [];
    // Keep concurrent connections within the Worker limit.
    for (let start = 0; start < selected.length; start += 2) {
      const batch = selected.slice(start, start + 2);
      counts.push(...await Promise.all(batch.map(async collection => ({
        collection, count: !query && !topic ? collection.count : (await search(collection, true)).count,
      }))));
    }
    let skip = offset;
    const items = [];
    for (const { collection, count } of counts) {
      if (skip >= count) { skip -= count; continue; }
      const result = await search(collection, false, skip, limit - items.length);
      items.push(...result.items);
      skip = 0;
      if (items.length === limit) break;
    }
    return respond({ items, total: counts.reduce((sum, row) => sum + row.count, 0), offset, limit, query, queryTerms: plan.groups.map(group => group[0]), querySource: plan.source, queryNotice: plan.notice || "",
      collections: counts.map(({ collection, count }) => ({ key: collection.key, count })) });
  } catch {
    return respond({ error: "部分论文集暂时无法查询，请稍后重试" }, 503);
  }
}
