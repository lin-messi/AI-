// 同域 PDF 代理：arXiv/bioRxiv 的 PDF 设置了 frame-ancestors，无法直接 iframe。
// 通过本域代理转发，去除限制头，使其可在站内 <iframe> 中打开。
// 仅允许白名单学术站点，防止 SSRF。
export const dynamic = "force-dynamic";

const ALLOW_HOSTS = [
  "media.eventhosts.cc",
  "ojs.aaai.org", "openaccess.thecvf.com", "www.ecva.net", "proceedings.neurips.cc",
  "papers.nips.cc", "proceedings.mlr.press", "www.ijcai.org", "ijcai.org", "openreview.net", "raw.githubusercontent.com",
  "arxiv.org",
  "www.arxiv.org",
  "biorxiv.org",
  "www.biorxiv.org",
  "medrxiv.org",
  "www.medrxiv.org",
];

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const target = searchParams.get("url") || "";
  let u;
  try {
    u = new URL(target);
  } catch {
    return new Response("无效的 URL", { status: 400 });
  }
  if (u.protocol !== "https:" || !ALLOW_HOSTS.includes(u.host)) {
    return new Response("不允许的来源", { status: 403 });
  }
  try {
    let upstream;
    for (let redirects = 0; redirects <= 5; redirects++) {
      upstream = await fetch(u.toString(), {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; AIPapersTracker/1.0)" },
        redirect: "manual",
        signal: AbortSignal.timeout(30000),
      });
      if (![301, 302, 303, 307, 308].includes(upstream.status)) break;
      const location = upstream.headers.get("location");
      await upstream.body?.cancel();
      if (!location || redirects === 5) return new Response("重定向失败", { status: 502 });
      u = new URL(location, u);
      if (u.protocol !== "https:" || !ALLOW_HOSTS.includes(u.host)) {
        return new Response("不允许的重定向来源", { status: 403 });
      }
    }
    if (!upstream.ok) {
      return new Response(`上游错误 ${upstream.status}`, { status: 502 });
    }
    const contentType = upstream.headers.get("content-type") || "";
    if (!/application\/(?:pdf|octet-stream)/i.test(contentType)) {
      await upstream.body?.cancel();
      return new Response("来源尚未提供可直接阅读的 PDF，请打开原文", { status: 422 });
    }
    return new Response(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch (e) {
    return new Response(`代理失败：${e.message}`, { status: 502 });
  }
}
