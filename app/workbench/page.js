import fs from "node:fs";
import path from "node:path";
import ResearchWorkbench from "@/components/ResearchWorkbench";
import { getAIFrontier } from "@/lib/papers";
import { normalizeText } from "@/lib/workbench-model.mjs";

export const metadata = {
  title: "科研工作台 · AI 时事跟踪",
  description: "检索八个会议的论文，记录阅读笔记和复现进度，并跨设备同步个人文献。",
};
export default function Workbench() {
  const root = path.join(process.cwd(), "data/library");
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
  const first = manifest.collections.find(collection => collection.count > 0);
  const initialPapers = first ? JSON.parse(fs.readFileSync(path.join(root, first.key + ".json"), "utf8")).items
    .sort((a, b) => normalizeText(a.title_en).localeCompare(normalizeText(b.title_en))).slice(0, 30) : [];
  return <ResearchWorkbench manifest={manifest} initialPapers={initialPapers} recommendations={getAIFrontier().items.slice(0, 4)} />;
}
