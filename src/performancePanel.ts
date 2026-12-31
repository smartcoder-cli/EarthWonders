import { getLocale, onLocaleChange } from "./i18n";
import "./performancePanel.css";

interface Sample {
  fps: number;
  frameMs: number;
  ratio: number;
  adaptive: boolean;
  models: number;
  cacheLimit: number;
  geometries: number;
  textures: number;
  lastLoad?: { id: string; ms: number };
  losses: number;
  restores: number;
}

const labels = {
  zh: ["渲染性能", "平均帧间隔", "像素比", "自适应", "模型 / 软上限", "几何体", "纹理", "最近加载", "丢失 / 恢复", "开启", "关闭", "上下文丢失"],
  en: ["Performance", "Avg. interval", "Pixel ratio", "Adaptive", "Models / soft cap", "Geometries", "Textures", "Last load", "Lost / restored", "On", "Off", "Context lost"],
  ja: ["描画性能", "平均フレーム間隔", "画素比", "自動調整", "モデル / 目安", "ジオメトリ", "テクスチャ", "直近の読込", "消失 / 復旧", "オン", "オフ", "描画停止"],
};

export function mountPerformancePanel() {
  const panel = document.createElement("details");
  panel.id = "render-perf";
  panel.open = !matchMedia("(max-width: 1080px), (max-height: 540px)").matches;
  const header = document.createElement("summary");
  const title = document.createElement("span");
  const fps = document.createElement("strong");
  header.append(title, fps);
  const list = document.createElement("dl");
  const rows = Array.from({ length: 8 }, () => {
    const name = document.createElement("dt");
    const value = document.createElement("dd");
    list.append(name, value);
    return { name, value };
  });
  panel.append(header, list);
  document.body.append(panel);
  let latest: Sample | undefined;
  let lost = false;
  let counts = "0 / 0";

  function paint() {
    const lang = getLocale().split("-")[0];
    const words = lang === "zh" ? labels.zh : lang === "ja" ? labels.ja : labels.en;
    title.textContent = words[0];
    const p = latest;
    fps.textContent = lost ? words[11] : (p ? p.fps : "…") + " FPS";
    const values = [
      p && p.frameMs.toFixed(1) + " ms",
      p?.ratio.toFixed(2),
      p && words[p.adaptive ? 9 : 10],
      p && p.models + " / " + p.cacheLimit,
      p?.geometries, p?.textures,
      p?.lastLoad && p.lastLoad.id + " · " + p.lastLoad.ms + " ms",
      counts,
    ];
    rows.forEach(({ name, value }, i) => {
      name.textContent = words[i + 1];
      value.textContent = String(values[i] ?? "—");
    });
  }

  paint();
  const unsubscribe = onLocaleChange(paint);
  return {
    update(sample: Sample) {
      latest = sample;
      counts = sample.losses + " / " + sample.restores;
      paint();
    },
    context(losses: number, restores: number) {
      latest = undefined;
      lost = losses > restores;
      counts = losses + " / " + restores;
      panel.classList.toggle("lost", lost);
      paint();
    },
    dispose() {
      unsubscribe();
      panel.remove();
    },
  };
}
