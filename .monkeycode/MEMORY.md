# 用户指令记忆

本文件记录了用户的指令、偏好和教导，用于在未来的交互中提供参考。

## 格式

### 用户指令条目
用户指令条目应遵循以下格式：

[用户指令摘要]
- Date: [YYYY-MM-DD]
- Context: [提及的场景或时间]
- Instructions:
  - [用户教导或指示的内容，逐行描述]

### 项目知识条目
Agent 在任务执行过程中发现的条目应遵循以下格式：

[项目知识摘要]
- Date: [YYYY-MM-DD]
- Context: Agent 在执行 [具体任务描述] 时发现
- Category: [代码结构|代码模式|代码生成|构建方法|测试方法|依赖关系|环境配置]
- Instructions:
  - [具体的知识点，逐行描述]

## 去重策略
- 添加新条目前，检查是否存在相似或相同的指令
- 若发现重复，跳过新条目或与已有条目合并
- 合并时，更新上下文或日期信息
- 这有助于避免冗余条目，保持记忆文件整洁

## 条目

[按上述格式记录的记忆条目]

[图像与 OCR 能力核心位置]
- Date: 2026-04-14
- Context: Agent 在执行“分析项目并优化找图/找色/比色/文本识别性能”任务时发现
- Category: 代码结构
- Instructions:
  - 图像能力统一入口在 `app/src/main/java/org/autojs/autojs/runtime/api/augment/images/Images.kt`，具体 OpenCV 调用在 `runtime/api/Images.java` 与 `core/image/TemplateMatching.java`
  - 颜色匹配核心在 `app/src/main/java/org/autojs/autojs/core/image/ColorFinder.java` 与 `ColorDetector.kt`
  - OCR 聚合调度在 `app/src/main/java/org/autojs/autojs/runtime/api/augment/ocr/Ocr.kt`，MLKit/Rapid/Paddle 各自实现拆分在同目录
  - Paddle 插件化 OCR 的 IPC 与连接池逻辑集中在 `app/src/main/java/org/autojs/autojs/core/plugin/ocr/PaddleOcrPluginHost.kt`

[执行计划偏好]
- Date: 2026-04-15
- Context: 用户要求“按照你的计划执行”
- Instructions:
  - 对已给出的优化计划直接落地执行，不仅给建议
