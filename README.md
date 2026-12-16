# Atoms Demo · 一句话生成可运行的计算小工具

**输入**：一句话描述一个计算工具（例如「一个能算房贷月供的计算器，带提前还款对比」）
**输出**：一个在 iframe 沙箱中直接运行、自动保存、可分享/导出的计算器网页

## 核心闭环

1. 一句话输入 → 2. 多智能体生成（规划 Agent → 构建 Agent → 质检 Agent）→ 3. iframe 沙箱预览运行 → 4. 落库持久化（刷新 / 重开 / 换设备登录后仍在）

## 功能对照（六维）

| 维度 | 实现 |
| --- | --- |
| 注册登录 | Atoms Cloud OIDC 登录/注册（密码哈希与会话由平台托管）；未登录为**游客模式**（本机匿名工作区）；登录后自动把游客应用合并进账号；生成接口按 IP 限流（20 次/分钟，超出返回 429） |
| Agent 交互 | 三个 Agent 分工 + 实时运行轨迹（秒级计时）；自然语言「继续迭代」；**故障演练**开关可一键模拟模型不可用，验证本地规则兜底 |
| 数据持久化 | `apps` / `app_versions` / `app_input_states` 三表存于 Postgres；用户改过的输入参数 600ms 防抖自动保存 |
| 页面美观 | shadcn/ui + 统一设计令牌，浅/深色主题，响应式布局；iframe 高度随内容自适应且不超过一屏 |
| 代码管理 | 本 README、`docs/` 排障记录与 AI 使用说明、提交规范、`pnpm test` 自动化测试 |
| 产物预览 | `/render/:id` 沙箱渲染；**运行时自检**（默认值/最小值/最大值三组输入全量求值）；版本历史与回滚；公开链接分享；导出规格 JSON；**广场**浏览并「复制并迭代」 |

## 计算安全

- 模型只产出「规格」（输入项 + 公式表达式），**数值全部由前端代码计算**（decimal.js 40 位精度）。
- 后端校验公式：禁止写死数值、禁止引用未知变量；前端遇到除零、溢出、负数开方等明确显示「无法计算」。
- 贷款引擎对 NaN / 负数 / 超长期限做钳制（最长 1200 期）。

## 目录结构

```
app/
  backend/   FastAPI：routers/atoms.py（plan/spec + 限流）、services/atoms_spec.py（提示词与校验）
  frontend/  React + Vite：pages/（工作台、应用库、广场、公开页、渲染页）、lib/（spec 引擎、离线规则、自检）
docs/        排障记录、AI 使用说明、提交规范
```

## 本地运行

```bash
# 后端
cd app/backend && pip install -r requirements.txt && uvicorn main:app --port 8000
# 前端
cd app/frontend && pnpm install && pnpm dev
```

## 测试

```bash
cd app/frontend
pnpm test          # 计算引擎 16 项 + 离线规则 6 项 + 运行时自检 7 项
pnpm run lint && pnpm run build
```

## 无 API Key / 模型不可用

规划或构建任一步失败、超时 60 秒，或打开「故障演练」，都会自动切换到本地规则引擎（房贷、储蓄、体积、BMI、折扣与通用模板），照样完成生成、保存和预览；「继续迭代」同样有兜底。
