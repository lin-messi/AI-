"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bookmark,
  Check,
  ChevronRight,
  CircleUserRound,
  Compass,
  Database,
  FileText,
  FlaskConical,
  FolderOpen,
  LayoutDashboard,
  Moon,
  Search,
  SlidersHorizontal,
  Sun,
  X,
} from "lucide-react";
import { useApp } from "@/components/AppProvider";
import WorkbenchAccount from "@/components/WorkbenchAccount";
import WorkbenchPaper, {
  exportRIS,
  READING_STATES,
} from "@/components/WorkbenchPaper";
import {
  CONFERENCES,
  LIBRARY_YEARS,
  RESEARCH_TOPICS,
} from "@/lib/workbench-model.mjs";

const VIEWS = [
  ["overview", "研究概览", LayoutDashboard],
  ["library", "会议论文库", Search],
  ["mine", "我的文献", Bookmark],
  ["coverage", "收录进度", Database],
];
const EXAMPLES = [
  "无人机视觉导航",
  "小样本目标检测",
  "多目标跟踪",
  "可见光通信",
];
const number = (value) => Number(value).toLocaleString("zh-CN");
const stateOf = (document) =>
  document?.status || (document?.read ? "read" : "inbox");
const emptyFilters = { q: "", venue: "", year: "", topic: "" };

function SearchForm({
  filters,
  change,
  submit,
  loading,
  inputRef,
  expanded = false,
}) {
  return (
    <form
      className={"wb-search" + (expanded ? " wb-search-expanded" : "")}
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        submit(filters);
      }}
    >
      <div className="wb-search-field">
        <Search size={21} aria-hidden="true" />
        <label className="wb-sr-only" htmlFor="workbench-search">
          全库检索
        </label>
        <input
          ref={inputRef}
          id="workbench-search"
          type="search"
          value={filters.q}
          maxLength={200}
          onChange={(event) => change({ ...filters, q: event.target.value })}
          placeholder="输入中文研究问题、英文标题、作者或 DOI"
        />
        <button className="wb-primary" type="submit" disabled={loading}>
          {loading ? "正在检索…" : "检索"}
          <ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>
      {expanded && (
        <div className="wb-filter-row">
          <SlidersHorizontal size={15} aria-hidden="true" />
          <label>
            <span className="wb-sr-only">会议</span>
            <select
              aria-label="会议"
              value={filters.venue}
              onChange={(event) =>
                change({ ...filters, venue: event.target.value })
              }
            >
              <option value="">全部会议</option>
              {CONFERENCES.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <label>
            <span className="wb-sr-only">年份</span>
            <select
              aria-label="年份"
              value={filters.year}
              onChange={(event) =>
                change({ ...filters, year: event.target.value })
              }
            >
              <option value="">全部年份</option>
              {LIBRARY_YEARS.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <label>
            <span className="wb-sr-only">方向</span>
            <select
              aria-label="方向"
              value={filters.topic}
              onChange={(event) =>
                change({ ...filters, topic: event.target.value })
              }
            >
              <option value="">全部方向</option>
              {RESEARCH_TOPICS.map((topic) => (
                <option key={topic.key} value={topic.key}>
                  {topic.zh}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </form>
  );
}

function PaperList({ papers, open, documents = {}, cards = false }) {
  const { favs, toggleFav } = useApp();
  if (!papers.length)
    return (
      <div className="wb-empty">
        <Search size={25} aria-hidden="true" />
        <h3>没有找到匹配的论文</h3>
        <p>可以调整研究关键词，或扩大会议和年份范围。</p>
      </div>
    );
  return (
    <ul className={"wb-papers" + (cards ? " wb-paper-grid" : "")}>
      {papers.map((paper) => {
        const saved = favs.has(paper.id);
        const document = documents[paper.id];
        const excerpt =
          document?.note ||
          paper.highlight_zh ||
          paper.abstract_zh ||
          paper.abstract_en;
        return (
          <li key={paper.id} className="wb-paper">
            <div className="wb-paper-top">
              <span className="wb-venue" data-venue={paper.venue}>
                {paper.venue || paper.source || "论文"}
              </span>
              {(paper.year || paper.published_at) && (
                <span>{paper.year || paper.published_at?.slice(0, 10)}</span>
              )}
              {paper.code_url && <span className="wb-code">作者代码</span>}
              <button
                className={
                  "wb-icon-button wb-save" + (saved ? " is-saved" : "")
                }
                aria-label={saved ? "取消收藏" : "收藏论文"}
                aria-pressed={saved}
                onClick={() => toggleFav(paper.id, paper)}
                title={saved ? "取消收藏" : "收藏论文"}
              >
                <Bookmark size={17} fill={saved ? "currentColor" : "none"} />
              </button>
            </div>
            <button className="wb-paper-title" onClick={() => open(paper)}>
              {paper.title_zh || paper.title_en || paper.id}
            </button>
            {paper.title_zh && (
              <p className="wb-original-title">{paper.title_en}</p>
            )}
            {paper.authors?.length > 0 && (
              <p className="wb-authors" title={paper.authors.join(", ")}>
                {paper.authors.join(", ")}
              </p>
            )}
            {excerpt && (
              <p className="wb-excerpt">
                {document?.note && <span>我的笔记 · </span>}
                {excerpt}
              </p>
            )}
            <div className="wb-paper-bottom">
              <div className="wb-paper-context">
                {document?.project && (
                  <span>
                    <FolderOpen size={13} aria-hidden="true" />
                    {document.project}
                  </span>
                )}
                {document?.status && (
                  <span className="wb-reading-tag">
                    {
                      READING_STATES.find(
                        ([key]) => key === document.status,
                      )?.[1]
                    }
                  </span>
                )}
              </div>
              <button className="wb-text-action" onClick={() => open(paper)}>
                阅读论文
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export default function ResearchWorkbench({
  manifest,
  initialPapers,
  recommendations,
}) {
  const {
    account,
    documents,
    favs,
    favoritePaperMeta,
    syncMessage,
    theme,
    setTheme,
  } = useApp();
  const [view, setView] = useState("overview");
  const [filters, setFilters] = useState(emptyFilters);
  const [query, setQuery] = useState({ ...emptyFilters, offset: 0 });
  const [result, setResult] = useState({
    items: initialPapers,
    total: manifest.total,
    limit: 30,
    offset: 0,
  });
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState("");
  const [paper, setPaper] = useState(null);
  const [project, setProject] = useState("");
  const [stage, setStage] = useState("");
  const [showAccount, setShowAccount] = useState(false);
  const searchInput = useRef(null);
  const accountClose = useRef(null);
  const previousFocus = useRef(null);

  function updateAddress(nextView, nextQuery = query) {
    const params = new URLSearchParams({ view: nextView });
    if (nextView === "library")
      for (const key of Object.keys(emptyFilters))
        if (nextQuery[key]) params.set(key, nextQuery[key]);
    window.history.replaceState(null, "", "?" + params);
  }
  function navigate(next) {
    setView(next);
    updateAddress(next);
  }
  function search(next) {
    const updated = { ...next, offset: 0 };
    setFilters(next);
    setQuery(updated);
    setView("library");
    updateAddress("library", updated);
  }
  function openPaper(selected) {
    previousFocus.current = document.activeElement;
    setPaper(selected);
  }
  function closePaper() {
    setPaper(null);
    requestAnimationFrame(() => previousFocus.current?.focus());
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("view");
    if (VIEWS.some(([key]) => key === requested)) setView(requested);
    const initial = Object.fromEntries(
      Object.keys(emptyFilters).map((key) => [key, params.get(key) || ""]),
    );
    setFilters(initial);
    setQuery({ ...initial, offset: 0 });
  }, []);
  useEffect(() => {
    function shortcut(event) {
      const typing =
        event.target instanceof HTMLElement &&
        (event.target.matches("input,textarea,select") ||
          event.target.isContentEditable);
      if (event.key === "/" && !typing && !showAccount && !paper) {
        event.preventDefault();
        if (searchInput.current) searchInput.current.focus();
        else {
          navigate("library");
          requestAnimationFrame(() => searchInput.current?.focus());
        }
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });
  useEffect(() => {
    if (!showAccount) return;
    const active = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    accountClose.current?.focus();
    function escape(event) {
      if (event.key === "Escape") setShowAccount(false);
    }
    window.addEventListener("keydown", escape);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", escape);
      active?.focus();
    };
  }, [showAccount]);
  useEffect(() => {
    if (view !== "library") return;
    const controller = new AbortController();
    setLoading(true);
    setFailure("");
    const params = new URLSearchParams(
      Object.entries(query).map(([key, value]) => [key, String(value)]),
    );
    fetch("/api/library?" + params, { signal: controller.signal })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "论文库暂时无法查询");
        setResult(body);
      })
      .catch((error) => {
        if (error.name !== "AbortError") setFailure(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [query, view]);

  const saved = useMemo(() => {
    if (account)
      return Object.values(documents)
        .filter(
          (document) =>
            document.paper?.title_en &&
            (document.favorite ||
              document.note ||
              document.project ||
              ["reading", "read", "reproducing", "done"].includes(
                document.status,
              )),
        )
        .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""))
        .map((document) => ({ ...document.paper, id: document.id }));
    return [...favs].flatMap((id) => {
      const metadata = favoritePaperMeta[id];
      if (!metadata?.title_en) return [];
      const reference =
        typeof id === "string" ? id.match(/^conf:([^:]+):(\d{4}):/) : null;
      return [
        {
          ...metadata,
          id,
          ...(reference
            ? {
                venue: metadata.venue || reference[1],
                year: metadata.year || Number(reference[2]),
              }
            : {}),
        },
      ];
    });
  }, [account, documents, favs, favoritePaperMeta]);
  const projects = [
    ...new Set(
      saved.map((item) => documents[item.id]?.project).filter(Boolean),
    ),
  ].sort();
  const filtered = saved.filter(
    (item) =>
      (!project || documents[item.id]?.project === project) &&
      (!stage || stateOf(documents[item.id]) === stage),
  );
  const reading = saved.filter((item) =>
    ["reading", "reproducing"].includes(stateOf(documents[item.id])),
  );
  const indexed = manifest.collections.filter((item) => item.count > 0).length;
  const title = VIEWS.find(([key]) => key === view)?.[1];
  const modalOpen = showAccount || !!paper;

  return (
    <div className="wb-app">
      <aside className="wb-sidebar" inert={modalOpen}>
        <button className="wb-brand" onClick={() => navigate("overview")}>
          <span className="wb-brand-mark">
            <BookOpen size={21} />
          </span>
          <span>
            科研工作台<small>AI 时事跟踪</small>
          </span>
        </button>
        <nav className="wb-main-nav" aria-label="工作台导航">
          {VIEWS.map(([key, label, Icon]) => (
            <button
              key={key}
              className={view === key ? "active" : ""}
              aria-current={view === key ? "page" : undefined}
              onClick={() => navigate(key)}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{label}</span>
              {key === "mine" && saved.length > 0 && (
                <small>{saved.length}</small>
              )}
            </button>
          ))}
        </nav>
        <div className="wb-sidebar-links">
          <p>研究资料</p>
          <Link href="/papers/ai-frontier/">
            <Compass size={17} aria-hidden="true" />
            AI 前沿
          </Link>
          <Link href="/papers/topics/">
            <FolderOpen size={17} aria-hidden="true" />
            专题进展
          </Link>
          <Link href="/papers/compare/">
            <FileText size={17} aria-hidden="true" />
            同题对照
          </Link>
          <Link href="/robomaster/">
            <FlaskConical size={17} aria-hidden="true" />
            RoboMaster
          </Link>
        </div>
        <div className="wb-sidebar-foot">
          <button
            className="wb-source-link"
            onClick={() => navigate("coverage")}
          >
            <span className="wb-live-dot" />
            <span>
              官方会议目录
              <small>
                {number(manifest.total)} 条记录 · {indexed} 届会议
              </small>
            </span>
            <ChevronRight size={14} />
          </button>
          <button
            className="wb-sidebar-account"
            onClick={() => setShowAccount(true)}
          >
            <span className="wb-avatar">
              {account ? (
                account.username.slice(0, 1).toUpperCase()
              ) : (
                <CircleUserRound size={19} />
              )}
            </span>
            <span>
              {account?.username || "登录个人工作台"}
              <small>
                {account ? "收藏与笔记同步中" : "在电脑和手机间同步"}
              </small>
            </span>
            <ChevronRight size={14} />
          </button>
        </div>
      </aside>

      <div className="wb-main" inert={modalOpen}>
        <header className="wb-topbar">
          <div className="wb-breadcrumb">
            <Link href="/">AI 时事跟踪</Link>
            <ChevronRight size={13} aria-hidden="true" />
            <span>{title}</span>
          </div>
          <div className="wb-topbar-actions">
            <button
              className="wb-icon-button"
              aria-label={theme === "dark" ? "切换浅色" : "切换深色"}
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            >
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button
              className="wb-topbar-account"
              onClick={() => setShowAccount(true)}
            >
              <CircleUserRound size={17} />
              {account?.username || "登录同步"}
            </button>
          </div>
        </header>

        <main className="wb-content">
          <div className="wb-page-heading">
            <div>
              <h1>{title}</h1>
              <p>
                {view === "library" || view === "coverage"
                  ? "8 个重点会议 · 2024—2026 年"
                  : account
                    ? "继续你的阅读、笔记与复现工作。"
                    : "从发现论文，到记录研究进展。"}
              </p>
            </div>
            {view === "mine" && (
              <button
                className="wb-secondary"
                disabled={!filtered.length}
                onClick={() => exportRIS(filtered)}
              >
                <ArrowDownToLine size={16} />
                导出 Zotero 文献
              </button>
            )}
            {view === "library" && (
              <button
                className="wb-text-action"
                onClick={() => navigate("coverage")}
              >
                收录进度
                <ArrowRight size={15} />
              </button>
            )}
          </div>
          {syncMessage && (
            <p className="wb-error" role="alert">
              {syncMessage}
            </p>
          )}

          {view === "overview" && (
            <>
              <div className="wb-overview-grid">
                <section className="wb-discover">
                  <div className="wb-discover-label">
                    <Search size={16} />
                    <span>发现论文</span>
                  </div>
                  <h2>从你的研究问题开始</h2>
                  <p>中文关键词、英文标题或作者，都可以作为入口。</p>
                  <SearchForm
                    filters={filters}
                    change={setFilters}
                    submit={search}
                    loading={loading}
                    inputRef={searchInput}
                  />
                  <div className="wb-example-queries">
                    <span>试试</span>
                    {EXAMPLES.slice(0, 3).map((text) => (
                      <button
                        key={text}
                        onClick={() => search({ ...emptyFilters, q: text })}
                      >
                        {text}
                        <ArrowRight size={12} />
                      </button>
                    ))}
                  </div>
                  <p className="wb-discover-source">
                    {number(manifest.total)} 条会议目录 · AAAI / CVPR / ICCV /
                    ECCV / NeurIPS / ICML / ICLR / IJCAI
                  </p>
                </section>
                <section className="wb-progress-card">
                  <div className="wb-section-heading">
                    <h2>我的进度</h2>
                    <button
                      className="wb-icon-button"
                      aria-label="查看我的文献"
                      onClick={() => navigate("mine")}
                    >
                      <ArrowRight size={16} />
                    </button>
                  </div>
                  {[
                    ["inbox", "待读", Bookmark],
                    ["reading", "精读中", BookOpen],
                    ["reproducing", "复现中", FlaskConical],
                  ].map(([key, label, Icon]) => (
                    <button
                      className="wb-progress-row"
                      key={key}
                      onClick={() => {
                        setStage(key);
                        navigate("mine");
                      }}
                    >
                      <span>
                        <Icon size={16} />
                        {label}
                      </span>
                      <strong>
                        {
                          saved.filter(
                            (item) => stateOf(documents[item.id]) === key,
                          ).length
                        }
                      </strong>
                    </button>
                  ))}
                  {!account && (
                    <button
                      className="wb-text-action"
                      onClick={() => setShowAccount(true)}
                    >
                      登录后同步研究进度
                      <ArrowRight size={14} />
                    </button>
                  )}
                </section>
              </div>
              <section className="wb-section">
                <div className="wb-section-heading">
                  <h2>继续阅读与复现</h2>
                  <button
                    className="wb-text-action"
                    onClick={() => navigate("mine")}
                  >
                    我的文献
                    <ArrowRight size={14} />
                  </button>
                </div>
                {reading.length ? (
                  <PaperList
                    papers={reading.slice(0, 4)}
                    open={openPaper}
                    documents={documents}
                    cards
                  />
                ) : (
                  <div className="wb-start">
                    <span className="wb-empty-icon">
                      <BookOpen size={23} />
                    </span>
                    <div>
                      <h3>还没有进行中的论文</h3>
                      <p>收藏论文后，在阅读页记录笔记、课题和复现进度。</p>
                    </div>
                    <button
                      className="wb-secondary"
                      onClick={() => navigate("library")}
                    >
                      浏览论文库
                      <ArrowRight size={15} />
                    </button>
                  </div>
                )}
              </section>
              {projects.length > 0 && (
                <section className="wb-section">
                  <div className="wb-section-heading">
                    <h2>我的课题</h2>
                  </div>
                  <div className="wb-projects">
                    {projects.map((name) => (
                      <button
                        key={name}
                        onClick={() => {
                          setProject(name);
                          navigate("mine");
                        }}
                      >
                        <FolderOpen size={17} />
                        <span>{name}</span>
                        <small>
                          {
                            saved.filter(
                              (item) => documents[item.id]?.project === name,
                            ).length
                          }{" "}
                          篇
                        </small>
                        <ArrowRight size={14} />
                      </button>
                    ))}
                  </div>
                </section>
              )}
              <section className="wb-section">
                <div className="wb-section-heading">
                  <h2>近期 AI 前沿</h2>
                  <Link className="wb-text-action" href="/papers/ai-frontier/">
                    查看全部
                    <ArrowRight size={14} />
                  </Link>
                </div>
                <PaperList
                  papers={recommendations.slice(0, 4)}
                  open={openPaper}
                  documents={documents}
                  cards
                />
              </section>
            </>
          )}

          {view === "library" && (
            <>
              <SearchForm
                filters={filters}
                change={setFilters}
                submit={search}
                loading={loading}
                inputRef={searchInput}
                expanded
              />
              <div className="wb-conference-tabs" aria-label="快捷会议筛选">
                {["", ...CONFERENCES].map((venue) => (
                  <button
                    key={venue}
                    aria-pressed={query.venue === venue}
                    onClick={() => search({ ...filters, venue })}
                  >
                    {venue || "全部会议"}
                  </button>
                ))}
              </div>
              <div className="wb-results-head">
                <p aria-live="polite">
                  {loading ? (
                    /\p{Script=Han}/u.test(query.q) ? (
                      "正在转换中文并检索论文…"
                    ) : (
                      "正在检索论文…"
                    )
                  ) : (
                    <>
                      <strong>{number(result.total)}</strong> 篇匹配
                      {result.query && <span> · {result.query}</span>}
                    </>
                  )}
                </p>
                <span>年份优先 · 组内相关度排序</span>
              </div>
              {!loading &&
                result.queryTerms?.length > 0 &&
                /\p{Script=Han}/u.test(result.query || "") && (
                  <div className="wb-query-terms">
                    <span>
                      {result.querySource === "ai"
                        ? "中文智能转换"
                        : "实际检索词"}
                    </span>
                    {result.queryTerms.map((term) => (
                      <span className="wb-term" key={term}>
                        {term}
                      </span>
                    ))}
                  </div>
                )}
              {!loading && result.queryNotice && (
                <p className="wb-message wb-query-notice">{result.queryNotice}</p>
              )}
              {query.topic && (
                <p className="wb-muted wb-filter-hint">
                  方向按标题归类，可清除方向条件扩大范围。
                </p>
              )}
              {failure ? (
                <div className="wb-error" role="alert">
                  {failure}
                  <button
                    className="wb-text-action"
                    onClick={() => setQuery({ ...query })}
                  >
                    重试
                  </button>
                </div>
              ) : loading ? (
                <div
                  className="wb-search-loading"
                  role="status"
                  aria-label="正在载入论文"
                >
                  <div />
                  <div />
                  <div />
                </div>
              ) : (
                <PaperList
                  papers={result.items}
                  open={openPaper}
                  documents={documents}
                />
              )}
              {!failure && !loading && (
                <div className="wb-pagination">
                  <span>
                    {result.total ? result.offset + 1 : 0}—
                    {Math.min(
                      result.total,
                      result.offset + result.items.length,
                    )}{" "}
                    / {number(result.total)}
                  </span>
                  <div>
                    <button
                      className="wb-secondary"
                      disabled={result.offset === 0}
                      onClick={() =>
                        setQuery({
                          ...query,
                          offset: Math.max(0, result.offset - result.limit),
                        })
                      }
                    >
                      <ArrowLeft size={15} />
                      上一页
                    </button>
                    <button
                      className="wb-secondary"
                      disabled={result.offset + result.limit >= result.total}
                      onClick={() =>
                        setQuery({
                          ...query,
                          offset: result.offset + result.limit,
                        })
                      }
                    >
                      下一页
                      <ArrowRight size={15} />
                    </button>
                  </div>
                </div>
              )}
              <details className="wb-source-details">
                <summary>来源与收录范围</summary>
                <p>
                  论文来自官方论文集与公开日程。最新 ECCV、NeurIPS
                  部分内容按官方日程收录，正式论文集发布后继续核对。最近核对{" "}
                  {manifest.updatedAt?.slice(0, 10)}。
                </p>
              </details>
            </>
          )}

          {view === "mine" && (
            <>
              <div className="wb-saved-filters">
                <label>
                  课题
                  <select
                    aria-label="课题"
                    value={project}
                    onChange={(event) => setProject(event.target.value)}
                  >
                    <option value="">全部课题</option>
                    {projects.map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </select>
                </label>
                <label>
                  阅读进度
                  <select
                    aria-label="进度"
                    value={stage}
                    onChange={(event) => setStage(event.target.value)}
                  >
                    <option value="">全部进度</option>
                    {READING_STATES.map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <span>{filtered.length} 篇文献</span>
              </div>
              {!account && (
                <div className="wb-login-notice">
                  <CircleUserRound size={19} />
                  <p>当前展示浏览器收藏，登录后可以迁移并跨设备同步。</p>
                  <button
                    className="wb-text-action"
                    onClick={() => setShowAccount(true)}
                  >
                    登录同步
                    <ArrowRight size={14} />
                  </button>
                </div>
              )}
              {filtered.length ? (
                <PaperList
                  papers={filtered}
                  open={openPaper}
                  documents={documents}
                />
              ) : (
                <div className="wb-empty">
                  <Bookmark size={26} />
                  <h3>
                    {saved.length ? "这个分类下还没有文献" : "还没有收藏论文"}
                  </h3>
                  <p>在论文卡片上点击收藏，或在阅读页保存笔记。</p>
                  <button
                    className="wb-primary"
                    onClick={() => navigate("library")}
                  >
                    查找论文
                    <ArrowRight size={15} />
                  </button>
                </div>
              )}
            </>
          )}

          {view === "coverage" && (
            <>
              <div className="wb-coverage-summary">
                <span>
                  <strong>{number(manifest.total)}</strong>条目录记录
                </span>
                <span>
                  <strong>{indexed}</strong>个已收录届次
                </span>
                <span>
                  <Check size={17} />
                  官方来源可追溯
                </span>
              </div>
              <div className="wb-table-scroll">
                <table className="wb-coverage">
                  <caption className="wb-sr-only">
                    2024—2026 会议收录进度
                  </caption>
                  <thead>
                    <tr>
                      <th>会议</th>
                      <th>年份</th>
                      <th>收录论文</th>
                      <th>状态</th>
                      <th>来源</th>
                    </tr>
                  </thead>
                  <tbody>
                    {manifest.collections.map((row) => (
                      <tr key={row.key}>
                        <th scope="row">
                          <span className="wb-venue" data-venue={row.venue}>
                            {row.venue}
                          </span>
                        </th>
                        <td>{row.year}</td>
                        <td>{number(row.count)}</td>
                        <td>
                          <span className={"wb-source-status " + row.status}>
                            {
                              {
                                indexed: "目录已收录",
                                program: "官方日程已收录",
                                stale: "等待复核",
                                unavailable: "等待目录更新",
                                not_scheduled: "该年未举办",
                              }[row.status]
                            }
                          </span>
                        </td>
                        <td>
                          {row.sources?.[0] ? (
                            <a
                              href={row.sources[0]}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              官方入口
                              <ArrowRight size={13} />
                            </a>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="wb-coverage-note">
                每周日北京时间 11:31 自动核对更新 · 最近核对{" "}
                {manifest.updatedAt?.slice(0, 10)}
              </p>
            </>
          )}
        </main>
        <footer className="wb-footer">
          <span>AI 时事跟踪 · 科研工作台</span>
          <Link href="/">
            返回资讯站
            <ArrowRight size={13} />
          </Link>
        </footer>
      </div>

      <div
        className="wb-account-mask"
        hidden={!showAccount}
        onClick={(event) => {
          if (event.target === event.currentTarget) setShowAccount(false);
        }}
      >
        <section
          className="wb-account-dialog"
          role="dialog"
          aria-modal="true"
          aria-label="个人账号"
          onKeyDown={(event) => {
            if (event.key !== "Tab") return;
            const controls = [
              ...event.currentTarget.querySelectorAll(
                "button:not(:disabled),input,select,a[href]",
              ),
            ];
            if (event.shiftKey && document.activeElement === controls[0]) {
              event.preventDefault();
              controls.at(-1)?.focus();
            } else if (
              !event.shiftKey &&
              document.activeElement === controls.at(-1)
            ) {
              event.preventDefault();
              controls[0]?.focus();
            }
          }}
        >
          <button
            ref={accountClose}
            className="wb-icon-button wb-account-close"
            aria-label="关闭账号面板"
            onClick={() => setShowAccount(false)}
          >
            <X size={20} />
          </button>
          <WorkbenchAccount />
        </section>
      </div>
      {paper && (
        <WorkbenchPaper key={paper.id} paper={paper} onClose={closePaper} />
      )}
    </div>
  );
}
