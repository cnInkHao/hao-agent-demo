# 提交规范

采用 Conventional Commits：`<type>(<scope>): <中文摘要>`

- `feat` 新功能 · `fix` 缺陷修复 · `refactor` 重构 · `test` 测试 · `docs` 文档 · `chore` 杂项
- scope：`agent` / `runtime` / `frame` / `store` / `auth` / `plaza` / `backend`

## 主要变更记录

```
feat(agent): 一句话生成计划与规格，契约校验 + 修复重试
feat(runtime): 规格解释执行，房贷引擎与提前还款对比
feat(store): apps / app_versions 落库，版本历史与回滚
feat(frame): /render/:id iframe 沙箱渲染并自适应高度
fix(frame): 改为上报内容高度，避免 iframe 无限增高
feat(store): 输入参数自动保存到 app_input_states
fix(runtime): decimal.js 高精度计算，拒绝写死数值的公式
feat(agent): 模型不可用时自动切换本地规则引擎
fix(agent): 继续迭代使用单一步骤 id 并显示耗时
feat(auth): 登录/注册与游客模式，登录后合并游客应用
feat(backend): 生成接口按 IP 限流
feat(runtime): 运行时自检与故障演练开关
feat(plaza): 公开应用广场与复制迭代，导出规格 JSON
test: calc-check / offline-check / selfcheck-check
docs: README、排障记录、AI 使用说明
```
