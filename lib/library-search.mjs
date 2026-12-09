import { normalizeText } from "./workbench-model.mjs";

const CONCEPTS = [
  [
    "多目标跟踪|多物体跟踪",
    ["multi object tracking", "multiple object tracking", "mot"],
  ],
  [
    "目标跟踪|物体跟踪",
    ["object tracking", "target tracking", "visual tracking"],
  ],
  ["目标检测|物体检测", ["object detection", "target detection"]],
  ["语义分割", ["semantic segmentation"]],
  ["实例分割", ["instance segmentation"]],
  ["全景分割", ["panoptic segmentation"]],
  ["图像分割", ["image segmentation", "segmentation"]],
  ["小样本|少样本", ["few shot", "low shot"]],
  ["零样本", ["zero shot"]],
  ["开放词汇|开放词表", ["open vocabulary"]],
  ["开放集|开集", ["open set"]],
  ["自监督", ["self supervised", "self supervision"]],
  ["半监督", ["semi supervised"]],
  ["无监督", ["unsupervised"]],
  ["弱监督", ["weakly supervised", "weak supervision"]],
  ["域自适应|领域自适应|域适应", ["domain adaptation"]],
  ["域泛化|领域泛化", ["domain generalization"]],
  [
    "持续学习|增量学习",
    ["continual learning", "incremental learning", "lifelong learning"],
  ],
  ["迁移学习", ["transfer learning"]],
  ["对比学习", ["contrastive learning"]],
  ["联邦学习", ["federated learning"]],
  ["元学习", ["meta learning"]],
  ["强化学习", ["reinforcement learning"]],
  ["模仿学习", ["imitation learning"]],
  ["具身智能", ["embodied", "embodied intelligence"]],
  ["视觉语言动作|视觉语言行动", ["vision language action", "vla"]],
  ["视觉语言|图文", ["vision language", "image text"]],
  ["大语言模型|大模型|语言大模型", ["large language model", "llm"]],
  [
    "视觉导航",
    ["visual navigation", "vision based navigation", "visuomotor navigation"],
  ],
  ["语义导航", ["semantic navigation", "object navigation"]],
  ["自主导航", ["autonomous navigation", "navigation"]],
  ["视觉里程计", ["visual odometry"]],
  [
    "同时定位与建图|同步定位与建图",
    ["slam", "simultaneous localization and mapping"],
  ],
  ["路径规划", ["path planning", "motion planning"]],
  ["轨迹规划", ["trajectory planning", "motion planning"]],
  ["机器人操作|机械臂操作", ["robot manipulation", "robotic manipulation"]],
  ["机器人|机械臂", ["robot", "robotic", "manipulator"]],
  ["无人机|四旋翼", ["uav", "drone", "aerial", "quadrotor"]],
  ["自动驾驶", ["autonomous driving", "self driving"]],
  [
    "可见光通信",
    ["visible light communication", "vlc", "optical camera communication"],
  ],
  ["光通信", ["optical communication", "optical wireless"]],
  ["光电二极管", ["photodiode"]],
  ["图像去噪", ["image denoising", "denoising"]],
  ["图像修复", ["image restoration", "image inpainting"]],
  ["超分辨率|超分辨", ["super resolution"]],
  ["图像生成", ["image generation", "text to image"]],
  ["视频生成", ["video generation", "text to video"]],
  ["图像编辑", ["image editing"]],
  ["图像理解", ["image understanding", "visual understanding"]],
  ["扩散模型|扩散", ["diffusion"]],
  ["流匹配", ["flow matching"]],
  ["高斯泼溅|高斯溅射|高斯喷溅", ["gaussian splatting", "3dgs"]],
  [
    "三维重建|3d重建",
    ["3d reconstruction", "three dimensional reconstruction"],
  ],
  ["新视角合成", ["novel view synthesis"]],
  ["深度估计", ["depth estimation"]],
  ["点云", ["point cloud"]],
  ["姿态估计|位姿估计", ["pose estimation"]],
  ["手势识别", ["gesture recognition"]],
  ["动作识别", ["action recognition"]],
  ["人群计数|人流计数", ["crowd counting"]],
  ["异常检测", ["anomaly detection"]],
  ["缺陷检测", ["defect detection", "defect inspection"]],
  ["表面", ["surface"]],
  ["医学图像|医学影像", ["medical image", "medical imaging"]],
  ["遥感", ["remote sensing"]],
  ["红外", ["infrared"]],
  ["计算机视觉", ["computer vision"]],
  ["机器学习", ["machine learning"]],
  ["多模态|多模式", ["multimodal", "multi modal"]],
  ["多智能体", ["multi agent"]],
  ["智能体", ["agent"]],
  ["检索增强生成", ["retrieval augmented generation", "rag"]],
  ["模型量化|量化", ["quantization"]],
  ["模型压缩", ["model compression"]],
  ["知识蒸馏|蒸馏", ["distillation"]],
  ["推测解码|投机解码", ["speculative decoding"]],
  ["推理加速|高效推理", ["efficient inference", "inference acceleration"]],
  ["稀疏注意力", ["sparse attention"]],
  ["注意力机制|注意力", ["attention"]],
  ["状态空间模型", ["state space model", "ssm"]],
  ["图神经网络", ["graph neural network", "gnn"]],
  ["世界模型", ["world model"]],
  ["因果推断", ["causal inference"]],
  ["对抗鲁棒性", ["adversarial robustness"]],
  ["对抗样本", ["adversarial example"]],
  ["数据增强", ["data augmentation"]],
  ["不确定性", ["uncertainty"]],
  ["可解释性", ["interpretability", "explainability"]],
  ["自瞄|自动瞄准", ["automatic aiming", "auto aiming", "target tracking"]],
  ["装甲板", ["armor plate", "armour plate"]],
  ["弹道预测", ["ballistic prediction", "trajectory prediction"]],
  ["自适应控制", ["adaptive control"]],
  ["模型预测控制", ["model predictive control", "mpc"]],
  ["导航", ["navigation"]],
  ["检测", ["detection"]],
  ["跟踪|追踪", ["tracking"]],
  ["分割", ["segmentation"]],
  ["去噪", ["denoising"]],
  ["视觉", ["visual", "vision"]],
  ["图像", ["image"]],
  ["视频", ["video"]],
  ["语言模型", ["language model"]],
]
  .flatMap(([names, alternatives]) =>
    names.split("|").map((name) => ({ name, alternatives })),
  )
  .sort((a, b) => b.name.length - a.name.length);

const HAN = /\p{Script=Han}/u;
const FILLER =
  /我想要?|请问|请|有没有|可以|帮我|想找|找一些|找|一些|关于|有关|相关的?|方面的?|研究|论文|文章|最新的?|近期的?|用于|基于|有哪些|什么|方法|方向|的|和|与|及/gu;
function plainTokens(value) {
  return (normalizeText(value).match(/[\p{L}\p{N}]+/gu) || []).slice(0, 16);
}
function cleanQuery(value) {
  return normalizeText(value)
    .replace(/https?:\/\/(?:dx\.)?doi\.org\//g, "")
    .replace(/(?:https?:\/\/arxiv\.org\/(?:abs|pdf)\/|arxiv:)/g, "");
}

export function makeLocalSearchPlan(query) {
  const original = cleanQuery(query);
  if (!HAN.test(original))
    return {
      groups: plainTokens(original).map((token) => [token]),
      original,
      source: "literal",
      unresolved: "",
    };
  const groups = [];
  let remainder = original;
  for (const { name, alternatives } of CONCEPTS) {
    if (!remainder.includes(name)) continue;
    groups.push(alternatives);
    remainder = remainder.replaceAll(name, " ");
  }
  remainder = remainder.replace(FILLER, " ").trim();
  const unresolved = (remainder.match(/\p{Script=Han}+/gu) || []).join(" ");
  const english = plainTokens(remainder).filter((token) => !HAN.test(token));
  groups.push(...english.map((token) => [token]));
  if (unresolved) groups.push([unresolved]);
  return {
    groups: groups.slice(0, 12),
    original,
    source: "dictionary",
    unresolved,
  };
}

export function validateAISearchPlan(value, query) {
  if (
    !Array.isArray(value?.groups) ||
    !value.groups.length ||
    value.groups.length > 8
  )
    return null;
  const groups = value.groups.map((group) => {
    if (!Array.isArray(group) || !group.length || group.length > 5) return null;
    const terms = group
      .filter(
        (term) =>
          typeof term === "string" && term.length <= 100 && !HAN.test(term),
      )
      .map((term) => plainTokens(term).join(" "))
      .filter(Boolean);
    return terms.length ? [...new Set(terms)] : null;
  });
  if (groups.some((group) => !group)) return null;
  return { groups, original: cleanQuery(query), source: "ai", unresolved: "" };
}

function compileTerm(term) {
  if (HAN.test(term)) return (value) => value.includes(term);
  const patterns = plainTokens(term).map((token) => {
    const end =
      token.length <= 3
        ? /^[a-z]+$/.test(token)
          ? "s?(?=$|[^\\p{L}\\p{N}])"
          : "(?=$|[^\\p{L}\\p{N}])"
        : "";
    return new RegExp("(^|[^\\p{L}\\p{N}])" + token + end, "u");
  });
  return (value) => patterns.every((pattern) => pattern.test(value));
}
export function compilePaperQuery(plan) {
  const groups = (plan.groups || []).map((group) => group.map(compileTerm));
  return (paper) => {
    const title = normalizeText(
      [paper.title_en, paper.title_zh].filter(Boolean).join(" "),
    );
    const authors = normalizeText((paper.authors || []).join(" "));
    const words = normalizeText(
      [
        title,
        authors,
        paper.abstract_en,
        paper.abstract_zh,
        paper.doi,
        paper.arxiv_id,
      ]
        .filter(Boolean)
        .join(" "),
    );
    if (!groups.length) return 0;
    const literalMatch = plan.original && words.includes(plan.original);
    if (
      !literalMatch &&
      !groups.every((group) => group.some((matches) => matches(words)))
    )
      return -1;
    const titleHits = groups.filter((group) =>
      group.some((matches) => matches(title)),
    ).length;
    return (
      Number(title.includes(plan.original)) * 20 +
      titleHits * 8 +
      groups.filter((group) => group.some((matches) => matches(authors)))
        .length *
        3
    );
  };
}
