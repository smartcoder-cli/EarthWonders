# EarthWonders コントリビューションガイド

[English](./CONTRIBUTING.md) | [简体中文](./CONTRIBUTING.zh-CN.md) | **日本語**

**EarthWonders** へのコントリビューションありがとうございます！新しいプロシージャル 3D ランドマークの追加、既存モデルの改善、翻訳の拡充、バグ修正など、標準化されたワークフローをご案内します。

> **ランドマーク開発ガイド**：[English](docs/LANDMARK_DEVELOPMENT_GUIDE.md) · [简体中文](docs/LANDMARK_DEVELOPMENT_GUIDE.zh-CN.md) · [日本語](docs/LANDMARK_DEVELOPMENT_GUIDE.ja.md)  
> **設計・検収基準**：[English](docs/DESIGN_AND_ACCEPTANCE_STANDARDS.md) · [简体中文](docs/DESIGN_AND_ACCEPTANCE_STANDARDS.zh-CN.md) · [日本語](docs/DESIGN_AND_ACCEPTANCE_STANDARDS.ja.md)

## クイックスタート：1 フォルダで新ランドマークを追加（コンフリクトなし）

EarthWonders は Vite の `import.meta.glob` 自動検出を活用した**自己完結型 Landmark Pack SDK**（`src/landmarks/pack.ts`）を採用しています。新しいランドマークを追加しても、`src/wonders.ts`、`src/landmarks/index.ts`、`src/hotspots.ts`、`src/data/referencePhotos.ts`、`src/i18n/` を編集する必要はありません。

### 1. スキャフォールドを生成

```bash
npm install
npm run new-landmark -- my-landmark-id
```

`src/landmarks/packs/my-landmark-id/` に独立したフォルダが生成されます：

- `manifest.ts` — メタデータ、WGS84 座標、カメラパラメータ、英語ベーステキスト（必須）、任意の `zh-CN` / `ja` 翻訳、任意のリファレンス写真表記、3D ホットスポット。
- `model.ts` — `group.userData.setNightMode` を備えた `default function createLandmark(kit: SurfaceKit): THREE.Group` をエクスポートするプロシージャル Three.js ビルダー。

### 2. ローカルビルド＆プレビュー

```bash
npm run dev
```

地球儀全体を読み込まない単体サンドボックスで高速に確認できます：

- 昼間：`http://localhost:5173/preview.html?id=my-landmark-id&time=day`
- 夜間：`http://localhost:5173/preview.html?id=my-landmark-id&time=night`
- 1:1 スケール比較：`http://localhost:5173/compare.html`

### 3. コア品質ゲート

Pull Request を作成する前に以下を確認してください：

1. **1:1 実寸スケールと方位**：`1 Three.js 単位 = 1 メートル`、右手系 Y-up、基準地面は `y = 0`。デフォルトの `modelHeading = 0` では `+Z = 北`、`+X = 西` となります（詳細は開発ガイド参照）。
2. **英語ファースト**：`locales.en` は必須です。`zh-CN` と `ja` は任意で、未指定項目は英語へフォールバックします。
3. **夜間モード＆ポリゴン予算**：`group.userData.setNightMode(isNight: boolean)` を実装し、総三角形数は `<= 250,000`（モバイル WebGL では `< 80,000` 推奨）に収めてください。
4. **オープンライセンス写真のみ使用**：`public/photos/<id>.jpg` を追加する場合、Wikimedia Commons 等のオープンライセンス（CC BY-SA / CC BY / CC0 / Public Domain）に準拠し、`manifest.ts` に帰属表記を記載してください。
5. **自動チェックを実行**：

```bash
npm test
npm run build
```

## コンテンツ・コンプライアンス方針

EarthWonders は教育および建築可視化のためのオープンソースプロジェクトです。すべてのコントリビューションは以下を遵守してください：

- **対象となる題材**：実在する建築遺産・巨大構造物・歴史的／自然モニュメント、または健全なパブリックカルチャー作品。
- **禁止事項**：違法コンテンツ、ヘイトスピーチ、ハラスメント、露骨な性的・暴力的表現、政治的プロパガンダ、商業広告やスパム、ライセンス許可のない著作権・商標保護素材。
- **オリジナリティと MIT ライセンス**：提出する TypeScript コードは自作のオリジナルであり、本リポジトリの [MIT License](LICENSE) の下で提供されるものとします。リファレンス画像には検証可能なオープンライセンスが必要です。
- **メンテナーによる審査**：すべての PR はマージ前にメンテナーの確認が必要です。本方針や適用法令、建築品質基準に違反する PR は、メンテナーの判断によりクローズまたは削除される場合があります。

## Pull Request ワークフロー

1. リポジトリをフォークし、分かりやすいブランチ名（例：`feat/landmark-big-ben`）を作成します。
2. 新規ランドマークの PR は `src/landmarks/packs/<id>/`（および任意の `public/photos/<id>.jpg`）のみにスコープしてください。
3. PR 説明欄に `preview.html` の**昼・夜スクリーンショット**に加え、メイン地球儀 `/` 上での**衛星画像オーバーレイスクリーンショット**（`modelHeading` / `+Z = 北` の整合確認用）を添付してください。
4. GitHub Actions CI（`npm test` + `npm run build`）がすべて成功することを確認してください。

> **ライブ実装例**：[`src/landmarks/packs/pixel-coin/`](src/landmarks/packs/pixel-coin/)（秋葉原ゴールデンピクセルコイン）では、`updateAnimation`、`setNightMode`、3 言語対応、3D ホットスポットの実装例を確認できます。
