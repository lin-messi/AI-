"use client";

import { useState } from "react";
import { useApp } from "@/components/AppProvider";

export default function WorkbenchAccount() {
  const { account, cloudEnabled, loginAccount, logoutAccount, browserFavorites, documents, saveResearchDocument, syncMessage } = useApp();
  const [mode, setMode] = useState("login");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [notice, setNotice] = useState("");
  const candidates = browserFavorites.filter(item => !documents[item.id]?.favorite);
  async function authenticate(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError("");
    try {
      const result = await loginAccount(mode, values);
      setRecoveryCode(result.recoveryCode || "");
      form.reset();
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  async function importBrowser() {
    setBusy(true);
    setError("");
    let count = 0;
    try {
      for (const item of candidates) {
        await saveResearchDocument(item.id, { favorite: true, ...(item.read ? { read: true } : {}), ...(item.paper ? { paper: item.paper } : {}) });
        count++;
        setNotice("已迁移 " + count + " / " + candidates.length);
      }
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  return (
    <section className="wb-account" id="workbench-account" aria-label="个人账号">
      {account ? (
        <>
          <div className="wb-account-line"><strong>{account.username}</strong><span className="wb-connected">云端同步已连接</span></div>
          {recoveryCode && <div className="wb-recovery" role="status">
            <strong>请保存账户恢复码</strong>
            <p>忘记密码时，可用它恢复账户。恢复码仅在此处显示一次。</p>
            <code>{recoveryCode}</code>
            <button className="btn" onClick={() => setRecoveryCode("")}>我已保存</button>
          </div>}
          {candidates.length > 0 && <button className="btn" disabled={busy} onClick={importBrowser}>导入此浏览器的 {candidates.length} 条收藏</button>}
          <button className="wb-link-button" disabled={busy} onClick={async () => {
            setBusy(true);
            try { await logoutAccount(); setRecoveryCode(""); } catch (failure) { setError(failure.message); }
            finally { setBusy(false); }
          }}>退出账号</button>
          {(notice || syncMessage) && <p className="wb-message" role="status">{syncMessage || notice}</p>}
        </>
      ) : (
        <>
          <h2>{mode === "register" ? "创建个人账号" : mode === "recover" ? "恢复账户" : "登录同步工作台"}</h2>
          <p className="wb-muted">在电脑和手机上同步收藏、笔记、课题与复现进度。</p>
          <form className="wb-auth-form" onSubmit={authenticate}>
            <label>用户名<input name="username" required minLength={3} maxLength={40} pattern="[a-zA-Z0-9][a-zA-Z0-9_-]{2,39}" autoComplete="username" placeholder="3–40 位字母、数字、_ 或 -" /></label>
            {mode === "recover" && <label>恢复码<input name="recoveryCode" required autoComplete="off" /></label>}
            <label>{mode === "recover" ? "新密码" : "密码"}<input name="password" type="password" required minLength={12} maxLength={256}
              autoComplete={mode === "login" ? "current-password" : "new-password"} placeholder="至少 12 位" /></label>
            <button className="btn active" disabled={busy || cloudEnabled === false}>{busy ? "正在处理…" : mode === "register" ? "注册并登录" : mode === "recover" ? "重设密码" : "登录"}</button>
          </form>
          <div className="wb-inline-actions">
            {["login", "register", "recover"].filter(item => item !== mode).map(item => <button className="wb-link-button" key={item}
              onClick={() => { setMode(item); setError(""); }}>{item === "login" ? "已有账号，登录" : item === "register" ? "创建账号" : "使用恢复码找回"}</button>)}
          </div>
          {cloudEnabled === false && <p className="wb-message">云端服务尚未就绪，可先浏览论文库。</p>}
        </>
      )}
      {error && <p className="wb-error" role="alert">{error}</p>}
    </section>
  );
}
