# 项目协作约定

- 本项目用于学习工厂数字孪生，默认以中文解释设计和关键业务逻辑。
- 技术栈：Vue 3 Composition API、TypeScript、Three.js、Vite。
- `src/domain` 放置不依赖 Vue 和 Three.js 的设备数据类型与规则。
- `src/services` 实现数据源；通过 `TelemetrySource` 保留真实数据的接入边界。
- `src/scene` 负责三维渲染和 deviceId 到 Object3D 的映射，避免业务状态散落在渲染循环中。
- 模拟数据、模拟控制、教学阈值必须明确标注，不将简化模型描述为真实预测能力。
- 修改关键设备规则时更新对应测试。提交前运行 `npm test` 和 `npm run build`。
- 界面交互变化时运行 `npm run test:e2e`，新增或更新有意义的业务流程测试。
- 三维资源必须在卸载时释放；交互需要同时支持列表选择，不能只依赖鼠标拾取。
- 不提交 `.env`、访问令牌、`node_modules`、构建产物或测试产物。
- 新分支使用 `codex/` 前缀。未经请求不要引入多代理开发。
