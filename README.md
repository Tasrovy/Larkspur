<p align="center">
  <img src="assets/larkspur-icon-badge.png" alt="Larkspur" width="128" />
</p>

# Larkspur

**Larkspur** 是一款与具体视频生成模型解耦的独立视频提示词编排、编译、AI 组装与 **MCP（Model Context Protocol）** 桌面工作室软件。

通过将「导演时间轴中间表示（IR）」、「可插拔模型编译后端（Targets）」、「AI 组装 / Skill 系统」和「MCP 协议接口」分层解耦，同一份导演时间轴工程可以无缝切换不同视频模型编译，并导出标准 `.larkjob.json` 交付包供 ComfyUI 或其他推理执行器解析运行。

## 核心架构

```text
packages/
├── ir/                  # @larkspur/ir — 模型无关导演中间表示、校验器、旧 .h3proj.json 导入器、TargetRegistry
├── formats/             # @larkspur/formats — 全格式编解码器（.larkspur/.h3proj ZIP、YAML、SRT、VTT、Fountain、CMX3600 EDL、OTIO、MD、CSV、TXT）
├── target-minimax-h3/   # @larkspur/target-minimax-h3 — MiniMax H3 编译器（24fps、17k+5 对齐、Ref2VA 六段/FL、多段潜空间锁定规划、ComfyUI 交付包）
├── target-generic/      # @larkspur/target-generic — 模型无关通用影视编译器（Narrative / Storyboard Markdown / Structured JSON）
├── ai/                  # @larkspur/ai — 多提供商 LLM 客户端（OpenAI-compatible / Anthropic / Gemini）、SSE 流式解析、Skill 加载与结构化语义上下文
└── mcp/                 # @larkspur/mcp — 基于 @modelcontextprotocol/sdk 的标准 stdio MCP Server（Resources / Tools / Prompts）

apps/
└── desktop/             # @larkspur/desktop — Electron + Vite + React 19 + TypeScript + Zustand 导演时间轴桌面工作室

skills/
└── default-director-assembly.md  # 内置导演提示词组装 Skill 规则
```

## 快速开始

需要 **Node.js 20+** 与 **npm 10+**。

```bash
# 安装依赖
npm install

# 启动 Electron 桌面工作室（开发模式）
npm run dev

# 仅启动浏览器预览版（无需打开 Electron 窗口）
npm run dev:web

# 类型检查
npm run typecheck

# 运行全部单元测试与 MCP 端到端集成测试
npm run test

# 构建 MCP CLI、React 前端与 Electron 主进程
npm run build
```

## 连接 MCP 协议（Claude Desktop / Cursor / Codex / Antigravity）

先运行 `npm run build` 生成 `packages/mcp/dist/cli.js`，随后在任意支持 MCP 的 AI 客户端中添加配置（也可以在 Larkspur 桌面端 **MCP Server** 面板一键复制当前工程绑定的配置）：

```json
{
  "mcpServers": {
    "larkspur": {
      "command": "node",
      "args": [
        "C:/MyWay/Larkspur/packages/mcp/dist/cli.js",
        "--project",
        "C:/path/to/your-project.larkspur.json"
      ]
    }
  }
}
```

### 已暴露的 MCP 能力

- **Resources**：`larkspur://project/current`、`larkspur://targets`、`larkspur://compiled/{targetId}`、`larkspur://skills`
- **Tools**：`larkspur_load_project`、`larkspur_get_project_summary`、`larkspur_list_targets`、`larkspur_compile_project`、`larkspur_get_ai_context`、`larkspur_upsert_character`、`larkspur_upsert_clip`、`larkspur_delete_clip`、`larkspur_apply_prompt_overrides`、`larkspur_export_bundle`
- **Prompts**：`assemble_video_prompts`（将完整工程 IR、目标模型物理约束、原生草稿与 Skill 规范直接交给外部 AI 组装）

## 支持的文件格式

- **工程与自包含归档**：`.larkspur.json`（读写）、`.larkspur`（含内嵌媒体资源的 ZIP 单文件归档，读写）、旧版 `.h3proj` ZIP / `.h3proj.json`（导入）、`.yaml` / `.yml`（读写）
- **字幕、剧本与非编剪辑交换**：`.srt`（读写/合并到台词轨）、`.vtt`（WebVTT，读写/合并）、`.fountain`（标准剧本，读写）、`.edl`（CMX 3600，对接 Premiere Pro / 达芬奇，读写）、`.otio`（OpenTimelineIO JSON，读写）
- **编译交付与制片表**：`.larkjob.json`（目标模型编译交付包）、`.txt`（纯提示词）、`.md`（导演分镜与提示词文档）、`.csv`（镜头与轨道排期表）
- **媒体素材（支持直接拖入窗口入库）**：图片（`png`/`jpg`/`jpeg`/`webp`/`bmp`/`tif`/`tiff`/`gif`/`avif`）、视频（`mp4`/`mov`/`webm`/`mkv`/`avi`/`m4v`）、音频（`wav`/`mp3`/`flac`/`ogg`/`m4a`/`aac`/`aiff`/`opus`）

## 与 ComfyUI 的解耦协作

- **导入旧工程**：在桌面端点击 **Open** 或通过 MCP `larkspur_load_project`，可直接打开历史 `ComfyUI-Minimax-H3-Prompt-Builder` 导出的 `.h3proj.json`。
- **导出编译交付包**：点击 **Export Job** 导出 `.larkjob.json`（`format: "larkspur-compiled-job"`），包含分段计划、每段最终提示词、媒体槽位绑定及 `runnerHints.comfyui` 参数；ComfyUI 侧只需极简解析节点读取该 JSON 并驱动模型推理。
