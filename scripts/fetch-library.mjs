import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { load } from "cheerio";
import { CONFERENCES, LIBRARY_YEARS, normalizeText, researchTopics, safeURL, scheduledConference } from "../lib/workbench-model.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const DIR = path.join(ROOT, "data/library");
const CACHE = path.join(ROOT, ".workbench-cache");
const text = value => String(value || "").replace(/\s+/g, " ").trim();
const names = value => text(value).split(/\s*[,;]\s*/).filter(Boolean);
const memo = new Map();

async function jsonFile(file, fallback) {
  try { return JSON.parse(await fs.readFile(file, "utf8")); }
  catch (error) { if (error.code === "ENOENT") return fallback; throw error; }
}
async function atomic(file, data) {
  const temporary = file + "." + randomUUID() + ".tmp";
  await fs.writeFile(temporary, JSON.stringify(data) + "\n");
  await fs.rename(temporary, file);
}
async function source(url) {
  if (memo.has(url)) return memo.get(url);
  const promise = (async () => {
    await fs.mkdir(CACHE, { recursive: true });
    const file = path.join(CACHE, createHash("sha256").update(url).digest("hex") + ".txt");
    try {
      const stat = await fs.stat(file);
      if (Date.now() - stat.mtimeMs < 6 * 86400000) return await fs.readFile(file, "utf8");
    } catch {}
    const res = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { "User-Agent": "ResearchWorkbench/1.0 (conference bibliography)" } });
    if (!res.ok || res.status === 202) throw new Error("目录请求 " + res.status + " · " + url);
    const body = await res.text();
    if (/Making sure you're not a bot|Challenge verification required/i.test(body)) throw new Error("目录暂时要求访问验证");
    await fs.writeFile(file, body);
    return body;
  })();
  memo.set(url, promise);
  return promise;
}
function links($, row, selector, base) {
  return safeURL(row.find(selector).first().attr("href"), base);
}
function record(venue, year, title, authors, url, pdf_url, extra = {}) {
  const original = safeURL(url);
  if (!pdf_url && original?.startsWith("https://openreview.net/forum?")) pdf_url = original.replace("/forum?", "/pdf?");
  if (!text(title) || !original) throw new Error("目录条目缺少标题或原文链接");
  return {
    id: "conf:" + venue + ":" + year + ":" + createHash("sha256").update(original).digest("hex").slice(0, 20),
    venue, year, title_en: text(title), authors: Array.isArray(authors) ? authors : names(authors),
    url: original, pdf_url: safeURL(pdf_url), topics: researchTopics(title), ...extra,
  };
}

export function parseProceedings(venue, year, html, url) {
  const $ = load(html);
  const papers = [];
  if (venue === "AAAI") {
    $(".obj_article_summary").each((i, element) => {
      const row = $(element);
      papers.push(record(venue, year, row.find(".title a").text(), row.find(".authors").text(),
        links($, row, ".title a", url), links($, row, "a.pdf", url)));
    });
  } else if (venue === "CVPR" || venue === "ICCV" || venue === "ECCV") {
    $("dt.ptitle").each((i, element) => {
      const row = $(element);
      const original = links($, row, "a", url);
      if (!original || !(venue === "ECCV" ? original.includes("eccv_" + year) : original.includes("/" + venue + year + "/"))) return;
      const following = row.nextUntil("dt");
      const doiLink = following.find('a[href*="10."]').toArray().map(el => $(el).attr("href"))[0];
      const doi = doiLink?.match(/10\.\d{4,9}\/[^?#\s]+/)?.[0];
      papers.push(record(venue, year, row.text(), row.next("dd").text(),
        original, links($, following, 'a[href$=".pdf"]:not([href*="supp"])', url),
        { ...(doi ? { doi } : {}) }));
    });
  } else if (venue === "NeurIPS") {
    $('a[href*="-Abstract-"]').each((i, element) => {
      const link = $(element);
      const row = link.closest("li");
      const original = safeURL(link.attr("href"), url);
      if (!original?.includes("/" + year + "/hash/")) return;
      papers.push(record(venue, year, link.text(), row.find(".paper-authors").text(),
        original, original.replace("/hash/", "/file/").replace("-Abstract-", "-Paper-").replace(/\.html$/, ".pdf"),
        { track: text(row.find(".paper-track-badge").text()) }));
    });
  } else if (venue === "ICML") {
    $(".paper").each((i, element) => {
      const row = $(element);
      papers.push(record(venue, year, row.find(".title").text(), row.find(".authors").text(),
        links($, row, 'a[href$=".html"]', url), links($, row, 'a[href$=".pdf"]', url)));
    });
  } else if (venue === "IJCAI") {
    $('a.title[href*="/proceedings/' + year + '/"]').each((i, element) => {
      const link = $(element);
      const row = link.closest(".paper-row");
      const doiURL = links($, row, 'a[href*="doi.org/"]', url);
      papers.push(record(venue, year, link.text(), row.find(".authors").text(),
        safeURL(link.attr("href"), url), links($, row, 'a[href$=".pdf"]', url),
        { ...(doiURL ? { doi: new URL(doiURL).pathname.slice(1) } : {}) }));
    });
  }
  const unique = new Map(papers.map(paper => [paper.id, paper]));
  if (!unique.size) throw new Error("官方目录中尚未解析到论文");
  return [...unique.values()];
}

export function parseICLR(data, year) {
  if (!Array.isArray(data.results) || data.next || data.count !== data.results.length) throw new Error("ICLR 官方目录尚未完整获取");
  const papers = new Map();
  for (const item of data.results) {
    if (!/^Accept/i.test(item.decision || "") || !item.paper_url) continue;
    const paper = record("ICLR", year, item.name, (item.authors || []).map(author => author.fullname), item.paper_url, item.paper_pdf_url,
      { abstract_en: text(item.abstract), track: item.decision });
    const authorCode = item.eventmedia?.find(media => /code/i.test(media.name || "") && /^https:\/\/github\.com\//i.test(media.uri || ""));
    if (authorCode) paper.code_url = safeURL(authorCode.uri);
    papers.set(paper.id, paper);
  }
  if (!papers.size) throw new Error("ICLR 官方目录尚未列出录用论文");
  return [...papers.values()];
}

async function collect(venue, year) {
  if (venue === "ICLR") {
    const url = "https://iclr.cc/static/virtual/data/iclr-" + year + "-orals-posters.json";
    const data = JSON.parse(await source(url));
    await attachAbstracts(data, "https://iclr.cc/static/virtual/data/iclr-" + year + "-abstracts.json");
    return { papers: parseICLR(data, year), sources: [url] };
  }
  if (venue === "AAAI") {
    let page = "https://ojs.aaai.org/index.php/AAAI/issue/archive";
    const issues = new Set();
    for (let index = 0; index < 12 && page; index++) {
      const $ = load(await source(page));
      $('.obj_issue_summary').each((i, element) => {
        const row = $(element);
        if (!new RegExp("AAAI-" + String(year).slice(-2) + "\\b").test(row.find("a.title").text())) return;
        const href = safeURL(row.find("a.title").attr("href") || row.find('a[href*="issue/view"]').first().attr("href"), page);
        if (href) issues.add(href);
      });
      const next = $('a.next').attr("href");
      const yearsOnPage = $(".obj_issue_summary a.title").toArray().map(element => Number($(element).text().match(/AAAI-(\d{2})\b/)?.[1]) + 2000).filter(Number.isFinite);
      if (!next || (yearsOnPage.length && Math.max(...yearsOnPage) < year)) break;
      page = safeURL(next, page);
    }
    if (!issues.size) throw new Error("官方归档暂未列出该年份目录");
    const all = [];
    for (const url of issues) {
      const papers = parseProceedings(venue, year, await source(url), url);
      all.push(...papers);
    }
    return { papers: [...new Map(all.map(p => [p.id, p])).values()], sources: [...issues] };
  }
  let url;
  if (venue === "CVPR" || venue === "ICCV") url = "https://openaccess.thecvf.com/" + venue + year + "?day=all";
  if (venue === "ECCV") url = "https://www.ecva.net/papers.php";
  if (venue === "NeurIPS") url = "https://proceedings.neurips.cc/paper_files/paper/" + year;
  if (venue === "IJCAI") url = "https://www.ijcai.org/proceedings/" + year + "/";
  if (venue === "ICML") {
    const base = "https://proceedings.mlr.press/";
    const $ = load(await source(base));
    $("li").each((i, element) => {
      if (new RegExp("Proceedings of ICML " + year + "\\s*$").test(text($(element).text()))) {
        url = safeURL($(element).find('a[href]').first().attr("href"), base);
      }
    });
    if (!url) throw new Error("PMLR 尚未列出 ICML " + year);
  }
  if (venue === "NeurIPS") {
    let root;
    try { root = await source(url); } catch (error) {
      if (!error.message.includes("404")) throw error;
      return virtualProgram(venue, year);
    }
    const $ = load(root);
    const volumes = [...new Set($("a[href]").toArray().map(element => safeURL($(element).attr("href"), url))
      .filter(href => href?.startsWith(url + "/vol")))];
    const papers = [];
    try { papers.push(...parseProceedings(venue, year, root, url)); } catch (error) { if (!volumes.length) throw error; }
    for (const volume of volumes) papers.push(...parseProceedings(venue, year, await source(volume), volume));
    return { papers: [...new Map(papers.map(p => [p.id, p])).values()], sources: [url, ...volumes] };
  }
  const html = await source(url);
  if (venue === "ECCV" && !html.includes("eccv_" + year)) return virtualProgram(venue, year);
  return { papers: parseProceedings(venue, year, html, url), sources: [url] };
}

async function attachAbstracts(data, url) {
  if (data.results?.every(item => item.abstract)) return;
  try {
    const abstracts = JSON.parse(await source(url));
    for (const item of data.results || []) if (!item.abstract && typeof abstracts[item.id] === "string") item.abstract = abstracts[item.id];
  } catch (error) { console.warn("部分摘要等待补齐：" + error.message); }
}

async function virtualProgram(venue, year) {
  const host = venue === "ECCV" ? "https://eccv.ecva.net" : "https://neurips.cc";
  const url = host + "/static/virtual/data/" + venue.toLowerCase() + "-" + year + "-orals-posters.json";
  const data = JSON.parse(await source(url));
  await attachAbstracts(data, host + "/static/virtual/data/" + venue.toLowerCase() + "-" + year + "-abstracts.json");
  if (!Array.isArray(data.results) || data.next || data.count !== data.results.length) throw new Error("公开日程尚未完整获取");
  const papers = new Map();
  for (const item of data.results) {
    if (!(item.paper_url || item.paper_pdf_url) || !["Poster", "Oral", "Spotlight"].includes(item.eventtype || item.event_type)) continue;
    const paper = record(venue, year, item.name, (item.authors || []).map(author => author.fullname),
      item.paper_url || safeURL(item.virtualsite_url, host), item.paper_pdf_url, { abstract_en: text(item.abstract), track: item.decision || item.eventtype });
    papers.set(paper.id, paper);
  }
  if (!papers.size) throw new Error("官方公开日程中尚无论文");
  return { papers: [...papers.values()], sources: [url], program: true };
}

async function knownMetadata() {
  const known = new Map();
  for (const folder of ["papers", "library"]) {
    let files = [];
    try { files = await fs.readdir(path.join(ROOT, "data", folder)); } catch {}
    for (const file of files.filter(file => file.endsWith(".json") && file !== "manifest.json").sort()) {
      const data = await jsonFile(path.join(ROOT, "data", folder, file), {});
      for (const paper of data.items || []) {
        if (paper.title_en) known.set(normalizeText(paper.title_en), paper);
      }
    }
  }
  return known;
}

export async function refreshLibrary({ venues = CONFERENCES, years = LIBRARY_YEARS } = {}) {
  await fs.mkdir(DIR, { recursive: true });
  const previous = await jsonFile(path.join(DIR, "manifest.json"), { collections: [] });
  const known = await knownMetadata();
  const entries = new Map(previous.collections.map(entry => [entry.key, entry]));
  const jobs = venues.flatMap(venue => years.map(year => ({ venue, year })));
  // Limit concurrent official-directory downloads.
  async function next() {
    for (;;) {
      const job = jobs.shift();
      if (!job) return;
      const { venue, year } = job;
      const key = venue.toLowerCase() + "-" + year;
      const before = entries.get(key);
      if (!scheduledConference(venue, year)) {
        entries.set(key, { key, venue, year, status: "not_scheduled", count: 0 });
        continue;
      }
      try {
        const collected = await collect(venue, year);
        const items = collected.papers.map(paper => {
          const old = known.get(normalizeText(paper.title_en));
          if (!old) return paper;
          for (const key of ["title_zh", "abstract_en", "abstract_zh", "digest_zh", "arxiv_id", "doi"]) {
            if (!paper[key] && old[key]) paper[key] = old[key];
          }
          const code = old.ai_frontier?.resources?.find(item => item.kind === "code")?.url || old.reference_review?.code_url;
          if (code) paper.code_url = safeURL(code);
          return paper;
        }).sort((a, b) => a.id.localeCompare(b.id));
        if (before?.count && items.length < before.count * .9) throw new Error("目录条目明显减少，保留上次已收录记录等待核对");
        const payload = JSON.stringify(items);
        const hash = createHash("sha256").update(payload).digest("hex").slice(0, 24);
        const checkedAt = new Date().toISOString();
        await atomic(path.join(DIR, key + ".json"), { items });
        entries.set(key, { key, venue, year, status: collected.program ? "program" : "indexed", count: items.length, hash,
          checkedAt, sourceCount: collected.sources.length, sources: collected.sources,
          file: "/library-data/" + key + ".json" });
        console.log(venue + " " + year + " 已收录 " + items.length);
      } catch (error) {
        console.warn(venue + " " + year + " 暂未完成：" + error.message);
        entries.set(key, { ...before, key, venue, year, status: before?.count ? "stale" : "unavailable",
          count: before?.count || 0, attemptedAt: new Date().toISOString(), error: error.message });
      }
    }
  }
  await Promise.all([next(), next()]);
  const collections = [...entries.values()].sort((a, b) => b.year - a.year || a.venue.localeCompare(b.venue));
  const manifest = { updatedAt: new Date().toISOString(), collections, total: collections.reduce((sum, row) => sum + row.count, 0) };
  await atomic(path.join(DIR, "manifest.json"), manifest);
  return manifest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const selected = process.argv.find(arg => arg.startsWith("--venue="))?.slice(8)?.split(",");
  const years = process.argv.find(arg => arg.startsWith("--year="))?.slice(7)?.split(",").map(Number);
  if (selected?.some(venue => !CONFERENCES.includes(venue)) || years?.some(year => !Number.isInteger(year) || year < 1980 || year > new Date().getUTCFullYear())) {
    throw new Error("无效的会议或年份");
  }
  await refreshLibrary({ ...(selected ? { venues: selected } : {}), ...(years ? { years } : {}) });
}
