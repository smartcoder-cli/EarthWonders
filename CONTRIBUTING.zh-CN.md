# 为 EarthWonders 贡献代码

[English](./CONTRIBUTING.md) | **简体中文** | [日本語](./CONTRIBUTING.ja.md)

感谢你关注并参与 **EarthWonders**！无论是新增一座程序化 3D 地标、优化现有建筑细节、完善多语言翻译，还是修复缺陷，本文档都将引导你完成标准化的贡献流程。

> **地标开发指南**：[English](docs/LANDMARK_DEVELOPMENT_GUIDE.md) · [简体中文](docs/LANDMARK_DEVELOPMENT_GUIDE.zh-CN.md) · [日本語](docs/LANDMARK_DEVELOPMENT_GUIDE.ja.md)  
> **设计与视觉验收标准**：[English](docs/DESIGN_AND_ACCEPTANCE_STANDARDS.md) · [简体中文](docs/DESIGN_AND_ACCEPTANCE_STANDARDS.zh-CN.md) · [日本語](docs/DESIGN_AND_ACCEPTANCE_STANDARDS.ja.md)

## 快速开始：单目录新增一座地标（零合并冲突）

EarthWonders 采用基于 Vite `import.meta.glob` 自动发现机制的**自包含地标插件包 SDK**（`src/landmarks/pack.ts`）。新增地标**无需修改** `src/wonders.ts`、`src/landmarks/index.ts`、`src/hotspots.ts`、`src/data/referencePhotos.ts` 或 `src/i18n/`。

### 1. 生成脚手架目录

```bash
npm install
npm run new-landmark -- my-landmark-id
```

该命令会在 `src/landmarks/packs/my-landmark-id/` 下创建独立目录：

- `manifest.ts` — 元数据、WGS84 经纬度、相机飞入参数、英文基线文案（必填）、可选 `zh-CN` / `ja` 翻译、可选实景参考图署名与 3D 剖析热点。
- `model.ts` — 程序化 Three.js 建模器，默认导出 `createLandmark(kit: SurfaceKit): THREE.Group` 并挂载 `group.userData.setNightMode`。

### 2. 本地构建与预览

```bash
npm run dev
```

打开隔离沙盒预览页面（无需加载整颗地球）进行快速迭代：

- 白天效果：`http://localhost:5173/preview.html?id=my-landmark-id&time=day`
- 夜间效果：`http://localhost:5173/preview.html?id=my-landmark-id&time=night`
- 1:1 尺度对比：`http://localhost:5173/compare.html`

### 3. 核心质量门禁

提交 Pull Request 前请确认：

1. **1:1 真实尺度与朝向**：`1 Three.js 单位 = 1 米`，右手系 Y 轴朝上，地面基准在 `y = 0`；默认 `modelHeading = 0` 时 `+Z = 正北`、`+X = 正西`（详见开发指南）。
2. **英文基线优先**：`locales.en` 为必填；`zh-CN` 与 `ja` 为可选，缺省字段会自动回退到英文。
3. **夜景模式与面数预算**：必须提供 `group.userData.setNightMode(isNight: boolean)`，总三角面数须 `<= 250,000`（移动端 WebGL 建议 `< 80,000`）。
4. **仅使用开放版权参考图**：如在 `public/photos/<id>.jpg` 添加参考图，**必须**来自开放版权协议（如 Wikimedia Commons CC BY-SA / CC BY / CC0 / Public Domain），并在 `manifest.ts` 完整署名。
5. **通过全部自动化校验**：

```bash
npm test
npm run build
```

## 内容合规与版权政策

EarthWonders 是一个教育与建筑工程可视化开源项目，所有提交须遵守以下规范：

- **允许的主题**：真实世界的建筑奇迹、工程地标、历史/自然遗迹或合法友好的公共文化创意作品。
- **严格禁止**：违法违规内容、仇恨言论、骚扰、色情或暴力画面、政治敏感宣传、商业广告与垃圾信息，以及未经开放协议授权的受版权/商标保护素材。
- **原创性与 MIT 授权**：提交的所有 TypeScript 代码必须为本人原创，并同意按本仓库的 [MIT 开源协议](LICENSE) 授权发布；附带的参考图片须具备可核验的开放版权许可（CC0 / CC BY / CC BY-SA / Public Domain）。
- **维护者审核机制**：所有 PR 须经维护者审核后方可合并。对于违反上述规范、适用法律法规或建筑质量标准的提交，维护者保留直接关闭 PR 或移除相关内容的权利。

## Pull Request 提交流程

1. Fork 本仓库并创建语义化分支（如 `feat/landmark-big-ben` 或 `fix/burj-uv`）。
2. 每个新地标 PR 请仅限定在 `src/landmarks/packs/<id>/`（及可选的 `public/photos/<id>.jpg`）目录内。
3. 在 PR 描述中附上 `preview.html` 的**白天与夜晚截图**，以及主地球 `/` 上的**卫星底图叠加截图**（用于核验 `modelHeading` / `+Z = 正北` 朝向对齐）。
4. 确保 GitHub Actions CI（`npm test` + `npm run build`）全部通过。

> **线上参考范例**：可参考 [`src/landmarks/packs/pixel-coin/`](src/landmarks/packs/pixel-coin/)（秋叶原黄金像素金币），其中包含完整的 `updateAnimation`、`setNightMode`、三语配置与 3D 热点实现。
