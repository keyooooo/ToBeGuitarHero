# 开源 AI 电吉他扒谱工具与 `ToBeGuitarHero` 内置可行性调研

- 日期：2026-12-27
- 调研档位：`standard`
- 时效窗口：2024–2026 一手开源仓库与顶会基准（ICASSP / MLSP / GitHub）
- 关联上下文：`ToBeGuitarHero`（本地优先 React + TypeScript + Vite + Web Audio + `@coderline/alphatab` 电吉他练琴工作台，Windows 环境，已内置「段子谱库」与 `alphaTex` 渲染链路）

## 顶层结论

1. **开源 AI 扒谱的真实水平是“能出草稿，但远没到一键出完美电吉他六线谱”**：开源界已经能用「分轨（Demucs / BS-Roformer）+ 转 MIDI（Basic Pitch / YourMT3+）+ 指法映射」把清音、分解和弦和单音旋律扒出七八成可用草稿；但遇到**高增益失真、闷音（Palm Mute）、推弦/泛音/滑音、混音稠密的双吉他**，开源模型仍会大量产生幽灵泛音、丢瞬态与把位不合理问题，必须人工听辩微调。
2. **完全可以内置到 `ToBeGuitarHero`，且你现在已有的 `alphaTex` + `RiffLibraryView` 刚好接得上最后一公里**。
3. **最推荐分两步落地**：
   - **第一步（纯浏览器、零后端、立刻最好用）**：先内置「**人耳辅助扒谱台 + 轻量本地 AI 草稿**」——导入 MP3/WAV → 变速不变调（0.5x–1.0x）+ A-B 循环 + 升降半音 + 波形拖拽选段 + 一键调本地 `Basic Pitch`（ONNX/TF.js）生成初始 `alphaTex` 草稿 → 直接进入「段子谱库」微调保存。
   - **第二步（可选本地 Python 引擎）**：如果要对**完整混音歌曲**自动抽吉他轨再扒谱（如 `BS-Roformer` / `htdemucs_6s` + `YourMT3+`），建议做成可选本地伴随服务（类似本项目的 Vite Proxy，对接本机 Python 服务），不要硬塞进前端浏览器主包里拖慢日常练琴首启。

## 非显而易见的发现

- **“分轨 + 音高转 MIDI”不是最难的，“把 MIDI 分配到吉他 6 根弦的正确把位”才是电吉他扒谱的核心难点**：同一个音高在吉他上有 2–5 个品格位置，还会因为 Midwest Emo 特殊调弦（如你刚加的 `FACGCE` / `DAEAC#E`）彻底变化。`Basic Pitch` 和 `YourMT3+` 只输出 MIDI 音高，不输出弦号与品格；真正直接预测弦+品格的学术模型（`TabCNN`、`FretNet`）目前多停留在 Python 研究代码与特定标准调弦数据集上，对电吉他失真与非标准调弦泛化仍弱（[cwitkowitz/guitar-transcription-continuous](https://github.com/cwitkowitz/guitar-transcription-continuous)；[SynthTab, ICASSP 2024](https://synthtab.dev/)）。
- **电吉他失真（Distortion / Fuzz）是开源扒谱模型的最大克星**：失真本质是削波产生密集高频泛音并压扁拨弦瞬态，社区与 GitHub Issue 普遍反馈 `Basic Pitch` 吃高增益失真音轨时容易误报八度幽灵音、丢快弹颗粒，而喂**清音（Clean）或低增益干声（DI）**时准确率高得多（[spotify/basic-pitch](https://github.com/spotify/basic-pitch)；[Guitar-TECHS, ICASSP 2025](https://zenodo.org/)）。
- **官方 `@spotify/basic-pitch` TS 版依赖较老的 TensorFlow.js，而不是 `onnxruntime-web`**：`spotify/basic-pitch-ts` 的模型权重本身仅约 2–4 MB，但直接引官方包会拉入较重的 `@tensorflow/tfjs`（且历史依赖维护较慢）；若追求轻量化，社区已有基于 ONNX 导出权重 + `onnxruntime-web` 或 Rust/WASM 的实现路径（[spotify/basic-pitch-ts](https://github.com/spotify/basic-pitch-ts)）。
- **纯浏览器跑 Demucs 6 轨分离现在已经技术可行，但代价是百兆级权重与较长等待**：借助 WebGPU / WASM，开源已有 `nikhilunni/demucs-rs`（Rust + Burn + WebGPU）、`StemSplit/demucs-onnx` 和 `timcsy/demucs-web`（`onnxruntime-web`）可在浏览器本地跑 `htdemucs_6s` 抽吉他轨，但模型权重约 104–258 MB，且 `htdemucs_6s` 的吉他轨常有键盘/人声串漏；追求最干净分轨仍需 Python 端的 `BS-Roformer` 系列模型（[StemSplit/demucs-onnx](https://github.com/StemSplit/demucs-onnx)；[lucidrains/BS-RoFormer](https://github.com/lucidrains/BS-RoFormer)）。

## 核心开源工具与能力对比

| 环节 / 工具 | 核心能力 | 开源协议 | 运行方式与体量 | 电吉他实测边界 |
| --- | --- | --- | --- | --- |
| **Spotify Basic Pitch** ([Python](https://github.com/spotify/basic-pitch) / [TS](https://github.com/spotify/basic-pitch-ts)) | 轻量多音转 MIDI + 推弦弯音检测 | Apache-2.0 | 模型仅约 2–4 MB；可跑浏览器（TF.js 或社区 ONNX） | **清音/单轨干声表现惊艳**；遇到完整混音或重失真会出现幽灵音；只出 MIDI 不出弦/品 |
| **YourMT3+** ([mimbres/YourMT3](https://github.com/mimbres/YourMT3)) | Transformer + MoE 多乐器同轨转 MIDI（直接区分吉他/贝斯等 11 类乐器） | Apache-2.0 | Python + PyTorch（建议 GPU） | 开源多轨混音转 MIDI 的第一梯队，无需先手动分轨即可提吉他音轨；同样只出 MIDI，浏览器难以直接运行 |
| **htdemucs_6s** ([Meta Demucs](https://github.com/facebookresearch/demucs) / [demucs-onnx](https://github.com/StemSplit/demucs-onnx) / [demucs-rs](https://github.com/nikhilunni/demucs-rs)) | 6 轨分离（鼓/贝斯/人声/钢琴/**吉他**/其他） | MIT | 权重约 104–258 MB；支持 Python、ONNX Web、WebGPU | 一遍出 `guitar` 轨最省事，甚至能塞进浏览器按需下载；但 6 轨版分离洁净度不如 4 轨版，偶有主唱/合成器残留 |
| **BS-Roformer** ([lucidrains/BS-RoFormer](https://github.com/lucidrains/BS-RoFormer) / 社区 6 轨权重) | SOTA 频带切分注意力分轨 | MIT（代码） | Python + PyTorch，权重约 150–350 MB+，显存占用高 | 分轨保真度、失真颗粒保留和抗串漏显著优于 `htdemucs_6s`；不适合浏览器直跑 |
| **TabCNN / FretNet** ([tab-cnn](https://github.com/andywiggins/tab-cnn) / [guitar-transcription-continuous](https://github.com/cwitkowitz/guitar-transcription-continuous)) | 音频直接预测吉他 6 弦×品格（GTT） | 学术开源 | Python + PyTorch | 直接输出指法矩阵，但训练数据偏原声/标准调弦，对现代电吉他效果器与特殊调弦泛化有限 |
| **audio2tab / tab-gener8or** ([wixregiga/audio2tab](https://github.com/wixregiga/audio2tab) / [mgd1984/tab-gener8or](https://github.com/mgd1984/tab-gener8or)) | 现成开源端到端流水线（Demucs + Basic Pitch + 排指法 → `.gp5`/MIDI/Tab） | 开源 | Python 本地工具 / Streamlit | 可直接参考其「MIDI → 最小手部移动指法规划（动态规划/启发式）」算法并搬到 TypeScript |
| **浏览器变速不变调**（`AudioWorklet` + `@soundtouchjs/audio-worklet` / 原生 `preservesPitch`） | 0.5x–1.0x 慢放不变调 + A-B 循环 + 移调 | LGPL/MIT（注意 `rubberband-wasm` 为 GPL） | 纯浏览器极轻量（几十 KB） | **扒失真电吉他与复杂节奏最稳的刚需工具**（类似 Transcribe! / Soundslice 的核心工作流），可与 AI 草稿完美互补 |

## 与 `ToBeGuitarHero` 的架构契合度与落地路线

当前仓库已经具备了绝大多数承接能力：
- 已有 `src/lib/musicTheory.ts`（含标准调音与 `FACGCE` / `DAEAC#E` / `DADGAD` 的每根弦 MIDI 音高定义 `midiNotes`），**天然可以用来写“按任意调弦自动排最顺手把位”的 TypeScript 指法规划器**！
- 已有 `src/components/RiffScoreRenderer.tsx`（懒加载 `@coderline/alphatab` + 本地 `Bravura.woff2`），扒出来的音符只要转成 `alphaTex` 就能立刻双谱对照渲染，甚至直接存入「段子谱库」并派给 AI 私教分析乐理与编排每日练习。

### 三种内置方案对比

| 方案 | 能力范围 | 对当前项目改动 | 优点 | 硬伤 |
| --- | --- | --- | --- | --- |
| **方案 1（推荐先做）：纯前端「扒谱工作台」+ 轻量 AI 草稿** | 导入本地音频 → 波形选段 + A-B 循环 + 0.5x 慢放不变调 + 移调 +（懒加载）本地 `Basic Pitch` 识别选段生成可编辑 `alphaTex` 草稿（支持按当前调弦自动算把位） | 纯前端新增模块（懒加载 chunk，不影响日常练琴加载速度） | 零后端部署、纯本地离线隐私安全、开箱就能用、练耳与 AI 结合最实用 | 对完整乐队混音或重失真段子，AI 自动识别只够当参考草稿，复杂混音需先手动挑清音段或配合慢放听扒 |
| **方案 2（进阶扩展）：可选「本地 Python 强算力伴随服务」** | 前端通过本机端口（如 `127.0.0.1:8765`）调用本地 Python 服务跑 `BS-Roformer` / `htdemucs_6s` 分轨 + `YourMT3+` / `Basic Pitch` 转谱 | 保持 `ToBeGuitarHero` 纯前端轻量，额外提供一个可选 `transcriber-server/` Python 脚本 | 完整歌曲先抽纯吉他轨再扒谱，准确率上限最高；你的 Windows 电脑有独显时速度很快 | 需要用户本机装 Python + PyTorch + 下载几百 MB 模型，安装门槛明显变高 |
| **方案 3（不推荐当前做）：把 Demucs 6 轨 + Basic Pitch 全塞进浏览器 WASM/WebGPU** | 全自动浏览器内分轨 + 扒谱 | 引入 `onnxruntime-web` + 130–250MB 权重下载缓存 | 无需装 Python | 首次下载权重极大、低显存/无 WebGPU 浏览器极慢或内存溢出、`htdemucs_6s` 分轨质量仍不如 Python 端 `BS-Roformer` |

## 生产级约束、口径风险与边界

- **开源协议注意**：`Basic Pitch`、`YourMT3+` 为 Apache-2.0，`Demucs` 为 MIT，均可安全用于你的开源项目；但若做慢放功能，注意避开 GPL 传染协议的 `rubberband-wasm`，优先使用原生 Web Audio / `@soundtouchjs/audio-worklet`（或核验具体依赖协议）。
- **“AI 扒谱 90%+ 准确率”的口径陷阱**：学术论文和商业工具宣传的高 F1 分数大多测在清音木吉他（GuitarSet）或合成渲染数据（SynthTab）上；真实乐队混音里的失真电吉他，目前即使是收费商业产品（如 Klangio Guitar2Tabs、Moises、Songsterr AI）也需要人工修音高、节奏切分和把位。
- **节拍对齐（Quantization）容易翻车**：自由速度或带摇摆感的电吉他演奏直接量化成 16 分音符时，很容易把节奏切碎成难读的休止符，因此扒谱工作台必须保留「**选一小段（4–8 小节）+ 手动指定 BPM / 拍号**」的交互，而不是整首歌一把梭。

## 未查清缺口与置信度

- **高置信（一手已核实）**：`Basic Pitch` / `YourMT3+` / `htdemucs_6s` / `BS-Roformer` / `TabCNN` / `FretNet` 的开源协议、架构定位、模型量级与电吉他失真痛点；`ToBeGuitarHero` 现有 `TUNING_PRESETS` 与 `alphaTex` 链路可直接衔接指法规划。
- **中置信（社区实践推算）**：`spotify/basic-pitch-ts` 直接打包进 Vite 6 + React 19 项目的实际依赖兼容性与 ONNX 导出权重在 `onnxruntime-web` 下的推理耗时，需要实际做一次最小 PoC 验证。
- **未查清缺口**：你这台 Windows 电脑是否有独立 NVIDIA 显卡（以及是否愿意为高阶分轨装一套本地 Python 环境）；这决定了我们是否需要预留方案 2 的本地伴随服务接口。

## 建议下一步

1. **先拍板你要的“扒谱深度”**：
   - 如果想**立刻在当前网页里用上、不折腾 Python 环境**：走 **方案 1**（先做一个「听扒工作台」：上传歌/音频片段 → 波形选段 + A-B 循环 + 变速不变调 + 局部 AI 识别生成 `alphaTex` 草稿 → 结合你当前的标准/Midwest Emo 调弦自动排把位 → 一键存进「段子谱库」）。
   - 如果你主要是想丢一整首**带鼓带贝斯带人声的摇滚/Emo 完整 MP3**进去、希望自动抽干净的吉他轨再扒：在方案 1 基础上增加 **方案 2**（可选的本地 Python 分轨/扒谱伴随服务，本机跑 `Demucs` / `BS-Roformer` + `Basic Pitch` / `YourMT3+`，前端一键连接）。
2. 拍板后可直接用 `/oil-plan` 输出详细架构与分阶段落地计划（先做 10 分钟 PoC 实测你常听的 1 首清音/轻失真电吉他片段效果，再决定是否大面积接入）。
