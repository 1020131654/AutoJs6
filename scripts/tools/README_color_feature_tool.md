# Python 图色特征提取工具

文件：`scripts/tools/color_feature_tool.py`

## 功能

- 加载本地截图并在画布上取样
- 通过 ADB 直接抓取设备或模拟器当前屏幕
- 轨迹取样（Track Mode）：沿拖拽路径提取像素点
- 区域框选（Region Mode）：限制导出搜索区域
- 导出 4 类结果：JSON、AutoJs 片段、按键精灵数据、按键精灵调用模板

## 依赖

```bash
pip install --break-system-packages pillow
```

可选（用于设备截图）：

- 已安装 `adb`
- 设备已连接并开启调试

## 运行

```bash
python3 scripts/tools/color_feature_tool.py
```

无图形桌面环境可使用：

```bash
xvfb-run -a python3 scripts/tools/color_feature_tool.py
```

## 使用说明

1. 点击 `Load Image` 选择本地图片，或点击 `Capture via ADB` 直接截图。
2. 选择模式：
   - `Track Mode`：按住左键拖动，松开后生成一条轨迹。
   - `Region Mode`：按住左键拖动，松开后生成搜索区域。
3. 右侧会自动更新导出结果。
4. 可通过 `Copy ...` 按钮复制内容，也可通过 `Save ...` 按钮直接导出文件。
5. `Threshold(0-255)` 会同步影响 AutoJs 与按键精灵相似度输出。

## ADB 常见排查

- `Failed to capture via adb`：先执行 `adb devices`，确认设备状态是 `device`。
- 如果截图乱码，先执行一次 `adb kill-server && adb start-server` 再重试。
