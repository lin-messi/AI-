"use client";

import { useCallback, useEffect, useRef, useState } from "react";

async function api(path, options = {}) {
  const response = await fetch("/api/account/" + path, {
    credentials: "same-origin", cache: "no-store", ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
  });
  const body = await response.json();
  if (!response.ok) {
    const error = new Error(body.error || "云端服务暂时不可用");
    error.status = response.status;
    error.current = body.current;
    throw error;
  }
  return body;
}

export default function useResearchAccount(ready) {
  const [account, setAccount] = useState(null);
  const [documents, setDocuments] = useState({});
  const [cloudEnabled, setCloudEnabled] = useState(null);
  const [syncMessage, setSyncMessage] = useState("");
  const identity = useRef(null);
  const records = useRef({});
  const generation = useRef(0);
  const queue = useRef(Promise.resolve());

  const install = useCallback((user, docs) => {
    identity.current = user;
    records.current = Object.fromEntries(docs.map(document => [document.id, document]));
    setAccount(user);
    setDocuments(records.current);
  }, []);

  const refreshAccount = useCallback(async () => {
    const epoch = generation.current;
    try {
      const session = await api("session");
      if (epoch !== generation.current) return;
      setCloudEnabled(session.enabled);
      if (!session.user) { install(null, []); return; }
      await queue.current.catch(() => {});
      const state = await api("state");
      if (epoch !== generation.current) return;
      install(session.user, state.documents);
      setSyncMessage("");
    } catch (error) {
      if (epoch !== generation.current) return;
      if (error.status === 503 || error instanceof SyntaxError) setCloudEnabled(false);
      else if (identity.current) setSyncMessage(error.message);
    }
  }, [install]);

  useEffect(() => {
    if (!ready) return;
    refreshAccount();
    function onFocus() { refreshAccount(); }
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [ready, refreshAccount]);

  async function loginAccount(action, credentials) {
    generation.current++;
    const response = await api(action, { method: "POST", body: JSON.stringify(credentials) });
    install(response.user, []);
    setCloudEnabled(true);
    setSyncMessage("");
    try {
      const state = await api("state");
      install(response.user, state.documents);
    } catch {
      setSyncMessage("已登录，云端记录暂未载入，请刷新后重试。");
    }
    return response;
  }

  async function logoutAccount() {
    await queue.current.catch(() => {});
    await api("logout", { method: "POST", body: "{}" });
    generation.current++;
    install(null, []);
    setSyncMessage("");
  }

  function saveResearchDocument(id, patch, baseRevision) {
    const username = identity.current?.username;
    const task = async () => {
      if (!username || identity.current?.username !== username) throw new Error("请先登录");
      let document = records.current[id];
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await api("document", {
            method: "PUT",
            body: JSON.stringify({ id, patch, baseRevision: baseRevision ?? document?.revision ?? 0 }),
          });
          records.current = { ...records.current, [id]: response.document };
          setDocuments(records.current);
          setSyncMessage("");
          return response.document;
        } catch (error) {
          if (error.status === 409 && error.current) {
            document = error.current;
            records.current = { ...records.current, [id]: document };
            setDocuments(records.current);
            if (baseRevision === undefined && attempt === 0) continue;
          }
          setSyncMessage(error.message);
          throw error;
        }
      }
    };
    const result = queue.current.catch(() => {}).then(task);
    queue.current = result;
    return result;
  }

  return { account, documents, cloudEnabled, syncMessage, refreshAccount, loginAccount, logoutAccount, saveResearchDocument };
}
