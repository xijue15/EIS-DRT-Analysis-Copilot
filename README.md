# DRT Analysis App

前端使用 React + Vite，后端使用 Flask。
默认流程：上传 EIS 数据 -> DRT 计算 -> 分峰拟合 -> LLM 分析（SSE 流式返回）。

## Docker 一键部署

### 前置依赖
- Docker
- Docker Compose

### 启动
```bash
cp .env.example .env   # Windows 用 copy .env.example .env
# 编辑 .env，填入 LLM_BASE_URL / LLM_API_KEY / LLM_MODEL
# 若拉取 Python 依赖不稳定，可将 PIP_INDEX_URL 改为国内镜像
# 例如: PIP_INDEX_URL=https://pypi.tuna.tsinghua.edu.cn/simple
docker compose up --build -d
```

启动后：
- 前端：`http://localhost:8080`
- 健康检查：`http://localhost:8080/api/health`

> 后端端口仅容器内部可访问，通过 Nginx 反向代理对外暴露。

前端容器内 Nginx 会将 `/api/*` 反向代理到后端容器。

## 功能说明

| 步骤 | 功能 |
|------|------|
| 1 | 上传/粘贴 EIS 数据 (csv/txt)，支持虚部符号切换 |
| 2 | 调节正则化参数，计算 DRT 分布 |
| 3 | 指定峰位，多高斯峰拟合，显示峰面积和 R² |
| 4 | 填写电化学工况信息，生成 AI 机理分析报告（SSE 流式） |

## 环境变量

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `LLM_BASE_URL` | OpenAI 兼容 API 地址 | （空） |
| `LLM_API_KEY` | API 密钥 | （空） |
| `LLM_MODEL` | 模型名称 | （空） |
| `PIP_INDEX_URL` | pip 安装源 | `https://pypi.org/simple` |
| `CORS_ORIGINS` | 允许的前端来源（逗号分隔） | `http://localhost:3000,http://localhost:8080` |

## 技术栈

- **前端**：React 19 + Vite + TypeScript + Tailwind CSS + Recharts
- **后端**：Flask + pyDRTtools + SciPy + OpenAI SDK
- **部署**：Docker Compose + Nginx 反向代理 + Gunicorn
