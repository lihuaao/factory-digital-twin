# TwinWorks · 雾岬湾海陆空沙盘

`codex/mountain-situation` 提供桌面三维编排。默认场景包含山谷、海岸、码头和六支红蓝编队。通过页脚可进入山地路线回放及工厂数字孪生。

1. 选红方或蓝方，选择步行兵团、车队、舰队或飞行中队，点击“放置编队”，再点击三维地图或右侧区域图。
2. 选中编队后点击“绘制路线”，逐点指定途经点，再点击“完成路线”。舰队沿海面移动，地面队伍沿陆地移动，空中队伍可飞越海岸。
3. 右侧“扩展地图”开放外湾与山地腹地，部署面积约为原来的 2.3 倍。已有编队和路线保留，新区域也可放置和画线。
4. 点击播放。两支对立编队靠近时，场景显示闪光、火星和烟尘，面板记录接触、脱离与退出。点击“跳至下一次交锋”可直接定位事件。
5. 可在三分钟时间轴内暂停、调整路线、倒看或倍速播放。放置及路线修改从当前演习时刻生效。“撤销编排”可恢复上一步。编排仅在当前页面会话中保留。

地形、编队和交锋效果由程序生成。双方共用虚构的接触规则和耐久点数。学习时，可从 `src/domain/battleBoard.ts` 的路线与事件规则入手，再看 `src/scene/boardView.ts` 如何将同一时刻的状态显示为编队位置、火光与烟尘。山地回放另见[设计与学习指南](docs/mountain-situation.md)。

一个面向前端开发者的数字孪生学习项目。从三台设备的模拟产线开始，逐步学习三维场景、设备数据映射、监控告警，再扩展到真实设备接入。

> 当前为学习原型：数据来自浏览器内的模拟器，三维设备使用基础几何体搭建；尚未连接真实设备，也不具备经过校准的物理仿真或预测能力。

## 快速启动

需要 Node.js 22.12+（项目开发与 CI 使用 22.13.0）和 npm。

```sh
npm ci
npm run dev
```

打开 <http://127.0.0.1:5173>。

- 海陆空编排：`/`
- 山地路线回放：`/?view=valley`
- 工厂演示：`/?view=factory`
- 两个分支同时开发时，用独立 Git worktree 和不同端口；例如 `node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5174`。

```sh
npm test             # 设备模拟、温度 / 振动告警和恢复测试
npm run typecheck    # TypeScript 与 Vue 类型检查
npm run format      # 统一代码与文档格式
npm run build        # 类型检查并生成 dist/
npm run preview      # 本地预览生产构建
npx playwright install chromium
npm run test:e2e     # 页面业务流程与移动端检查
```

## 第一版可以做什么

- 全屏三维车间作为底层，运行概况、设备遥测和事件面板悬浮在上层。
- 支持隐藏面板、总览 / 俯视切换和浏览器全屏；窄屏面板纵向排列。

- 旋转、缩放三维产线，点击设备或通过设备列表选中设备。
- 监测上料输送机 M-101、数控加工中心 CNC-201、搬运机械臂 R-301。
- 查看温度、转速、振动、功率以及最近 60 个温度采样点。
- 调整模拟负载，启停设备，注入和解除散热故障。
- 观察告警的触发、确认与恢复；确认告警不会清除仍然存在的异常。
- 暂停和继续演示，查看中文学习手册。
- GitHub Actions 自动检查单元测试、类型和构建、浏览器流程。

演示建议：选中设备 → 将负载调到 80% → 开启“散热故障” → 等待下一次采样产生振动告警 → 确认告警 → 关闭故障。若持续故障造成高温，关闭故障后温度会逐步下降，越限消退后告警才恢复。

## 数字孪生是什么

数字孪生通过设备身份、状态数据和模型，把物理对象与数字表达关联起来，用于观察、分析和验证。三维场景是表达方式之一，数据映射、更新机制和模型是否符合用途同样重要。

这个项目先搭建学习所需的基础链路：

```text
设备定义 → 模拟数据源 → 设备状态 / 告警 → Vue 监控界面
                                └──→ Three.js 三维对象
```

扩展后的真实设备链路：

```text
现场设备 / PLC → OPC UA 或 MQTT 网关 → 数据服务 / 历史存储
                                                ↓ WebSocket
                               TelemetrySource → 界面与三维场景
```

## 技术与目录

Vue 3 + TypeScript + Three.js + Vite。当前不依赖后端、数据库、外部三维模型或付费服务。

```text
src/
  domain/
    types.ts                 设备、遥测、控制与数据源契约
    devices.ts               设备资产定义、空间位置与教学阈值
    simulator.ts             纯函数模拟与告警规则
  services/
    MockTelemetrySource.ts   每秒采样的模拟数据源
  composables/
    useFactory.ts            数据绑定、状态聚合、告警生命周期
  scene/
    createFactoryScene.ts    场景、灯光、模型、拾取与资源释放
  components/
    FactoryScene.vue         三维组件与渲染失败提示
    TemperatureChart.vue     温度趋势与告警阈值
  App.vue                    工厂监控页面和学习手册
  style.css                  响应式界面
tests/
  simulator.test.ts          关键业务规则测试
  e2e/factory.spec.ts        浏览器完整业务流程测试
docs/
  architecture.md           架构和数据约定
  learning-roadmap.md        分阶段学习路径
  roadmap.md                后续开发里程碑
```

## 从哪里开始读代码

1. 读 `src/domain/types.ts` 和 `devices.ts`：设备是什么，设备身份如何对应三维位置。
2. 读 `simulator.ts` 和 `MockTelemetrySource.ts`：一个采样点如何产生。
3. 读 `useFactory.ts`：数据如何更新图表、详情与告警。
4. 读 `createFactoryScene.ts`：数据如何通过 `deviceId` 映射到三维模型。
5. 对照 [学习路线](docs/learning-roadmap.md) 完成小练习。

## GitHub 开发

```sh
git switch -c codex/your-feature
# 修改与验证后
git add <files>
git commit -m "feat: describe your change"
git push -u origin codex/your-feature
```

仓库默认保持私有。推送 main 或 `codex/**` 分支、创建 PR 时会触发 CI。

## 已知边界

- 模拟温度为简化的一阶响应，振动和功率系数为教学设定，不用于实际设备判断。
- 产出计数取下料设备的模拟循环数；目前各工位独立模拟，不表示真实工序节拍与物流平衡。
- 页面刷新会清空采样历史、产量和告警；尚未做持久化与断线重连。
- 需要支持 WebGL 的浏览器。三维初始化失败时仍可通过设备列表查看监测数据。
- 动画遵循系统减少动态效果偏好；暂停演示时冻结数据采样和设备动画。
- 后续接入真实设备时，应在服务端处理设备协议、鉴权和命令权限，不将现场设备凭据放进前端。
