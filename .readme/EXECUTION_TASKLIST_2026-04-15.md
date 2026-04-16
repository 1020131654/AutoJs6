# AutoJs6 三端完善执行清单

日期: 2026-04-15
负责人: AI Agent（按用户指令直接执行）

## 目标

围绕 APK 端、网页文档端、脚本编辑工具三条线，按优先级推进“可用 -> 稳定 -> 完善”。

## 本轮已执行

### P0-编辑器交互完善

- [x] 实现 pinch-to-zoom 的 `scale view` 策略（不再是空实现）
  - 文件: `app/src/main/java/org/autojs/autojs/ui/edit/editor/CodeEditor.kt`
  - 行为: 支持通过双指缩放编辑视图，缩放范围 0.75x ~ 2.0x
- [x] 放开 pinch-to-zoom 菜单中的 `scale view` 选项
  - 文件: `app/src/main/java/org/autojs/autojs/ui/edit/EditorMenu.java`

### P1-网页文档端稳定性增强

- [x] 增加在线文档加载失败自动回退本地文档
  - 文件: `app/src/main/java/org/autojs/autojs/ui/widget/EWebView.java`
  - 触发条件: `docs.autojs6.com` 主文档页网络错误或 SSL 错误
  - 回退地址: `file:///android_asset/docs/index.html`

## 下一轮待执行

### P0-质量门禁

- [ ] 建立三端主链路回归清单并落地自动化（脚本运行 / 识别 / 打包 / 文档浏览）
- [ ] 补充构建环境前置自检（JDK/CMake/Ninja）并给出失败指引

### P1-编辑器能力完善

- [ ] 断点调试稳定性专项（处理 `DebugToolbarFragment` 已知风险点）
- [ ] 大文件编辑性能压测并补齐指标（打开耗时、滚动帧率、搜索耗时）

### P1-文档端体验完善

- [ ] 文档离线索引入口与最近浏览记录
- [ ] 文档页错误提示与一键重试 UI

## 验收标准（阶段）

1. 编辑器 pinch 策略三选项均可实际生效（改字号/缩视图/禁用）。
2. 在线文档不可用时可自动进入本地文档且不崩溃。
3. APK 端主流程可编译、可运行、无新增崩溃路径。
