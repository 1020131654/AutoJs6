# AutoJs6 图像与 OCR 能力优化分析报告

日期: 2026-04-14

## 1. 项目现状与瓶颈定位

基于当前代码实现（`images`、`colorFinder`、`templateMatching`、`ocr`）分析，主要瓶颈如下：

1. 坐标缩放存在纵轴缩放误用，导致在非等比场景下定位误差（找图/找色结果偏移）。
2. 颜色路径匹配存在重复 `shoot()` 调用，增加对象生命周期管理噪音。
3. 模板匹配默认总是创建并输出 `TimingLogger`，在高频找图场景产生额外日志与对象开销。
4. OCR 裁剪路径下释放了错误对象，可能导致原图提前回收，且裁剪图回收时机不准确。
5. OCR 插件 IPC 编码路径每次创建 `CoroutineScope`，在连续识别场景会增加调度对象开销。

## 2. 已完成的优化改动

### 2.1 找图 / 模板匹配

- 修复纵轴坐标缩放：`point.y` 改为 `scaleY`，避免使用 `scaleX` 造成 Y 轴偏移。
  - `app/src/main/java/org/autojs/autojs/runtime/api/Images.java`

- 模板匹配耗时日志改为按需启用：仅在 `Log.DEBUG` 下启用 `TimingLogger`。
  - `app/src/main/java/org/autojs/autojs/core/image/TemplateMatching.java`

收益：
- 提升找图定位准确性（尤其在横竖屏切换、分辨率适配场景）。
- 降低高频模板匹配日志开销，减少主流程干扰。

### 2.2 找色 / 比色

- 修复纵轴坐标缩放：`ColorFinder` 中 Y 轴缩放改为 `scaleY`。
- 移除 `findPointByColors` / `findPointsByColors` 的重复 `image.shoot()`。
  - `app/src/main/java/org/autojs/autojs/core/image/ColorFinder.java`

收益：
- 避免找色结果 Y 轴偏差。
- 降低图片对象重复回收触发的额外调用。

### 2.3 文本识别（OCR）

- 修复 OCR 区域识别释放对象错误：裁剪分支改为释放裁剪图 `image`，而非原图 `img`。
  - `app/src/main/java/org/autojs/autojs/runtime/api/augment/ocr/Ocr.kt`

- 优化 OCR 插件传输协程复用：新增共享 `ioScope`，替代每次识别临时创建 `CoroutineScope`。
  - `app/src/main/java/org/autojs/autojs/core/plugin/ocr/PaddleOcrPluginHost.kt`

收益：
- 降低 OCR 连续调用中的对象创建开销。
- 降低错误回收导致的隐性稳定性风险。

## 3. 进一步优化建议（下一阶段）

以下建议按“收益/改造成本”优先级排序：

### P0（建议优先）

1. **模板与特征描述子缓存**
   - 对常用模板图引入 LRU 缓存（`Mat`、特征描述子、金字塔层级）。
   - 将 `detectAndComputeFeatures` 的结果按 `imageHash+region+scale+cvt+method` 复用。
   - 预期收益：重复脚本场景可显著降低 CPU 开销。

2. **颜色匹配 ROI 预裁剪与快速拒绝**
   - 在 `findPointByColors` 中先做首点密度快速评估，再执行路径验证。
   - 对路径偏移做边界预判，减少像素读取次数。
   - 预期收益：复杂多点比色场景延迟下降。

3. **OCR 自适应下采样策略**
   - 根据 `detLongSize` 与图像分辨率自适应缩放，避免超大图直接识别。
   - 对低文本密度区域先做轻量检测后再全文识别。
   - 预期收益：大图 OCR 吞吐和耗电表现改善。

### P1（中期）

4. **统一像素格式管线（ARGB_8888/BGR）**
   - 规范 `Bitmap -> Mat` 转换时机，减少重复色彩空间转换。
   - 对透明模板匹配分支做复用，避免反复创建 mask。

5. **批处理 API**
   - 提供 `images.findImageBatch` / `ocr.detectBatch` 等批量接口。
   - 在 JNI/OpenCV 层进行批次处理，减少跨层调用成本。

6. **性能基线与回归门禁**
   - 建立基准：找图耗时、找色耗时、OCR 单帧耗时、峰值内存。
   - CI 增加性能退化阈值检查（例如 +15% 报警）。

## 4. 建议的验证指标

建议在 3 组机型上进行对比（低端/中端/高端）：

- 找图准确率（Top1 命中率）
- 找图平均耗时（ms）与 P95（ms）
- 比色平均耗时（ms）
- OCR 平均耗时（ms）与每分钟识别帧数
- 峰值内存（MB）与 GC 次数

## 5. 本次改动文件清单

- `app/src/main/java/org/autojs/autojs/runtime/api/Images.java`
- `app/src/main/java/org/autojs/autojs/core/image/ColorFinder.java`
- `app/src/main/java/org/autojs/autojs/core/image/TemplateMatching.java`
- `app/src/main/java/org/autojs/autojs/runtime/api/augment/ocr/Ocr.kt`
- `app/src/main/java/org/autojs/autojs/core/plugin/ocr/PaddleOcrPluginHost.kt`
