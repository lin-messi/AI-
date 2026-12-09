import { normalizeText, safeURL } from "../lib/workbench-model.mjs";
const HOSTS = new Set(["eccv.ecva.net", "neurips.cc", "iclr.cc", "ojs.aaai.org", "openaccess.thecvf.com", "www.ecva.net", "proceedings.neurips.cc",
  "papers.nips.cc", "proceedings.mlr.press", "www.ijcai.org", "ijcai.org", "openreview.net"]);

function text(html) {
  return String(html || "").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, " ").replace(/&#(x[0-9a-f]+|\d+);/gi, (match, code) => {
      const point = code[0].toLowerCase() === "x" ? parseInt(code.slice(1), 16) : Number(code);
      return point <= 0x10ffff ? String.fromCodePoint(point) : " ";
    }).replace(/&(amp|quot|apos|lt|gt|nbsp);/g, (match, name) => ({ amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " })[name])
    .replace(/\s+/g, " ").trim();
}
export function extractPaperMetadata(html, paper) {
  const meta = new Map();
  for (const match of html.matchAll(/<meta\s+[^>]*>/gi)) {
    const attributes = new Map([...match[0].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(value => [value[1].toLowerCase(), value[2] ?? value[3]]));
    const name = attributes.get("name") || attributes.get("property");
    if (name && attributes.has("content")) meta.set(name.toLowerCase(), text(attributes.get("content")));
  }
  const title = meta.get("citation_title");
  const identity = value => normalizeText(value).replace(/[^\p{L}\p{N}]/gu, "");
  if (title && identity(title) !== identity(paper.title_en)) return {};
  let abstract = meta.get("citation_abstract");
  if (!abstract) {
    const match = html.match(/<div[^>]*\bid=["']abstract["'][^>]*>([\s\S]*?)<\/div>/i)
      || html.match(/<section[^>]*class=["'][^"']*\babstract\b[^"']*["'][^>]*>([\s\S]*?)<\/section>/i)
      || html.match(/<div[^>]*class=["'][^"']*\babstract\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)
      || html.match(/<h[234][^>]*>\s*Abstract\s*<\/h[234]>\s*<p[^>]*>([\s\S]*?)<\/p>/i);
    abstract = text(match?.[1]).replace(/^Abstract\s*/i, "");
  }
  const doi = meta.get("citation_doi");
  const pdf = safeURL(meta.get("citation_pdf_url"));
  return {
    ...(abstract && abstract.length > 40 ? { abstract_en: abstract.slice(0, 20000) } : {}),
    ...(doi && /^10\.\d{4,9}\//.test(doi) ? { doi } : {}),
    ...(pdf ? { pdf_url: pdf } : {}),
  };
}

export async function enrichPaperMetadata(paper, request = fetch) {
  const original = safeURL(paper.url);
  if (!original || !HOSTS.has(new URL(original).host)) return paper;
  if (paper.abstract_en && paper.pdf_url) return paper;
  let url = original;
  for (let redirects = 0; redirects < 4; redirects++) {
    const res = await request(url, { redirect: "manual", signal: AbortSignal.timeout(12000) });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const location = safeURL(res.headers.get("location"), url);
      await res.body?.cancel();
      if (!location || !HOSTS.has(new URL(location).host)) return paper;
      url = location;
      continue;
    }
    if (!res.ok || !(res.headers.get("content-type") || "").includes("text/html")) return paper;
    const reader = res.body.getReader();
    const chunks = [];
    let bytes = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 2000000) { await reader.cancel(); return paper; }
      chunks.push(value);
    }
    const body = new Uint8Array(bytes);
    let start = 0;
    for (const chunk of chunks) { body.set(chunk, start); start += chunk.length; }
    return { ...paper, ...extractPaperMetadata(new TextDecoder().decode(body), paper) };
  }
  return paper;
}
