# DRT Copilot

<p align="center">
  <strong>电化学阻抗谱 (EIS) 智能分析平台</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.11+-3776AB.svg?style=flat-square&logo=python&logoColor=white" alt="Python">
  <img src="https://img.shields.io/badge/React-19-61DAFB.svg?style=flat-square&logo=react&logoColor=black" alt="React">
  <img src="https://img.shields.io/badge/License-MIT-00C853.svg?style=flat-square" alt="License">
  <img src="https://img.shields.io/badge/Docker-Ready-2496ED.svg?style=flat-square&logo=docker&logoColor=white" alt="Docker">
</p>

---

DRT Copilot 是一个基于 Web 的电化学分析工具，支持 EIS 数据导入、DRT 分布计算、多峰拟合以及 AI 驱动的机理分析。通过 Docker 一键部署，开箱即用。

## 界面展示

<p align="center">
  <img src="docs/images/eis-drt-result.png" alt="EIS Nyquist 阻抗图和 DRT 分布分析结果" width="100%">
  <br>
  <em>导入 EIS 数据后查看 Nyquist 阻抗图与 DRT 分布</em>
</p>

<p align="center">
  <img src="docs/images/eis-peak-fit.png" alt="DRT 多峰拟合结果和拟合优度" width="100%">
  <br>
  <em>多峰拟合结果示例，包含峰面积与拟合优度</em>
</p>

## 功能特性

| 功能 | 描述 |
|------|------|
| **数据导入** | 支持 CSV/TXT 文件上传或表格粘贴，自动识别虚部符号 (±j) |
| **DRT 计算** | 基于 pyDRTtools 的正则化 DRT 分布计算，支持 GCV 正则化参数调节 |
| **分峰拟合** | 多高斯峰拟合，自动计算峰面积、R² 拟合度 |
| **AI 机理分析** | 集成 OpenAI 兼容 LLM，流式生成专业电化学机理分析报告 |
| **数据导出** | 支持导出 DRT 结果和分峰数据为 CSV 文件 |

## 快速开始

### 前置条件

- [Docker](https://docs.docker.com/get-docker/) 20.10+
- [Docker Compose](https://docs.docker.com/compose/install/) v2.0+

### 部署步骤

```bash
# 1. 克隆项目
git clone https://github.com/yourusername/drt-copilot.git
cd drt-copilot

# 2. 配置环境变量
cp .env.example .env
# 编辑 .env 文件，填入 LLM 配置 (必填)

# 3. 启动服务
docker compose up --build -d

# 4. 查看日志 (可选)
docker compose logs -f
```

### 访问应用

| 服务 | 地址 |
|------|------|
| 前端界面 | http://localhost:8080 |
| 健康检查 | http://localhost:8080/api/health |

> **注意**: 后端端口仅容器内部可访问，通过 Nginx 反向代理对外暴露。

## 环境变量

创建 `.env` 文件并配置以下变量：

```bash
# LLM 配置 (必填 - 用于 AI 分析功能)
LLM_BASE_URL=http://localhost:8000/v1    # OpenAI 兼容 API 地址
LLM_API_KEY=sk-your-api-key              # API 密钥
LLM_MODEL=your-model-name                # 模型名称

# 可选配置
PIP_INDEX_URL=https://pypi.org/simple    # pip 安装源
CORS_ORIGINS=http://localhost:3000,http://localhost:8080  # CORS 允许源
```

| 变量 | 必填 | 说明 | 默认值 |
|------|------|------|--------|
| `LLM_BASE_URL` | 是 | OpenAI 兼容 API 地址 | - |
| `LLM_API_KEY` | 是 | API 密钥 | - |
| `LLM_MODEL` | 是 | 模型名称 | - |
| `PIP_INDEX_URL` | 否 | pip 安装源 | `https://pypi.org/simple` |
| `CORS_ORIGINS` | 否 | 允许的前端来源 | `http://localhost:3000,http://localhost:8080` |

> **提示**: 国内用户可将 `PIP_INDEX_URL` 设置为 `https://pypi.tuna.tsinghua.edu.cn/simple` 以加速依赖安装。

## 使用流程

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│  1. 上传     │───▶│  2. DRT     │──▶│  3. 分峰     │────▶│  4. AI      │
│  EIS 数据    │     │  计算分析   │     │  拟合       │     │  机理分析     │
└─────────────┘     └─────────────┘     └─────────────┘     └─────────────┘
```

1. **上传数据** - 上传或粘贴 EIS 阻抗数据 (频率, Z', Z'')
2. **DRT 分析** - 调节正则化参数，计算 DRT 分布
3. **分峰拟合** - 指定峰位，进行多高斯峰拟合
4. **AI 分析** - 填写电化学工况信息，生成 AI 机理分析报告

## 技术架构

```
┌─────────────────────────────────────────────────────────────────┐
│                         Docker Compose                          │
├─────────────────────────────────────────────────────────────────┤
│  ┌─────────────┐     ┌─────────────┐     ┌─────────────┐        │
│  │   Browser   │───▶│    Nginx    │───▶│   Flask     │        │
│  │  (React)    │◀───│  (Proxy)    │◀───│  (Backend)  │        │
│  └─────────────┘     └─────────────┘     └─────────────┘        │
│                             │                   │               │
│                             ▼                   ▼               │
│                      ┌─────────────┐     ┌─────────────┐       │
│                      │   Static    │     │  pyDRTtools │       │
│                      │   Files     │     │   SciPy     │       │
│                      └─────────────┘     │   OpenAI    │       │
│                                          └─────────────┘       │
└─────────────────────────────────────────────────────────────────┘
```

### 技术栈

| 层级 | 技术 |
|------|------|
| **前端** | React 19, Vite, TypeScript, Tailwind CSS, Recharts |
| **后端** | Flask, pyDRTtools, SciPy, OpenAI SDK |
| **部署** | Docker Compose, Nginx, Gunicorn |

## API 接口

| 端点 | 方法 | 说明 |
|------|------|------|
| `/api/upload_data` | POST | 上传 EIS 数据 (文件或表格) |
| `/api/drt_run` | POST | 执行 DRT 计算 |
| `/api/fit_peaks` | POST | 分峰拟合 |
| `/api/ai_analyze` | POST | AI 机理分析 (SSE 流式响应) |
| `/api/export_drt` | GET/POST | 导出 DRT 数据为 CSV |
| `/api/export_peaks` | GET/POST | 导出分峰数据为 CSV |
| `/api/save_charts` | POST | 保存图表数据 |
| `/api/health` | GET | 健康检查 |

## 常见问题

### Q: AI 分析功能无法使用？

请确保 `.env` 文件中正确配置了 `LLM_BASE_URL`、`LLM_API_KEY` 和 `LLM_MODEL`。支持任何 OpenAI 兼容的 API 服务。

### Q: 国内网络安装依赖慢？

将 `PIP_INDEX_URL` 设置为国内镜像源：
```bash
PIP_INDEX_URL=https://pypi.tuna.tsinghua.edu.cn/simple
```

### Q: 如何查看后端日志？

```bash
docker compose logs backend
```

## 本地开发

```bash
# 后端开发
pip install -r requirements.txt
python backend.py

# 前端开发 (需要 Node.js 18+)
# 注意: 前端源码需单独获取，当前仓库包含预编译的 dist 目录
```

## 许可证

本项目采用 [MIT License](LICENSE) 开源协议。

## 致谢

- [pyDRTtools](https://github.com/GVCLab/pyDRTtools) - DRT 计算核心库
- [OpenAI](https://openai.com/) - AI 分析能力支持

---

<p align="center">
  Made with ❤️ for Electrochemistry Research
</p>
