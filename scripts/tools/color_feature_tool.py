#!/usr/bin/env python3

import json
import math
import subprocess
import tkinter as tk
from dataclasses import dataclass
from datetime import datetime
from tkinter import filedialog, messagebox

try:
    from PIL import Image, ImageTk
except Exception as exc:
    raise SystemExit(
        "Pillow is required. Install with: pip install --break-system-packages pillow"
    ) from exc


@dataclass
class Region:
    x1: int
    y1: int
    x2: int
    y2: int

    @property
    def width(self):
        return self.x2 - self.x1 + 1

    @property
    def height(self):
        return self.y2 - self.y1 + 1


class ColorFeatureTool:
    SAMPLE_MIN_DISTANCE = 6

    def __init__(self, root: tk.Tk):
        self.root = root
        self.root.title("Color Feature Tool (Python)")
        self.root.geometry("1360x860")

        self.mode = "track"
        self.tracks = []
        self.current_track = None
        self.current_region_start = None
        self.region = None

        self.image_original = None
        self.image_display = None
        self.tk_image = None
        self.scale = 1.0

        self.threshold_var = tk.IntVar(value=16)
        self.status_var = tk.StringVar(value="No image loaded")

        self._build_ui()

    def _build_ui(self):
        top = tk.Frame(self.root)
        top.pack(side=tk.TOP, fill=tk.X, padx=8, pady=8)

        tk.Button(top, text="Load Image", command=self.load_image_file).pack(side=tk.LEFT, padx=4)
        tk.Button(top, text="Capture via ADB", command=self.capture_via_adb).pack(side=tk.LEFT, padx=4)
        tk.Button(top, text="Track Mode", command=lambda: self.set_mode("track")).pack(side=tk.LEFT, padx=4)
        tk.Button(top, text="Region Mode", command=lambda: self.set_mode("region")).pack(side=tk.LEFT, padx=4)
        tk.Button(top, text="Undo Track", command=self.undo_track).pack(side=tk.LEFT, padx=4)
        tk.Button(top, text="Clear Tracks", command=self.clear_tracks).pack(side=tk.LEFT, padx=4)
        tk.Button(top, text="Clear Region", command=self.clear_region).pack(side=tk.LEFT, padx=4)

        tk.Label(top, text="Threshold(0-255):").pack(side=tk.LEFT, padx=(12, 4))
        spin = tk.Spinbox(top, from_=0, to=255, textvariable=self.threshold_var, width=5, command=self.rebuild_outputs)
        spin.pack(side=tk.LEFT)
        self.threshold_var.trace_add("write", lambda *_: self.rebuild_outputs())

        body = tk.PanedWindow(self.root, orient=tk.HORIZONTAL, sashrelief=tk.RAISED)
        body.pack(fill=tk.BOTH, expand=True, padx=8, pady=(0, 8))

        left = tk.Frame(body)
        body.add(left, stretch="always")

        right = tk.Frame(body, width=420)
        body.add(right)

        self.canvas = tk.Canvas(left, bg="#f3efe8", cursor="cross")
        self.canvas.pack(fill=tk.BOTH, expand=True)
        self.canvas.bind("<Configure>", self._on_canvas_resize)
        self.canvas.bind("<ButtonPress-1>", self._on_mouse_down)
        self.canvas.bind("<B1-Motion>", self._on_mouse_move)
        self.canvas.bind("<ButtonRelease-1>", self._on_mouse_up)

        button_row = tk.Frame(right)
        button_row.pack(fill=tk.X, pady=(0, 6))
        tk.Button(button_row, text="Copy JSON", command=lambda: self.copy_text(self.json_text)).pack(side=tk.LEFT, padx=2)
        tk.Button(button_row, text="Copy AutoJs", command=lambda: self.copy_text(self.autojs_text)).pack(side=tk.LEFT, padx=2)
        tk.Button(button_row, text="Copy QMS Data", command=lambda: self.copy_text(self.qms_text)).pack(side=tk.LEFT, padx=2)
        tk.Button(button_row, text="Copy QMS Call", command=lambda: self.copy_text(self.qms_call_text)).pack(side=tk.LEFT, padx=2)

        save_row = tk.Frame(right)
        save_row.pack(fill=tk.X, pady=(0, 6))
        tk.Button(
            save_row,
            text="Save JSON",
            command=lambda: self.save_text(self.json_text, "color-feature", ".json"),
        ).pack(side=tk.LEFT, padx=2)
        tk.Button(
            save_row,
            text="Save AutoJs",
            command=lambda: self.save_text(self.autojs_text, "autojs-find-multi-colors", ".js"),
        ).pack(side=tk.LEFT, padx=2)
        tk.Button(
            save_row,
            text="Save QMS Data",
            command=lambda: self.save_text(self.qms_text, "qms-multi-color-data", ".txt"),
        ).pack(side=tk.LEFT, padx=2)
        tk.Button(
            save_row,
            text="Save QMS Call",
            command=lambda: self.save_text(self.qms_call_text, "qms-find-multi-color", ".txt"),
        ).pack(side=tk.LEFT, padx=2)

        self.meta_label = tk.Label(right, textvariable=self.status_var, justify=tk.LEFT, anchor="w", bg="#f7f3ed", relief=tk.GROOVE)
        self.meta_label.pack(fill=tk.X, pady=(0, 6))

        self.json_text = self._new_text(right, "JSON Feature")
        self.autojs_text = self._new_text(right, "AutoJs Snippet")
        self.qms_text = self._new_text(right, "QMS Data")
        self.qms_call_text = self._new_text(right, "QMS Call")

    def _new_text(self, parent, title):
        frame = tk.LabelFrame(parent, text=title)
        frame.pack(fill=tk.BOTH, expand=True, pady=3)
        txt = tk.Text(frame, height=8, wrap="none")
        txt.pack(fill=tk.BOTH, expand=True)
        return txt

    def set_mode(self, mode):
        self.mode = mode
        self.current_track = None
        self.current_region_start = None
        self._render_canvas()
        self.rebuild_outputs()

    def load_image_file(self):
        path = filedialog.askopenfilename(
            title="Select image",
            filetypes=[("Image files", "*.png *.jpg *.jpeg *.bmp *.webp"), ("All files", "*.*")],
        )
        if not path:
            return
        self._set_image(Image.open(path).convert("RGBA"))

    def capture_via_adb(self):
        try:
            result = subprocess.run(
                ["adb", "exec-out", "screencap", "-p"],
                check=True,
                capture_output=True,
                timeout=15,
            )
        except Exception as exc:
            messagebox.showerror("ADB Error", f"Failed to capture via adb: {exc}")
            return

        raw = result.stdout.replace(b"\r\n", b"\n")
        try:
            from io import BytesIO

            image = Image.open(BytesIO(raw)).convert("RGBA")
        except Exception as exc:
            messagebox.showerror("Image Error", f"Failed to parse screenshot bytes: {exc}")
            return

        self._set_image(image)

    def _set_image(self, image):
        self.image_original = image
        self.tracks = []
        self.region = None
        self.current_track = None
        self.current_region_start = None
        self._render_canvas()
        self.rebuild_outputs()

    def _on_canvas_resize(self, _event):
        self._render_canvas()
        self.rebuild_outputs()

    def _render_canvas(self):
        self.canvas.delete("all")
        if self.image_original is None:
            self.canvas.create_text(
                24,
                24,
                text="Load an image or use Capture via ADB, then draw tracks/region.",
                anchor="nw",
                fill="#6f604f",
            )
            return

        cw = max(1, self.canvas.winfo_width())
        ch = max(1, self.canvas.winfo_height())
        iw, ih = self.image_original.size
        self.scale = min(cw / iw, ch / ih, 1.0)
        dw = max(1, int(iw * self.scale))
        dh = max(1, int(ih * self.scale))

        self.image_display = self.image_original.resize((dw, dh), Image.Resampling.BILINEAR)
        self.tk_image = ImageTk.PhotoImage(self.image_display)
        self.canvas.create_image(0, 0, image=self.tk_image, anchor="nw")

        for idx, track in enumerate(self.tracks):
            color = "#d14a4a" if idx == 0 else "#2f7a92"
            self._draw_track(track, color)
        if self.current_track:
            self._draw_track(self.current_track, "#ef8b1f")

        if self.region:
            self._draw_region(self.region, "#2f7d32")
        if self.current_region_start and self.mode == "region":
            x, y = self._canvas_to_source(self.last_x, self.last_y)
            temp = self._normalize_region(self.current_region_start[0], self.current_region_start[1], x, y)
            self._draw_region(temp, "#ef8b1f")

    def _draw_track(self, track, color):
        if len(track) == 1:
            x, y = self._source_to_canvas(*track[0])
            self.canvas.create_oval(x - 2, y - 2, x + 2, y + 2, fill=color, outline=color)
            return
        points = []
        for sx, sy in track:
            x, y = self._source_to_canvas(sx, sy)
            points.extend([x, y])
        self.canvas.create_line(*points, fill=color, width=2, smooth=True)

    def _draw_region(self, region, color):
        x1, y1 = self._source_to_canvas(region.x1, region.y1)
        x2, y2 = self._source_to_canvas(region.x2, region.y2)
        self.canvas.create_rectangle(x1, y1, x2, y2, outline=color, width=2, dash=(7, 5))

    def _on_mouse_down(self, event):
        if self.image_original is None:
            return
        sx, sy = self._canvas_to_source(event.x, event.y)
        self.last_x, self.last_y = event.x, event.y
        if self.mode == "region":
            self.current_region_start = (sx, sy)
        else:
            self.current_track = [(sx, sy)]
        self._render_canvas()

    def _on_mouse_move(self, event):
        if self.image_original is None:
            return
        self.last_x, self.last_y = event.x, event.y
        sx, sy = self._canvas_to_source(event.x, event.y)
        if self.mode == "region":
            if self.current_region_start is not None:
                self._render_canvas()
            return
        if self.current_track is None:
            return
        lx, ly = self.current_track[-1]
        if math.hypot(sx - lx, sy - ly) >= self.SAMPLE_MIN_DISTANCE:
            self.current_track.append((sx, sy))
            self._render_canvas()

    def _on_mouse_up(self, event):
        if self.image_original is None:
            return
        sx, sy = self._canvas_to_source(event.x, event.y)
        if self.mode == "region" and self.current_region_start is not None:
            self.region = self._normalize_region(self.current_region_start[0], self.current_region_start[1], sx, sy)
            self.current_region_start = None
        elif self.current_track:
            self.tracks.append(self.current_track)
            self.current_track = None
        self._render_canvas()
        self.rebuild_outputs()

    def _normalize_region(self, x1, y1, x2, y2):
        nx1, ny1 = min(x1, x2), min(y1, y2)
        nx2, ny2 = max(x1, x2), max(y1, y2)
        return Region(nx1, ny1, nx2, ny2)

    def _source_to_canvas(self, sx, sy):
        return int(sx * self.scale), int(sy * self.scale)

    def _canvas_to_source(self, x, y):
        iw, ih = self.image_original.size
        sx = max(0, min(iw - 1, int(round(x / self.scale))))
        sy = max(0, min(ih - 1, int(round(y / self.scale))))
        return sx, sy

    def undo_track(self):
        if self.tracks:
            self.tracks.pop()
            self._render_canvas()
            self.rebuild_outputs()

    def clear_tracks(self):
        self.tracks = []
        self.current_track = None
        self._render_canvas()
        self.rebuild_outputs()

    def clear_region(self):
        self.region = None
        self.current_region_start = None
        self._render_canvas()
        self.rebuild_outputs()

    def rebuild_outputs(self):
        self._clear_text(self.json_text)
        self._clear_text(self.autojs_text)
        self._clear_text(self.qms_text)
        self._clear_text(self.qms_call_text)

        if self.image_original is None:
            self.status_var.set("No image loaded")
            return

        samples = self._collect_samples()
        iw, ih = self.image_original.size
        threshold = max(0, min(255, int(self.threshold_var.get() or 16)))
        self.threshold_var.set(threshold)

        if not samples:
            mode_name = "Region" if self.mode == "region" else "Track"
            self.status_var.set(
                f"Image: {iw} x {ih}\nMode: {mode_name}\nTracks: {len(self.tracks)}\nDraw tracks to sample pixels"
            )
            return

        anchor = samples[0]
        points = []
        for item in samples[1:]:
            points.append(
                {
                    "x": item["x"],
                    "y": item["y"],
                    "dx": item["x"] - anchor["x"],
                    "dy": item["y"] - anchor["y"],
                    "color": item["color"],
                    "rgba": item["rgba"],
                }
            )

        region = None
        if self.region:
            region = {
                "x1": self.region.x1,
                "y1": self.region.y1,
                "x2": self.region.x2,
                "y2": self.region.y2,
                "width": self.region.width,
                "height": self.region.height,
            }

        data = {
            "source": {"width": iw, "height": ih, "sampledAt": datetime.utcnow().isoformat() + "Z"},
            "mode": self.mode,
            "region": region,
            "tracks": len(self.tracks),
            "threshold": threshold,
            "anchor": anchor,
            "points": points,
        }

        self._set_text(self.json_text, json.dumps(data, indent=2, ensure_ascii=False))
        self._set_text(self.autojs_text, self._build_autojs(data))
        self._set_text(self.qms_text, self._build_qms_data(data))
        self._set_text(self.qms_call_text, self._build_qms_call(data))

        mode_name = "Region" if self.mode == "region" else "Track"
        region_msg = "None" if not region else f"({region['x1']},{region['y1']})-({region['x2']},{region['y2']})"
        self.status_var.set(
            f"Image: {iw} x {ih}\nMode: {mode_name}\nTracks: {len(self.tracks)}\nSamples: {len(samples)}\n"
            f"Region: {region_msg}\nAnchor: ({anchor['x']}, {anchor['y']}) {anchor['color']}"
        )

    def _collect_samples(self):
        seen = set()
        out = []
        for track in self.tracks:
            for x, y in track:
                key = (x, y)
                if key in seen:
                    continue
                seen.add(key)
                r, g, b, a = self.image_original.getpixel((x, y))
                out.append(
                    {
                        "x": x,
                        "y": y,
                        "color": self._rgb_hex(r, g, b),
                        "rgba": [r, g, b, a],
                    }
                )
        return out

    def _build_autojs(self, data):
        anchor = data["anchor"]
        path_rows = [f'  [{p["dx"]}, {p["dy"]}, "{p["color"]}"]' for p in data["points"]]
        path_text = "\n" + ",\n".join(path_rows) + "\n" if path_rows else ""
        if data["region"]:
            r = data["region"]
            region_text = f'[{r["x1"]}, {r["y1"]}, {r["width"]}, {r["height"]}]'
        else:
            region_text = "[Math.max(0, anchor.x - 200), Math.max(0, anchor.y - 200), 400, 400]"
        return "\n".join(
            [
                "// AutoJs findMultiColors snippet",
                f"const anchor = {{ x: {anchor['x']}, y: {anchor['y']} }};",
                f"const firstColor = \"{anchor['color']}\";",
                f"const path = [{path_text}];",
                f"const threshold = {data['threshold']};",
                f"const region = {region_text};",
                "const point = images.findMultiColors(img, firstColor, path, { threshold, region });",
                "log(point);",
            ]
        )

    def _build_qms_data(self, data):
        anchor = data["anchor"]
        sim = (255 - data["threshold"]) / 255.0
        first_color = anchor["color"].lstrip("#")
        offsets = ",".join(f"{p['dx']}|{p['dy']}|{p['color'].lstrip('#')}" for p in data["points"])
        return "\n".join(
            [
                "' QMS multi-color data",
                f"' Anchor: ({anchor['x']}, {anchor['y']})",
                f'Dim firstColor : firstColor = "{first_color}"',
                f'Dim offsetColor : offsetColor = "{offsets}"',
                f"Dim sim : sim = {sim:.2f}",
            ]
        )

    def _build_qms_call(self, data):
        sim = (255 - data["threshold"]) / 255.0
        anchor = data["anchor"]
        first_color = anchor["color"].lstrip("#")
        offsets = ",".join(f"{p['dx']}|{p['dy']}|{p['color'].lstrip('#')}" for p in data["points"])
        iw, ih = data["source"]["width"], data["source"]["height"]
        if data["region"]:
            r = data["region"]
            x1, y1, x2, y2 = r["x1"], r["y1"], r["x2"], r["y2"]
        else:
            x1, y1, x2, y2 = 0, 0, max(0, iw - 1), max(0, ih - 1)
        return "\n".join(
            [
                "' QMS FindMultiColor template",
                "Dim x, y, ret",
                f'Dim firstColor : firstColor = "{first_color}"',
                f'Dim offsetColor : offsetColor = "{offsets}"',
                f"Dim sim : sim = {sim:.2f}",
                f"ret = FindMultiColor({x1}, {y1}, {x2}, {y2}, firstColor, offsetColor, sim, x, y)",
                "If ret = 1 Then",
                '    TracePrint "FindMultiColor hit: (" & x & "," & y & ")"',
                "Else",
                '    TracePrint "FindMultiColor miss"',
                "End If",
            ]
        )

    @staticmethod
    def _rgb_hex(r, g, b):
        return f"#{r:02X}{g:02X}{b:02X}"

    @staticmethod
    def _clear_text(widget):
        widget.delete("1.0", tk.END)

    @staticmethod
    def _set_text(widget, text):
        widget.delete("1.0", tk.END)
        widget.insert("1.0", text)

    def copy_text(self, widget):
        text = widget.get("1.0", tk.END).strip()
        if not text:
            return
        self.root.clipboard_clear()
        self.root.clipboard_append(text)

    def save_text(self, widget, default_name, extension):
        text = widget.get("1.0", tk.END).strip()
        if not text:
            messagebox.showwarning("No Content", "Nothing to save in this panel yet.")
            return

        path = filedialog.asksaveasfilename(
            title="Save output",
            defaultextension=extension,
            initialfile=default_name + extension,
            filetypes=[("All files", "*.*")],
        )
        if not path:
            return

        try:
            with open(path, "w", encoding="utf-8") as f:
                f.write(text + "\n")
        except Exception as exc:
            messagebox.showerror("Save Error", f"Failed to save file: {exc}")
            return

        self.status_var.set(f"Saved: {path}")


def main():
    root = tk.Tk()
    ColorFeatureTool(root)
    root.mainloop()


if __name__ == "__main__":
    main()
