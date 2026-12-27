# ToBeGuitarHero

一个本地优先、开源的**电吉他日常练琴工作台**（TypeScript + React + Vite + Web Audio API）。专为重新捡起电吉他、日常连电脑蓝牙音箱练琴、边看本地 PDF 教材边问 AI 私教的场景打造。

## 核心功能（MVP v0.1）

- **顶部常驻节拍器、简易鼓机与蓝牙音箱校准**：高精度 `Web Audio API` 调度器，支持纯节拍、摇滚/放克/布鲁斯鼓点、拍号与细分音符、Tap Tempo、**自动递进提速（Speed Trainer）**、**静音小节（Gap Click）**、蓝牙音箱输出检测/试音与拍点 LED 延迟补偿，支持快捷键 `Space` 启停、`Alt + ↑ / ↓` 调 BPM。
- **今日练琴与 Markdown 日报**：每日练习清单联动节拍器与倒计时、GitHub 风格 16 周打卡热力图、每日复盘笔记与谱子链接、支持导出 Markdown 与 JSON 备份。
- **本地 PDF 教材书架与阅读器**：拖入本地吉他电子书持久化到浏览器 `IndexedDB`（不进 Git 仓库、零版权风险），支持暗色护眼滤镜、**划词问 AI**、以及针对扫描版与六线谱/和弦图的**「框选谱面截图问 AI」**。
- **交互式指板与乐理**：15/24 品电吉他交互指板（音阶/和弦高亮、音名与音程切换、点击发声试听）。
- **AI 电吉他私教侧栏**：OpenAI 兼容流式对话，内置本地 Vite 代理 `/api/ai` 绕开浏览器 CORS，默认适配 **Kimi（Moonshot）API**（支持推理过程折叠、思考强度切换与自定义模型选择），并保留零 Key 一键复制 Prompt 模式。

## 快速开始

```bash
npm install
npm run dev
```

打开浏览器访问 `http://localhost:5173`。

### 配置你的 Kimi API Key（推荐方式）

复制 `.env.example` 为 `.env.local`（已被 `.gitignore` 忽略，不会被提交到 GitHub）：

```bash
cp .env.example .env.local
```

在 `.env.local` 中填入你的 `KIMI_API_KEY`，重启 `npm run dev` 即可直接在右侧 AI 私教抽屉使用；也可以直接在网页右上角「设置」中填写与切换模型。
