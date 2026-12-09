"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { useApp } from "@/components/AppProvider";
import WorkbenchAccount from "@/components/WorkbenchAccount";
import WorkbenchPaper, { exportRIS, READING_STATES } from "@/components/WorkbenchPaper";
import { CONFERENCES, LIBRARY_YEARS, RESEARCH_TOPICS } from "@/lib/workbench-model.mjs";

const VIEWS = [["overview", "工作概览"], ["library", "会议论文库"], ["mine", "我的文献"], ["coverage", "收录进度"]];
const number = value => Number(value).toLocaleString("zh-CN");
const stateOf = document => document?.status || (document?.read ? "read" : "inbox");

function PaperList({ papers, open, documents = {} }) {
  if (!papers.length) return <p className="wb-empty">暂无符合条件的论文。</p>;
  return <ul className="wb-papers">
    {papers.map(paper => <li key={paper.id}>
      <div className="wb-paper-top"><span>{paper.venue || paper.source || "论文"} {paper.year || ""}</span>
        {paper.code_url && <span className="wb-code">作者代码</span>}
        {documents[paper.id]?.status && <span>{READING_STATES.find(([key]) => key === documents[paper.id].status)?.[1]}</span>}
      </div>
      <button className="wb-paper-title" onClick={() => open(paper)}>{paper.title_zh || paper.title_en || paper.id}</button>
      {paper.title_zh && <p className="wb-original-title">{paper.title_en}</p>}
      <p className="wb-muted wb-authors">{paper.authors?.join(", ")}</p>
      {documents[paper.id]?.project && <p className="wb-project-label">{documents[paper.id].project}</p>}
    </li>)}
  </ul>;
}

export default function ResearchWorkbench({ manifest, initialPapers, recommendations }) {
  const { account, documents, favs, favoritePaperMeta, syncMessage } = useApp();
  const [view, setView] = useState("overview");
  const [filters, setFilters] = useState({ q: "", venue: "", year: "", topic: "" });
  const [query, setQuery] = useState({ ...filters, offset: 0 });
  const [result, setResult] = useState({ items: initialPapers, total: manifest.total, limit: 30, offset: 0 });
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState("");
  const [paper, setPaper] = useState(null);
  const [project, setProject] = useState("");
  const [stage, setStage] = useState("");

  function navigate(next) {
    setView(next);
    window.history.replaceState(null, "", "?view=" + next);
  }
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("view");
    if (VIEWS.some(([key]) => key === requested)) setView(requested);
  }, []);

  useEffect(() => {
    if (view !== "library") return;
    const controller = new AbortController();
    setLoading(true);
    setFailure("");
    const params = new URLSearchParams(Object.entries(query).map(([key, value]) => [key, String(value)]));
    fetch("/api/library?" + params, { signal: controller.signal }).then(async response => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "论文库暂时无法查询");
      setResult(body);
    }).catch(error => { if (error.name !== "AbortError") setFailure(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [query, view]);

  const saved = useMemo(() => {
    if (account) return Object.values(documents).filter(document => document.paper?.title_en && (
      document.favorite || document.note || document.project || ["reading", "read", "reproducing", "done"].includes(document.status)
    )).sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""))
      .map(document => ({ ...document.paper, id: document.id }));
    return [...favs].flatMap(id => favoritePaperMeta[id]?.title_en ? [{ ...favoritePaperMeta[id], id }] : []);
  }, [account, documents, favs, favoritePaperMeta]);
  const projects = [...new Set(saved.map(item => documents[item.id]?.project).filter(Boolean))].sort();
  const filtered = saved.filter(item => (!project || documents[item.id]?.project === project) && (!stage || stateOf(documents[item.id]) === stage));
  const reading = saved.filter(item => ["reading", "reproducing"].includes(stateOf(documents[item.id])));
  const selectedCollections = manifest.collections.filter(item => !filters.venue || item.venue === filters.venue)
    .filter(item => !filters.year || String(item.year) === filters.year);
  const indexed = manifest.collections.filter(item => item.count > 0).length;

  return (
    <>
      <Header />
      <main className="container wb-root">
        <aside className="wb-sidebar">
          <Link className="wb-wordmark" href="/workbench/">科研工作台</Link>
          <nav aria-label="工作台导航">
            {VIEWS.map(([key, title]) => <button key={key} className={view === key ? "active" : ""} aria-current={view === key ? "page" : undefined}
              onClick={() => navigate(key)}>{title}{key === "mine" && saved.length > 0 && <span>{saved.length}</span>}</button>)}
          </nav>
          <div className="wb-sidebar-links">
            <Link href="/papers/ai-frontier/">AI 前沿</Link>
            <Link href="/papers/topics/">专题进展</Link>
            <Link href="/papers/compare/">同题对照</Link>
            <Link href="/robomaster/">RoboMaster</Link>
          </div>
          <a className="wb-account-shortcut" href="#workbench-account">{account ? account.username : "登录与跨设备同步"}<span>↗</span></a>
        </aside>
        <div className="wb-content">
          <header className="wb-page-heading">
            <div><p className="wb-eyebrow">论文 · 阅读 · 复现</p><h1>{VIEWS.find(([key]) => key === view)?.[1]}</h1></div>
            <span className="wb-sync-label">{account ? "个人云端工作台" : "浏览模式"}</span>
          </header>
          {syncMessage && <p className="wb-error" role="alert">{syncMessage}</p>}
          {view === "overview" && (
            <>
              <div className="wb-stats">
                <button onClick={() => navigate("library")}><strong>{number(manifest.total)}</strong><span>会议论文</span></button>
                <button onClick={() => navigate("coverage")}><strong>{indexed}</strong><span>已收录会议届次</span></button>
                <button onClick={() => navigate("mine")}><strong>{saved.length}</strong><span>我的文献</span></button>
                <button onClick={() => { setStage("reproducing"); navigate("mine"); }}><strong>{reading.filter(item => stateOf(documents[item.id]) === "reproducing").length}</strong><span>正在复现</span></button>
              </div>
              <section className="wb-section">
                <div className="wb-section-heading"><h2>继续阅读与复现</h2><button className="wb-link-button" onClick={() => navigate("mine")}>全部文献 →</button></div>
                {reading.length ? <PaperList papers={reading.slice(0, 4)} open={setPaper} documents={documents} /> : (
                  <div className="wb-start"><p>找到论文后加入收藏，在阅读页记录问题、笔记和复现进度。</p><button className="btn active" onClick={() => navigate("library")}>查找会议论文</button></div>
                )}
              </section>
              {projects.length > 0 && <section className="wb-section"><h2>我的课题</h2><div className="wb-projects">
                {projects.map(name => <button className="btn" key={name} onClick={() => { setProject(name); navigate("mine"); }}>{name}<span>{saved.filter(item => documents[item.id]?.project === name).length}</span></button>)}
              </div></section>}
              <section className="wb-section">
                <div className="wb-section-heading"><h2>近期 AI 前沿</h2><Link href="/papers/ai-frontier/">查看全部 →</Link></div>
                <PaperList papers={recommendations.slice(0, 4)} open={setPaper} documents={documents} />
              </section>
            </>
          )}
          {view === "library" && (
            <section className="wb-section">
              <form className="wb-search" role="search" onSubmit={event => { event.preventDefault(); setQuery({ ...filters, offset: 0 }); }}>
                <label className="wb-search-input">全库检索<input type="search" value={filters.q} maxLength={200}
                  onChange={event => setFilters({ ...filters, q: event.target.value })} placeholder="标题、作者、DOI 或研究关键词" /></label>
                <div className="wb-filter-row">
                  <label>会议<select aria-label="会议" value={filters.venue} onChange={event => setFilters({ ...filters, venue: event.target.value })}>
                    <option value="">全部会议</option>{CONFERENCES.map(value => <option key={value}>{value}</option>)}
                  </select></label>
                  <label>年份<select aria-label="年份" value={filters.year} onChange={event => setFilters({ ...filters, year: event.target.value })}>
                    <option value="">2024—2026</option>{LIBRARY_YEARS.map(value => <option key={value}>{value}</option>)}
                  </select></label>
                  <label>方向<select aria-label="方向" value={filters.topic} onChange={event => setFilters({ ...filters, topic: event.target.value })}>
                    <option value="">全部方向</option>{RESEARCH_TOPICS.map(topic => <option key={topic.key} value={topic.key}>{topic.zh}</option>)}
                  </select></label>
                  <button className="btn active" type="submit" disabled={loading}>{loading ? "正在检索…" : "检索"}</button>
                </div>
              </form>
              <div className="wb-search-info"><p aria-live="polite">{loading ? "正在查询所选会议…" : number(result.total) + " 篇匹配"}</p>
                <button className="wb-link-button" onClick={() => navigate("coverage")}>查看收录进度</button></div>
              {selectedCollections.some(row => row.status === "program") && <p className="wb-muted">部分最新会议按官方公开日程收录，正式论文集发布后继续核对。</p>}
              {filters.topic && <p className="wb-muted">方向按标题关键词归类，可清除方向条件扩大检索范围。</p>}
              {failure ? <p role="alert" className="wb-error">{failure}<button className="wb-link-button" onClick={() => setQuery({ ...query })}>重试</button></p>
                : <div aria-busy={loading}><PaperList papers={result.items} open={setPaper} documents={documents} /></div>}
              {!failure && <div className="wb-pagination">
                <button className="btn" disabled={loading || result.offset === 0} onClick={() => setQuery({ ...query, offset: Math.max(0, result.offset - result.limit) })}>上一页</button>
                <span>{result.total ? result.offset + 1 : 0}–{Math.min(result.total, result.offset + result.items.length)} / {number(result.total)}</span>
                <button className="btn" disabled={loading || result.offset + result.limit >= result.total} onClick={() => setQuery({ ...query, offset: result.offset + result.limit })}>下一页</button>
              </div>}
            </section>
          )}
          {view === "mine" && <section className="wb-section">
            <div className="wb-filter-row">
              <label>课题<select aria-label="课题" value={project} onChange={event => setProject(event.target.value)}><option value="">全部课题</option>{projects.map(name => <option key={name}>{name}</option>)}</select></label>
              <label>进度<select aria-label="进度" value={stage} onChange={event => setStage(event.target.value)}><option value="">全部进度</option>{READING_STATES.map(([key, title]) => <option key={key} value={key}>{title}</option>)}</select></label>
              <button className="btn" disabled={!filtered.length} onClick={() => exportRIS(filtered)}>导出 Zotero 文献</button>
            </div>
            <p className="wb-muted">{account ? "记录随账号同步，点击论文继续阅读或编辑笔记。" : "这里展示当前浏览器收藏，登录后可迁移并跨设备继续阅读。"}</p>
            <PaperList papers={filtered} open={setPaper} documents={documents} />
          </section>}
          {view === "coverage" && <section className="wb-section">
            <h2>八个会议，近三年</h2>
            <p className="wb-muted">每届会议独立收录，保留官方目录入口。没有举办的年份单独标注。</p>
            <div className="wb-table-scroll"><table className="wb-coverage">
              <caption>2024—2026 会议收录进度</caption>
              <thead><tr><th>会议</th><th>年份</th><th>论文</th><th>收录状态</th><th>官方来源</th></tr></thead>
              <tbody>{manifest.collections.map(row => <tr key={row.key}><th scope="row">{row.venue}</th><td>{row.year}</td><td>{number(row.count)}</td>
                <td>{({ indexed: "目录已收录", program: "官方日程已收录", stale: "保留记录，等待复核", unavailable: "等待目录更新", not_scheduled: "该年未举办" })[row.status]}</td>
                <td>{row.sources?.[0] ? <a href={row.sources[0]} target="_blank" rel="noopener noreferrer">官方入口 ↗</a> : "—"}</td></tr>)}</tbody>
            </table></div>
            <p className="wb-muted">最近核对 {manifest.updatedAt?.slice(0, 10)} · 已收录 {number(manifest.total)} 篇</p>
          </section>}
          <WorkbenchAccount />
        </div>
      </main>
      {paper && <WorkbenchPaper key={paper.id} paper={paper} onClose={() => setPaper(null)} />}
      <Footer />
    </>
  );
}
