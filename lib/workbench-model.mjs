export const CONFERENCES = ["AAAI", "CVPR", "ICCV", "ECCV", "NeurIPS", "ICML", "ICLR", "IJCAI"];
export const LIBRARY_YEARS = [2026, 2025, 2024];
export const RESEARCH_TOPICS = [
  { key: "vision", zh: "计算机视觉", en: "Computer vision", pattern: /computer vision|image|visual|video|3d|point cloud|detection|segmentation|视觉|图像|视频|检测|分割/i },
  { key: "learning", zh: "机器学习", en: "Machine learning", pattern: /learning|optimization|reasoning|language model|transformer|neural|reinforcement|机器学习|学习|推理/i },
  { key: "robotics", zh: "机器人与 RM", en: "Robotics & RM", pattern: /robot|autonom|navigation|visual odometry|slam|unmanned|trajectory|control policy|visible.light|optical communication|机器人|导航|无人机|可见光/i },
];
export function scheduledConference(venue, year) {
  return !(venue === "ICCV" && year % 2 === 0 || venue === "ECCV" && year % 2 === 1);
}
export const normalizeText = value => String(value || "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
export function researchTopics(title) {
  return RESEARCH_TOPICS.filter(topic => topic.pattern.test(title)).map(topic => topic.key);
}
export function safeURL(value, base) {
  try {
    const url = new URL(value, base);
    if (url.protocol === "http:" && /(?:^|\.)arxiv\.org$/.test(url.hostname)) url.protocol = "https:";
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
export function toRIS(papers) {
  const clean = value => String(value || "").replace(/[\r\n]+/g, " ").trim();
  return papers.map(paper => [
    "TY  - CPAPER", "TI  - " + clean(paper.title_en),
    ...((paper.authors || []).map(author => "AU  - " + clean(author))),
    "PY  - " + paper.year, "T2  - " + clean(paper.venue),
    paper.doi && "DO  - " + clean(paper.doi),
    paper.abstract_en && "AB  - " + clean(paper.abstract_en),
    paper.url && "UR  - " + clean(paper.url),
    paper.pdf_url && "L1  - " + clean(paper.pdf_url), "ER  - ",
  ].filter(Boolean).join("\r\n")).join("\r\n\r\n");
}
export function searchTokens(query) {
  const aliases = [
    [/计算机视觉/g, "computer vision"], [/目标检测/g, "object detection"], [/图像分割/g, "image segmentation"],
    [/机器学习/g, "machine learning"], [/强化学习/g, "reinforcement learning"], [/扩散模型/g, "diffusion"],
    [/可见光通信/g, "visible light"], [/光通信/g, "optical communication"], [/无人机/g, "uav"],
    [/机器人/g, "robot"], [/导航/g, "navigation"], [/自瞄/g, "aiming"],
  ];
  let text = normalizeText(query).replace(/https?:\/\/(?:dx\.)?doi\.org\//g, "").replace(/(?:https?:\/\/arxiv\.org\/(?:abs|pdf)\/|arxiv:)/g, "");
  for (const [from, to] of aliases) text = text.replace(from, to);
  return (text.match(/[\p{L}\p{N}]+/gu) || []).slice(0, 12);
}
