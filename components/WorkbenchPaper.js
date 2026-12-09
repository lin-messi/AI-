"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { toRIS } from "@/lib/workbench-model.mjs";

export function exportRIS(papers) {
  const blob = new Blob([toRIS(papers)], { type: "application/x-research-info-systems;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "research-papers.ris";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const READING_STATES = [
  ["inbox", "待读"], ["reading", "精读中"], ["read", "已读"], ["reproducing", "复现中"], ["done", "已复现"],
];

export default function WorkbenchPaper({ paper: original, onClose }) {
  const { account, documents, saveResearchDocument, favs, toggleFav } = useApp();
  const [paper, setPaper] = useState(original);
  const initial = documents[original.id];
  const [draft, setDraft] = useState({ note: initial?.note || "", project: initial?.project || "", status: initial?.status || "inbox" });
  const [baseline, setBaseline] = useState(draft);
  const [revision, setRevision] = useState(initial?.revision || 0);
  const [loading, setLoading] = useState(false);
  const [digest, setDigest] = useState(original.digest_zh || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [showPDF, setShowPDF] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  const changedRemotely = (documents[original.id]?.revision || 0) !== revision;

  useEffect(() => {
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = old; };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    if (!original.venue || !original.year || !original.id.startsWith("conf:")) return;
    setLoading(true);
    const query = new URLSearchParams({ collection: original.venue.toLowerCase() + "-" + original.year, id: original.id });
    fetch("/api/library/detail?" + query, { signal: controller.signal }).then(async response => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setPaper(result.paper);
      if (result.notice) setMessage(result.notice);
    }).catch(failure => { if (failure.name !== "AbortError") setMessage("暂时无法补取摘要，可打开原文查看。"); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [original]);
  useEffect(() => {
    const latest = documents[original.id];
    if (latest && (latest.note || "") === baseline.note && (latest.project || "") === baseline.project && (latest.status || "inbox") === baseline.status) setRevision(latest.revision);
  }, [documents, original.id, baseline]);

  function close() {
    if (!dirty || window.confirm("笔记尚未保存，确定关闭这篇论文？")) onClose();
  }
  useEffect(() => {
    function escape(event) { if (event.key === "Escape") close(); }
    function unload(event) { if (dirty) { event.preventDefault(); event.returnValue = ""; } }
    window.addEventListener("keydown", escape);
    window.addEventListener("beforeunload", unload);
    return () => { window.removeEventListener("keydown", escape); window.removeEventListener("beforeunload", unload); };
  });

  async function save() {
    setBusy(true);
    setError("");
    try {
      const document = await saveResearchDocument(paper.id, { ...draft, paper,
        read: ["read", "done"].includes(draft.status), favorite: true }, revision);
      setRevision(document.revision);
      setBaseline(draft);
      setMessage("已保存到云端");
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  function reloadCloud() {
    if (dirty && !window.confirm("载入云端版本会替换编辑框里的未保存内容，确定继续？")) return;
    const latest = documents[paper.id] || {};
    const next = { note: latest.note || "", project: latest.project || "", status: latest.status || "inbox" };
    setDraft(next);
    setBaseline(next);
    setRevision(latest.revision || 0);
    setError("");
  }
  async function translate() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/translate", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: paper.title_en, abstract: paper.abstract_en }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "解读暂时不可用");
      setDigest(result.digest_zh);
      setPaper(current => ({ ...current, title_zh: current.title_zh || result.title_zh, abstract_zh: result.abstract_zh }));
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return (
    <div className="wb-detail-mask" onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <section className="wb-detail" onKeyDown={event => {
        if (event.key !== "Tab") return;
        const nodes = [...event.currentTarget.querySelectorAll("button:not(:disabled), a[href], input, select, textarea, iframe")];
        const first = nodes[0];
        const last = nodes.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }} role="dialog" aria-modal="true" aria-labelledby="wb-paper-title">
        <div className="wb-detail-header"><span className="wb-muted">{paper.venue} {paper.year}</span><button className="btn" autoFocus onClick={close}>关闭</button></div>
        <h2 id="wb-paper-title">{paper.title_zh || paper.title_en}</h2>
        {paper.title_zh && <p className="wb-original-title">{paper.title_en}</p>}
        <p className="wb-muted">{paper.authors?.join(", ")}</p>
        <div className="wb-inline-actions">
          <a className="btn" href={paper.url} target="_blank" rel="noopener noreferrer">原文</a>
          {paper.pdf_url && <button className="btn" onClick={() => setShowPDF(value => !value)}>{showPDF ? "收起 PDF" : "阅读 PDF"}</button>}
          {paper.code_url && <a className="btn" href={paper.code_url} target="_blank" rel="noopener noreferrer">作者代码</a>}
          <button className="btn" onClick={() => toggleFav(paper.id, paper)}>{favs.has(paper.id) ? "已收藏" : "收藏"}</button>
          <button className="btn" onClick={() => exportRIS([paper])}>导出至 Zotero（RIS）</button>
        </div>
        {paper.track && <p className="wb-muted">{paper.track}</p>}
        {paper.doi && <p className="wb-muted">DOI · {paper.doi}</p>}
        {showPDF && <iframe className="wb-pdf" title="论文 PDF" src={"/api/paper-pdf?url=" + encodeURIComponent(paper.pdf_url)} />}
        <div className="wb-reader-columns">
          <div>
            <h3>摘要</h3>
            <p className="wb-abstract">{paper.abstract_zh || paper.abstract_en || (loading ? "正在从原文补取摘要…" : "该目录未提供摘要，可打开原文查看。")}</p>
            {(digest || paper.abstract_en) && <div className="wb-digest">
              <h3>基于摘要的中文解读</h3>
              {digest ? <p>{digest}</p> : <button className="btn" disabled={busy || paper.abstract_en.length > 10000} onClick={translate}>{busy ? "正在生成…" : "生成中文解读"}</button>}
            </div>}
          </div>
          <form className="wb-notebook" onSubmit={event => { event.preventDefault(); save(); }}>
            <h3>我的阅读与复现</h3>
            <label>当前进度<select aria-label="当前进度" value={draft.status} onChange={event => setDraft({ ...draft, status: event.target.value })}>
              {READING_STATES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
            <label>所属课题<input value={draft.project} maxLength={120} placeholder="例如，视觉导航 / 可见光通信"
              onChange={event => setDraft({ ...draft, project: event.target.value })} /></label>
            <label>笔记与复现清单<textarea value={draft.note} maxLength={20000} rows={12}
              placeholder={"研究问题与贡献\n实验数据与基线\n复现环境、硬件与权重\n运行步骤与结果\n下一步"}
              onChange={event => setDraft({ ...draft, note: event.target.value })} /></label>
            <button className="btn active" disabled={!account || busy}>{busy ? "正在处理…" : "保存到云端"}</button>
            {!account && <p className="wb-muted">登录后可保存笔记，并在其他设备继续阅读。</p>}
            {changedRemotely && <button type="button" className="wb-link-button" onClick={reloadCloud}>载入最新云端记录</button>}
            {dirty && <p className="wb-muted">有未保存的修改</p>}
          </form>
        </div>
        {message && <p className="wb-message" role="status">{message}</p>}
        {error && <p className="wb-error" role="alert">{error}</p>}
      </section>
    </div>
  );
}
