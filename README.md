# DRT Copilot

<p align="center">
  <strong>电化学阻抗谱 (EIS) 智能分析与全流程 AI Copilot 平台</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.11+-3776AB.svg?style=flat-square&logo=python&logoColor=white" alt="Python">
  <img src="https://img.shields.io/badge/React-19-61DAFB.svg?style=flat-square&logo=react&logoColor=black" alt="React">
  <img src="https://img.shields.io/badge/License-MIT-00C853.svg?style=flat-square" alt="License">
  <img src="https://img.shields.io/badge/Docker-Ready-2496ED.svg?style=flat-square&logo=docker&logoColor=white" alt="Docker">
</p>

---

DRT Copilot 是一个集 **交互式科研工作台** 与 **全流程 AI Copilot 代理** 于一体的 Web 电化学分析平台，支持 EIS 数据导入与自动体检、正则化 DRT 分布计算、$\lambda$ 稳定性审计、多高斯分峰解卷积拟合、自定义 OpenAI 兼容 LLM 接口配置以及带图机理分析报告导出。

## 界面展示

<p align="center">
  <img src="docs/images/eis-drt-result.png" alt="EIS Nyquist 阻抗图和 DRT 分布分析结果" width="100%">
  <br>
  <em>导入 EIS 数据并执行体检与 GCV 求解后的 Nyquist 拟合、DRT 分布及 Copilot 工作台</em>
</p>

<p align="center">
  <img src="docs/images/eis-peak-fit.png" alt="DRT 多峰拟合结果、拟合优度和 λ 稳定性" width="100%">
  <br>
  <em>多高斯分峰拟合结果、拟合优度 R² 及 λ 稳定性审计视图</em>
</p>

## 核心功能

| 模块 | 功能描述 |
|------|----------|
| **数据导入与体检** | 支持 `.csv` / `.txt` / `.z` 拖拽上传或表格粘贴；自动检测频段密度、虚部符号方向、高频感抗尾与噪声水平，并一键应用推荐求解参数；内置 2-ZARC 示例数据集 |
| **DRT 反演求解** | 基于无头 `pyDRTtools` 实现；显式支持 `mGCV`、`GCV`、`rGCV`、`LC`、`re-im`、`kf`、`custom`（手动指定 $\lambda$），以及高频电感处理（`0` 忽略 / `1` 联合拟合 / `2` 剔除感抗点）、RBF 基函数、导数阶数与数据分量切换（修复了 `pyDRTtools 0.2` 在 `Re Data` 模式的内部拼写错误） |
| **$\lambda$ 稳定性审计** | 在 $[\lambda/10, \lambda, 10\lambda]$ 三尺度对比峰数与峰位漂移，区分稳定真实过程与欠正则化伪峰，并支持叠加曲线可视化 |
| **自动寻峰与分峰拟合** | 支持一键显著性寻峰或点击 DRT 图添加初值；返回**优化后的真实拟合峰中心** $\log_{10}\tau$、$\tau$、特征频率 $f_c$、峰高、FWHM、峰面积（电阻 $R_i$）、占比、$R^2$ 与相对 L2 误差，并原子持久化至会话存储 |
| **自定义 LLM 配置** | 顶部栏一键打开模型设置弹窗，预设 OpenAI / DeepSeek / 通义千问 / OpenRouter / Ollama / vLLM 模板，支持自定义 `Base URL`、`API Key`、`Model`、`Temperature`、`Max Tokens`（留空使用默认值）、Thinking 模式与 Function Calling 开关；密钥仅存于浏览器 `localStorage`/`sessionStorage`，服务端按请求实例化且绝不落盘或记录日志，并提供**一键测试连接** |
| **全流程 AI Copilot** | 通过 OpenAI Function Calling 连续自动执行 6 个确定性科学计算工具（数据体检 → DRT 求解 → $\lambda$ 稳定性审计 → 迭代分峰拟合 → 工况同步 → 发布报告），流式展示可折叠工具执行卡片并实时同步工作台图表，支持无限轮机理讨论与实验设计建议 |
| **带图完整报告与导出** | 「分析报告」视图自动嵌入高清 Nyquist 与 DRT 分峰 SVG 图谱及定量参数表；支持导出 **带图 HTML**、**Markdown**、**打印/PDF**，以及 **DRT CSV** 与 **分峰 CSV** |

## 快速开始

### 方式 1：Docker Compose 多阶段构建部署（推荐）

```bash
# 1. 克隆项目
git clone https://github.com/xijue15/EIS-DRT-Analysis-Copilot.git
cd EIS-DRT-Analysis-Copilot

# 2. (可选) 复制环境变量文件
cp .env.example .env
# 注：LLM_* 为可选项！未配置服务端默认模型时，可直接打开网页右上角「配置模型」填入自己的 API Key。

# 3. 启动服务（前端自动多阶段构建）
docker compose up --build -d

# 4. 查看日志
docker compose logs -f
```

访问应用：`http://localhost:8080`（健康检查：`http://localhost:8080/api/health`）。

### 方式 2：本地开发

```bash
# 启动后端 (Python 3.11+)
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python backend.py

# 启动前端 (Node.js 18+)
cd frontend
npm install
npm run dev
```

前端开发服务器默认运行在 `http://localhost:5173`，通过 Vite 代理将 `/api/*` 转发至 `http://localhost:4999`。

## 环境变量说明

所有环境变量均可在 `.env` 中配置（均为可选）：

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `LLM_BASE_URL` | 服务端默认 OpenAI 兼容 API 地址（前端自定义优先） | 空 |
| `LLM_API_KEY` | 服务端默认 API Key（绝不向前端泄露） | 空 |
| `LLM_MODEL` | 服务端默认模型名称 | 空 |
| `CORS_ORIGINS` | 允许的 CORS 来源（逗号分隔） | `http://localhost:3000,http://localhost:5173,http://localhost:8080` |
| `PIP_INDEX_URL` | Docker 构建时 pip 安装源 | `https://pypi.org/simple` |

## 项目结构

```text
.
├── backend.py               # WSGI / CLI 兼容入口 (gunicorn backend:app)
├── server/
│   ├── app.py               # Flask 应用工厂与 CORS 配置
│   ├── store.py             # 线程安全内存会话存储 (TTL/LRU, 历史, 上下文, 报告)
│   ├── eis_core.py          # EIS 解析、体检、无头 pyDRTtools、λ 敏感性、自动寻峰与分峰
│   ├── llm_client.py        # 动态按请求 LLM 客户端、兼容降级与连通性探测
│   ├── copilot_agent.py     # 全流程 Function Calling Copilot 流式代理引擎
│   └── routes.py            # 全部 REST 与 SSE API 路由
├── frontend/
│   ├── src/
│   │   ├── api/client.ts    # REST 请求、CSV 导出、SSE 解析与 SVG 图表捕获
│   │   ├── components/      # Header, LLMSettingsModal, SidebarControls, ChartsWorkspace, CopilotPanel, ReportView
│   │   ├── data/sampleEis.ts# 合成 2-ZARC 示例 EIS 数据生成器
│   │   ├── i18n/            # 中英双语词典
│   │   ├── styles/          # Vanilla CSS 科研工作台设计系统与打印样式
│   │   └── types/           # TypeScript 类型定义
│   ├── package.json
│   └── vite.config.ts
├── tests/
│   └── test_backend.py      # 后端单元与集成测试
├── Dockerfile.backend
├── Dockerfile.frontend      # Node 22 -> Nginx 1.27 多阶段构建
├── docker-compose.yml
└── nginx.conf
```

## API 接口

| 端点 | 方法 | 说明 |
|------|------|------|
| `/api/health` | GET | 健康检查及 `pyDRTtools` 状态 |
| `/api/llm/status` | GET | 查询服务端默认 LLM 是否已配置（不暴露密钥） |
| `/api/llm/test` | POST | 测试自定义或默认 LLM 端点连通性与耗时 |
| `/api/upload_data` | POST | 上传文件或粘贴表格导入 EIS 数据并返回体检报告 |
| `/api/inspect_eis` | POST | 重新执行数据体检或翻转虚部符号 |
| `/api/drt_run` | POST | 执行多参数 DRT 反演（返回 `tau`, `gamma`, `Z_fit`, 残差, `R_inf`, `L`, `lambda_used`, `auto_peaks`） |
| `/api/lambda_sensitivity` | POST | 在 $[\lambda/10, \lambda, 10\lambda]$ 三尺度执行峰稳定性审计 |
| `/api/auto_peaks` | POST | 基于显著性自动检测 DRT 峰位候选 |
| `/api/fit_peaks` | POST | 多高斯分峰拟合（返回拟合后的真实峰中心、$f_c$、面积、占比、$R^2$ 与残差提示） |
| `/api/context` | POST | 保存/更新电化学工况信息 |
| `/api/session/<user_id>` | GET | 获取当前会话完整状态快照 |
| `/api/copilot/chat` | POST | 全流程 AI Copilot SSE 流式接口（`tool_start` / `tool_result` / `state_sync` / `token` / `done`） |
| `/api/copilot/reset` | POST | 清空 Copilot 多轮对话历史 |
| `/api/export_drt` | GET/POST | 导出 DRT 结果 CSV |
| `/api/export_peaks` | GET/POST | 导出完整分峰定量指标 CSV |
| `/api/save_charts` / `/api/get_report_charts` | POST | 保存/获取报告图表 SVG 数据 |
| `/api/ai_analyze` | POST | 兼容旧版的一键流式报告生成接口 |

## 许可证

本项目采用 [MIT License](LICENSE) 开源协议。
