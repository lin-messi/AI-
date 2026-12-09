import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { parseICLR, parseProceedings } from "../scripts/fetch-library.mjs";
import { accountAPI, documentPatch, libraryAPI, ResearchStore } from "../worker/research.mjs";
import { extractPaperMetadata } from "../worker/paper-metadata.mjs";
import { searchTokens, toRIS } from "../lib/workbench-model.mjs";

function namespace(collections = {}) {
  const objects = new Map();
  const env = { ASSETS: { fetch: async request => {
    const key = new URL(request.url).pathname;
    return collections[key] ? Response.json({ items: collections[key] }) : new Response("missing", { status: 404 });
  } } };
  const binding = {
    idFromName: name => name,
    get(name) {
      if (!objects.has(name)) {
        const db = new DatabaseSync(":memory:");
        const kv = new Map();
        const storage = {
          sql: { exec(sql, ...values) { const rows = db.prepare(sql).all(...values); return { toArray: () => rows }; } },
          async get(key) { return structuredClone(kv.get(key)); },
          async put(key, value) { kv.set(key, structuredClone(value)); },
          async delete(keys) { for (const key of Array.isArray(keys) ? keys : [keys]) kv.delete(key); },
          async list({ prefix }) { return new Map([...kv].filter(([key]) => key.startsWith(prefix))); },
          transaction: fn => fn(storage),
          transactionSync(fn) {
            db.exec("BEGIN");
            try { const result = fn(); db.exec("COMMIT"); return result; }
            catch (error) { db.exec("ROLLBACK"); throw error; }
          },
        };
        const store = new ResearchStore({ storage }, env);
        objects.set(name, { store, kv, db, fetch: (input, options) => store.fetch(input instanceof Request ? input : new Request(input, options)) });
      }
      return objects.get(name);
    },
  };
  env.RESEARCH = binding;
  return { env, objects };
}
const origin = "https://research.example";
function accountRequest(action, { method = "POST", cookie = "", body = {}, requestOrigin = origin } = {}) {
  return new Request(origin + "/api/account/" + action, { method,
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...(requestOrigin ? { Origin: requestOrigin } : {}) },
    ...(method !== "GET" ? { body: JSON.stringify(body) } : {}),
  });
}
const credentials = { username: "researcher", password: "a sufficiently long password" };
const cookieOf = response => response.headers.get("set-cookie").split(";")[0];

test("accounts isolate private notes, reject cross-site writes and preserve concurrent edits", async () => {
  const { env } = namespace();
  const registered = await accountAPI(accountRequest("register", { body: credentials }), env);
  assert.equal(registered.status, 201);
  assert.match(registered.headers.get("set-cookie"), /HttpOnly; Secure; SameSite=Lax/);
  const account = await registered.json();
  assert.equal(account.recoveryCode.length, 64);
  const cookie = cookieOf(registered);
  const body = { id: "conf:AAAI:2024:test", baseRevision: 0, patch: { favorite: true, note: "original note",
    paper: { title_en: "Test paper", url: "javascript:alert(1)" } } };
  assert.equal((await accountAPI(accountRequest("document", { method: "PUT", cookie, body, requestOrigin: "https://other.example" }), env)).status, 403);
  assert.equal((await accountAPI(accountRequest("document", { method: "PUT", body }), env)).status, 401);
  const saved = await accountAPI(accountRequest("document", { method: "PUT", cookie, body }), env);
  const savedDocument = (await saved.json()).document;
  assert.equal(savedDocument.revision, 1);
  assert.equal(savedDocument.paper.url, undefined);
  const conflict = await accountAPI(accountRequest("document", { method: "PUT", cookie, body: { ...body, patch: { note: "outdated device" } } }), env);
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).current.note, "original note");
  const device2 = await accountAPI(accountRequest("login", { body: credentials }), env);
  const device2Cookie = cookieOf(device2);
  const state = await accountAPI(accountRequest("state", { method: "GET", cookie: device2Cookie }), env);
  assert.equal((await state.json()).documents[0].note, "original note");
  const another = await accountAPI(accountRequest("register", { body: { ...credentials, username: "another" } }), env);
  const otherState = await accountAPI(accountRequest("state", { method: "GET", cookie: cookieOf(another) }), env);
  assert.deepEqual((await otherState.json()).documents, []);
  const recovered = await accountAPI(accountRequest("recover", { body: { ...credentials, password: "a completely new password", recoveryCode: account.recoveryCode } }), env);
  assert.equal(recovered.status, 200);
  assert.equal((await accountAPI(accountRequest("state", { method: "GET", cookie }), env)).status, 401);
  assert.equal((await accountAPI(accountRequest("login", { body: credentials }), env)).status, 401);
  assert.equal((await accountAPI(accountRequest("login", { body: { ...credentials, password: "a completely new password" } }), env)).status, 200);
});

test("document schema validates note size and progress without allowing unrelated fields", () => {
  assert.equal(documentPatch({ id: "paper", baseRevision: 0, patch: { note: "x".repeat(20001) } }), null);
  assert.equal(documentPatch({ id: "paper", baseRevision: 0, patch: { status: "unknown" } }), null);
  assert.equal(documentPatch({ id: "paper", baseRevision: -1, patch: { note: "x" } }), null);
  assert.deepEqual(documentPatch({ id: "paper", baseRevision: 0, patch: { note: "A", admin: true } }).patch, { note: "A" });
});

test("conference index supports author and Chinese queries, filtering and pagination across collections", async () => {
  const a = { id: "a", title_en: "Robotic visual navigation", authors: ["Alice Example"], year: 2026, venue: "AAAI", topics: ["robotics"] };
  const b = { id: "b", title_en: "Learning geometric representations", authors: ["Bob Example"], year: 2026, venue: "AAAI", topics: ["vision"] };
  const c = { id: "c", title_en: "Robot policy optimization", authors: ["Alice Example"], year: 2025, venue: "ICML", topics: ["robotics"] };
  const first = { key: "aaai-2026", year: 2026, venue: "AAAI", count: 2, hash: "first", file: "/library-data/aaai-2026.json" };
  const second = { key: "icml-2025", year: 2025, venue: "ICML", count: 1, hash: "second", file: "/library-data/icml-2025.json" };
  const { env, objects } = namespace({ [first.file]: [a, b], [second.file]: [c] });
  const manifest = { collections: [first, second] };
  const query = async search => (await libraryAPI(new Request(origin + "/api/library?" + search), env, manifest)).json();
  assert.deepEqual((await query("q=Alice")).items.map(item => item.id), ["a", "c"]);
  assert.deepEqual((await query("q=" + encodeURIComponent("机器人"))).items.map(item => item.id), ["a", "c"]);
  assert.deepEqual((await query("topic=vision&venue=AAAI")).items.map(item => item.id), ["b"]);
  assert.equal((await query("q=Alice&year=2025")).total, 1);
  assert.deepEqual((await query("q=Alice&offset=1")).items.map(item => item.id), ["c"]);
  assert.equal((await query("q=no-match")).total, 0);
  for (const { db, kv } of objects.values()) {
    assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().length, 0, "public catalog search must not bulk-write database rows");
    assert.equal(kv.size, 0);
  }
  assert.equal((await libraryAPI(new Request(origin + "/api/library?offset=-1"), env, manifest)).status, 400);
});

test("official conference parsers retain every listing and require complete ICLR pagination", () => {
  const html = '<div class="obj_article_summary"><h3 class="title"><a href="/index.php/AAAI/article/view/1">Example title</a></h3><div class="authors">Alice, Bob</div><a class="pdf" href="/paper.pdf">PDF</a></div>';
  const entries = parseProceedings("AAAI", 2024, html + html.replaceAll("view/1", "view/2"), "https://ojs.aaai.org");
  assert.equal(entries.length, 2);
  assert.deepEqual(entries[0].authors, ["Alice", "Bob"]);
  const paper = { name: "Title", paper_url: "https://openreview.net/forum?id=test", authors: [{ fullname: "Alice" }], decision: "Accept (poster)" };
  assert.equal(parseICLR({ count: 2, results: [paper, paper], next: null }, 2024).length, 1);
  assert.throws(() => parseICLR({ count: 2, results: [paper], next: "next-page" }, 2024));
});

test("metadata and RIS retain source identity and prevent line injection", () => {
  const paper = { title_en: "Visual & Robot Learning", venue: "AAAI", year: 2024, authors: ["Alice\nTY  - BAD"] };
  const html = '<meta content="Visual &amp; Robot Learning" name="citation_title"><meta name="citation_doi" content="10.1234/test"><div id="abstract">We investigate robot learning using a controlled evaluation across multiple benchmarks.</div>';
  assert.equal(extractPaperMetadata(html, paper).doi, "10.1234/test");
  assert.equal(extractPaperMetadata(html, { ...paper, title_en: "Different paper" }).doi, undefined);
  const ris = toRIS([paper]);
  assert.equal(ris.split("\r\n").filter(line => line.startsWith("TY  -")).length, 1);
  assert.ok(ris.includes("T2  - AAAI"));
  assert.deepEqual(searchTokens('目标检测 "OR"'), ["object", "detection", "or"]);
});
