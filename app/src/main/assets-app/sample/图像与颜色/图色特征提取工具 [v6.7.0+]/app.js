const imageInput = document.getElementById("imageInput");
const captureBtn = document.getElementById("captureBtn");
const undoBtn = document.getElementById("undoBtn");
const clearBtn = document.getElementById("clearBtn");
const regionModeBtn = document.getElementById("regionModeBtn");
const clearRegionBtn = document.getElementById("clearRegionBtn");
const copyJsonBtn = document.getElementById("copyJsonBtn");
const copyScriptBtn = document.getElementById("copyScriptBtn");
const copyQmBtn = document.getElementById("copyQmBtn");
const copyQmCallBtn = document.getElementById("copyQmCallBtn");
const thresholdInput = document.getElementById("thresholdInput");
const meta = document.getElementById("meta");
const jsonOutput = document.getElementById("jsonOutput");
const scriptOutput = document.getElementById("scriptOutput");
const qmOutput = document.getElementById("qmOutput");
const qmCallOutput = document.getElementById("qmCallOutput");
const placeholder = document.getElementById("placeholder");
const canvasWrap = document.getElementById("canvasWrap");

const imageCanvas = document.getElementById("imageCanvas");
const overlayCanvas = document.getElementById("overlayCanvas");

const imageCtx = imageCanvas.getContext("2d", { willReadFrequently: true });
const overlayCtx = overlayCanvas.getContext("2d");
const sourceCanvas = document.createElement("canvas");
const sourceCtx = sourceCanvas.getContext("2d", { willReadFrequently: true });

let state = {
  imageLoaded: false,
  naturalWidth: 0,
  naturalHeight: 0,
  displayWidth: 0,
  displayHeight: 0,
  scale: 1,
  tracks: [],
  region: null,
};

let drawing = null;
let mode = "track";
const SAMPLE_MIN_DISTANCE = 6;

imageInput.addEventListener("change", handleImageFile);
captureBtn.addEventListener("click", handleDeviceCapture);
undoBtn.addEventListener("click", undoTrack);
clearBtn.addEventListener("click", clearTracks);
regionModeBtn.addEventListener("click", toggleRegionMode);
clearRegionBtn.addEventListener("click", clearRegion);
copyJsonBtn.addEventListener("click", () => copyText(jsonOutput.value));
copyScriptBtn.addEventListener("click", () => copyText(scriptOutput.value));
copyQmBtn.addEventListener("click", () => copyText(qmOutput.value));
copyQmCallBtn.addEventListener("click", () => copyText(qmCallOutput.value));
thresholdInput.addEventListener("input", rebuildOutputs);

overlayCanvas.addEventListener("pointerdown", handlePointerDown);
overlayCanvas.addEventListener("pointermove", handlePointerMove);
overlayCanvas.addEventListener("pointerup", handlePointerUp);
overlayCanvas.addEventListener("pointercancel", handlePointerUp);
window.addEventListener("resize", () => {
  if (!state.imageLoaded) return;
  fitCanvases();
  redraw();
  rebuildOutputs();
});

function handleImageFile(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    loadImageSource(reader.result);
  };
  reader.readAsDataURL(file);
}

async function handleDeviceCapture() {
  if (!window.$autojs || typeof $autojs.invoke !== "function") {
    alert("当前环境不支持设备截图，请在 AutoJs6 中运行该工具");
    return;
  }
  const originalText = captureBtn.textContent;
  captureBtn.disabled = true;
  captureBtn.textContent = "截图中...";
  try {
    const dataUrl = await $autojs.invoke("capture-screenshot");
    if (!dataUrl) {
      throw new Error("截图数据为空");
    }
    loadImageSource(dataUrl);
  } catch (error) {
    alert(`设备截图失败: ${error && error.message ? error.message : String(error)}`);
  } finally {
    captureBtn.disabled = false;
    captureBtn.textContent = originalText;
  }
}

function loadImageSource(src) {
  const img = new Image();
  img.onload = () => {
    state.imageLoaded = true;
    state.naturalWidth = img.width;
    state.naturalHeight = img.height;
    state.tracks = [];
    state.region = null;

    sourceCanvas.width = img.width;
    sourceCanvas.height = img.height;
    sourceCtx.clearRect(0, 0, img.width, img.height);
    sourceCtx.drawImage(img, 0, 0);

    fitCanvases();
    redraw();
    placeholder.style.display = "none";
    rebuildOutputs();
  };
  img.src = src;
}

function fitCanvases() {
  const bounds = canvasWrap.getBoundingClientRect();
  const maxWidth = Math.max(320, Math.floor(bounds.width - 2));
  const maxHeight = Math.max(280, Math.floor(bounds.height - 2));
  const widthScale = maxWidth / state.naturalWidth;
  const heightScale = maxHeight / state.naturalHeight;
  const scale = Math.min(1, widthScale, heightScale);

  state.scale = scale;
  state.displayWidth = Math.max(1, Math.floor(state.naturalWidth * scale));
  state.displayHeight = Math.max(1, Math.floor(state.naturalHeight * scale));

  for (const canvas of [imageCanvas, overlayCanvas]) {
    canvas.width = state.displayWidth;
    canvas.height = state.displayHeight;
    canvas.style.width = `${state.displayWidth}px`;
    canvas.style.height = `${state.displayHeight}px`;
  }
}

function handlePointerDown(event) {
  if (!state.imageLoaded) return;
  const point = getPointFromEvent(event);
  if (mode === "region") {
    drawing = { kind: "region", start: point, end: point };
  } else {
    drawing = { kind: "track", points: [point] };
  }
  overlayCanvas.setPointerCapture(event.pointerId);
  redraw();
}

function handlePointerMove(event) {
  if (!drawing) return;
  const point = getPointFromEvent(event);
  if (drawing.kind === "region") {
    drawing.end = point;
    redraw();
    return;
  }
  const last = drawing.points[drawing.points.length - 1];
  if (distance(last, point) >= SAMPLE_MIN_DISTANCE) {
    drawing.points.push(point);
    redraw();
  }
}

function handlePointerUp(event) {
  if (!drawing) return;
  if (drawing.kind === "region") {
    state.region = normalizeRect(drawing.start, drawing.end);
  } else {
    const points = drawing.points.filter(Boolean);
    if (points.length > 0) {
      state.tracks.push({
        id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        points,
      });
    }
  }
  drawing = null;
  overlayCanvas.releasePointerCapture(event.pointerId);
  redraw();
  rebuildOutputs();
}

function getPointFromEvent(event) {
  const rect = overlayCanvas.getBoundingClientRect();
  const x = clamp(event.clientX - rect.left, 0, state.displayWidth - 1);
  const y = clamp(event.clientY - rect.top, 0, state.displayHeight - 1);
  return {
    x: Math.round(x),
    y: Math.round(y),
  };
}

function redraw() {
  if (!state.imageLoaded) return;

  imageCtx.clearRect(0, 0, state.displayWidth, state.displayHeight);
  imageCtx.drawImage(sourceCanvas, 0, 0, state.displayWidth, state.displayHeight);

  overlayCtx.clearRect(0, 0, state.displayWidth, state.displayHeight);
  overlayCtx.lineCap = "round";
  overlayCtx.lineJoin = "round";

  state.tracks.forEach((track, index) => {
    drawTrack(track.points, index === 0 ? "#d54444" : "#1f7a8c");
  });

  if (state.region) {
    drawRegion(state.region, "#2f7d32", false);
  }

  if (drawing && drawing.kind === "track") {
    drawTrack(drawing.points, "#ed8a00", true);
  }

  if (drawing && drawing.kind === "region") {
    drawRegion(normalizeRect(drawing.start, drawing.end), "#ed8a00", true);
  }
}

function drawRegion(rect, color, isActive) {
  if (!rect) return;
  overlayCtx.strokeStyle = color;
  overlayCtx.fillStyle = color;
  overlayCtx.lineWidth = isActive ? 2.5 : 2;
  overlayCtx.setLineDash([8, 6]);
  overlayCtx.strokeRect(rect.x1, rect.y1, rect.width, rect.height);
  overlayCtx.setLineDash([]);
  overlayCtx.globalAlpha = isActive ? 0.14 : 0.1;
  overlayCtx.fillRect(rect.x1, rect.y1, rect.width, rect.height);
  overlayCtx.globalAlpha = 1;
}

function drawTrack(points, color, isActive) {
  if (!points.length) return;
  overlayCtx.strokeStyle = color;
  overlayCtx.fillStyle = color;
  overlayCtx.lineWidth = isActive ? 2.5 : 2;
  overlayCtx.beginPath();
  overlayCtx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i += 1) {
    overlayCtx.lineTo(points[i].x, points[i].y);
  }
  overlayCtx.stroke();

  for (const point of points) {
    overlayCtx.beginPath();
    overlayCtx.arc(point.x, point.y, isActive ? 2.2 : 1.8, 0, Math.PI * 2);
    overlayCtx.fill();
  }
}

function flattenSamplePoints() {
  const seen = new Set();
  const points = [];
  const previewTrack = drawing && drawing.kind === "track" ? [drawing] : [];
  const allTracks = [...state.tracks, ...previewTrack];

  for (const track of allTracks) {
    for (const point of track.points) {
      const key = `${point.x},${point.y}`;
      if (!seen.has(key)) {
        seen.add(key);
        points.push(point);
      }
    }
  }
  return points;
}

function rebuildOutputs() {
  if (!state.imageLoaded) {
    meta.textContent = "未加载图片";
    jsonOutput.value = "";
    scriptOutput.value = "";
    qmOutput.value = "";
    qmCallOutput.value = "";
    return;
  }

  const displayPoints = flattenSamplePoints();
  const samples = displayPoints
    .map((point) => mapPointToSample(point))
    .filter(Boolean);

  if (!samples.length) {
    meta.textContent = [
      `原图尺寸: ${state.naturalWidth} x ${state.naturalHeight}`,
      `展示尺寸: ${state.displayWidth} x ${state.displayHeight}`,
      `轨迹数: ${state.tracks.length}`,
      "请按住鼠标拖拽绘制轨迹",
    ].join("\n");
    jsonOutput.value = "";
    scriptOutput.value = "";
    qmOutput.value = "";
    qmCallOutput.value = "";
    return;
  }

  const anchor = samples[0];
  const threshold = normalizeThreshold();
  const points = samples.slice(1).map((item) => ({
    x: item.x,
    y: item.y,
    dx: item.x - anchor.x,
    dy: item.y - anchor.y,
    color: item.color,
    rgba: item.rgba,
  }));

  const data = {
    source: {
      width: state.naturalWidth,
      height: state.naturalHeight,
      sampledAt: new Date().toISOString(),
    },
    mode,
    region: mapRegionToSource(state.region),
    tracks: state.tracks.length,
    threshold,
    anchor: {
      x: anchor.x,
      y: anchor.y,
      color: anchor.color,
      rgba: anchor.rgba,
    },
    points,
  };

  jsonOutput.value = JSON.stringify(data, null, 2);
  scriptOutput.value = buildAutoJsSnippet(data);
  qmOutput.value = buildQMGjSnippet(data);
  qmCallOutput.value = buildQMGjCallSnippet(data);
  meta.textContent = [
    `原图尺寸: ${state.naturalWidth} x ${state.naturalHeight}`,
    `展示尺寸: ${state.displayWidth} x ${state.displayHeight}`,
    `模式: ${mode === "region" ? "区域框选" : "轨迹采样"}`,
    `轨迹数: ${state.tracks.length}`,
    `采样点: ${samples.length}`,
    formatRegionMeta(data.region),
    `锚点: (${anchor.x}, ${anchor.y}) ${anchor.color}`,
  ].join("\n");
}

function mapPointToSample(point) {
  if (!state.scale) return null;
  const sourceX = clamp(Math.round(point.x / state.scale), 0, state.naturalWidth - 1);
  const sourceY = clamp(Math.round(point.y / state.scale), 0, state.naturalHeight - 1);
  const pixel = sourceCtx.getImageData(sourceX, sourceY, 1, 1).data;
  const rgba = [pixel[0], pixel[1], pixel[2], pixel[3]];
  return {
    x: sourceX,
    y: sourceY,
    rgba,
    color: rgbToHex(pixel[0], pixel[1], pixel[2]),
  };
}

function buildAutoJsSnippet(data) {
  const pointsRows = data.points.map((item) => `  [${item.dx}, ${item.dy}, "${item.color}"]`);
  const pointsText = pointsRows.length ? `\n${pointsRows.join(",\n")}\n` : "";

  return [
    "// 将此片段粘贴到脚本中使用",
    `const anchor = { x: ${data.anchor.x}, y: ${data.anchor.y} };`,
    `const firstColor = \"${data.anchor.color}\";`,
    "const path = [" + pointsText + "];",
    `const threshold = ${data.threshold};`,
    "",
    "// region 优先使用框选区域, 未框选时使用默认示例区域",
    `const region = ${buildAutoJsRegionText(data.region, data.anchor)};`,
    "const result = images.findMultiColors(img, firstColor, path, {",
    "  threshold,",
    "  region,",
    "});",
    "",
    "log(result);",
  ].join("\n");
}

function buildQMGjSnippet(data) {
  const firstColor = stripHexPrefix(data.anchor.color);
  const offsetData = data.points
    .map((item) => `${item.dx}|${item.dy}|${stripHexPrefix(item.color)}`)
    .join(",");
  const sim = ((255 - data.threshold) / 255).toFixed(2);

  return [
    "' 按键精灵手机版多点找色数据",
    `' 锚点坐标: (${data.anchor.x}, ${data.anchor.y})`,
    `Dim firstColor : firstColor = \"${firstColor}\"`,
    `Dim offsetColor : offsetColor = \"${offsetData}\"`,
    `Dim sim : sim = ${sim}`,
    "",
    "' 按键精灵手机版示例调用 (请按实际函数签名调整参数顺序)",
    "' FindMultiColor x1, y1, x2, y2, firstColor, offsetColor, sim, intX, intY",
    "' result = FindMultiColor(0, 0, 1279, 719, firstColor, offsetColor, sim, x, y)",
  ].join("\n");
}

function buildQMGjCallSnippet(data) {
  const firstColor = stripHexPrefix(data.anchor.color);
  const offsetData = data.points
    .map((item) => `${item.dx}|${item.dy}|${stripHexPrefix(item.color)}`)
    .join(",");
  const sim = ((255 - data.threshold) / 255).toFixed(2);
  const region = data.region || {
    x1: 0,
    y1: 0,
    x2: Math.max(0, data.source.width - 1),
    y2: Math.max(0, data.source.height - 1),
  };

  return [
    "' 按键精灵手机版完整调用模板",
    "Dim x, y, ret",
    `Dim firstColor : firstColor = \"${firstColor}\"`,
    `Dim offsetColor : offsetColor = \"${offsetData}\"`,
    `Dim sim : sim = ${sim}`,
    `ret = FindMultiColor(${region.x1}, ${region.y1}, ${region.x2}, ${region.y2}, firstColor, offsetColor, sim, x, y)`,
    "If ret = 1 Then",
    "    TracePrint \"FindMultiColor 命中: (\" & x & \",\" & y & \")\"",
    "Else",
    "    TracePrint \"FindMultiColor 未命中\"",
    "End If",
  ].join("\n");
}

function buildAutoJsRegionText(region, anchor) {
  if (region) {
    return `[${region.x1}, ${region.y1}, ${region.width}, ${region.height}]`;
  }
  return `[Math.max(0, anchor.x - 200), Math.max(0, anchor.y - 200), 400, 400]`;
}

function formatRegionMeta(region) {
  if (!region) return "区域: 未设置 (默认全图/示例区域)";
  return `区域: (${region.x1}, ${region.y1})-(${region.x2}, ${region.y2})`;
}

function undoTrack() {
  state.tracks.pop();
  redraw();
  rebuildOutputs();
}

function clearTracks() {
  state.tracks = [];
  drawing = null;
  redraw();
  rebuildOutputs();
}

function toggleRegionMode() {
  mode = mode === "track" ? "region" : "track";
  drawing = null;
  regionModeBtn.classList.toggle("active-mode", mode === "region");
  regionModeBtn.textContent = mode === "region" ? "轨迹采样模式" : "区域框选模式";
  redraw();
  rebuildOutputs();
}

function clearRegion() {
  state.region = null;
  redraw();
  rebuildOutputs();
}

function normalizeThreshold() {
  const value = Number.parseInt(thresholdInput.value, 10);
  const normalized = Number.isNaN(value) ? 16 : clamp(value, 0, 255);
  thresholdInput.value = String(normalized);
  return normalized;
}

function rgbToHex(r, g, b) {
  return "#" + [r, g, b].map((item) => item.toString(16).padStart(2, "0")).join("").toUpperCase();
}

function stripHexPrefix(color) {
  return color.startsWith("#") ? color.slice(1).toUpperCase() : color.toUpperCase();
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function distance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function normalizeRect(start, end) {
  const x1 = Math.min(start.x, end.x);
  const y1 = Math.min(start.y, end.y);
  const x2 = Math.max(start.x, end.x);
  const y2 = Math.max(start.y, end.y);
  return {
    x1,
    y1,
    x2,
    y2,
    width: Math.max(1, x2 - x1 + 1),
    height: Math.max(1, y2 - y1 + 1),
  };
}

function mapRegionToSource(region) {
  if (!region || !state.scale) return null;
  const x1 = clamp(Math.round(region.x1 / state.scale), 0, state.naturalWidth - 1);
  const y1 = clamp(Math.round(region.y1 / state.scale), 0, state.naturalHeight - 1);
  const x2 = clamp(Math.round(region.x2 / state.scale), 0, state.naturalWidth - 1);
  const y2 = clamp(Math.round(region.y2 / state.scale), 0, state.naturalHeight - 1);
  return {
    x1: Math.min(x1, x2),
    y1: Math.min(y1, y2),
    x2: Math.max(x1, x2),
    y2: Math.max(y1, y2),
    width: Math.max(1, Math.abs(x2 - x1) + 1),
    height: Math.max(1, Math.abs(y2 - y1) + 1),
  };
}

async function copyText(text) {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    const area = document.createElement("textarea");
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    document.body.removeChild(area);
  }
}
