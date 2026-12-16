// Offline pixel surface. Only a re-encoded JPEG enters, never a URL, token or user HTML.
const tools = [
  "Filters",
  "Adjust",
  "Crop",
  "Text",
  "Stickers",
  "Draw",
  "Blur",
] as const;
export type PhotoTool = (typeof tools)[number];

export function editorDocument(base64: string, initial: PhotoTool = "Filters") {
  return `<!doctype html>
<html lang="en">
  <meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'none';img-src data:;style-src 'unsafe-inline';script-src 'unsafe-inline'"
  />
  <style>
    * {
      box-sizing: border-box;
    }
    body {
      margin: 0;
      color: white;
      background: #141116;
      font: 14px system-ui;
      display: flex;
      flex-direction: column;
      gap: 10px;
      height: 100vh;
    }
    main {
      flex: 1;
      min-height: 0;
      display: flex;
      justify-content: center;
      align-items: center;
    }
    canvas {
      max-width: 100%;
      max-height: 100%;
      touch-action: none;
      border-radius: 15px;
    }
    nav,
    footer,
    section {
      display: flex;
      gap: 6px;
      align-items: center;
      overflow-x: auto;
      flex-shrink: 0;
      scrollbar-width: none;
      padding: 2px;
    }
    button,
    input,
    select {
      min-height: 42px;
      border: 0;
      border-radius: 24px;
      padding: 0 13px;
      background: #332c35;
      color: white;
      font: inherit;
      white-space: nowrap;
    }
    button {
      touch-action: manipulation;
    }
    button[aria-pressed="true"],
    #done {
      background: #f9d6e1;
      color: #61223a;
    }
    footer button {
      flex: 1;
      padding: 0 8px;
    }
    input[type="range"] {
      accent-color: #f2a5bd;
      min-width: 84px;
      flex: 1;
      padding: 0;
    }
    input[type="text"] {
      width: 125px;
    }
    label {
      white-space: nowrap;
    }
    #tools {
      min-height: 50px;
    }
    #hint {
      font-size: 12px;
      color: #dfcbd2;
      text-align: center;
    }
    button img {
      display: block;
      width: 48px;
      height: 42px;
      object-fit: cover;
      border-radius: 8px;
      margin: 4px auto;
    }
  </style>
  <main><canvas aria-label="Edit photo"></canvas></main>
  <div id="hint">Drag on the photo to move text or stickers</div>
  <section id="tools"></section>
  <nav id="menu"></nav>
  <footer>
    <button id="undo">Undo</button><button id="reset">Reset</button
    ><button id="compare">Hold original</button><button id="done">Done</button>
  </footer>
  <script>
    const el = (id) => document.getElementById(id),
      c = document.querySelector("canvas"),
      g = c.getContext("2d", { willReadFrequently: true }),
      img = new Image();
    const off = document.createElement("canvas"),
      ctx = off.getContext("2d", { willReadFrequently: true });
    let state,
      history = [],
      tool = ${JSON.stringify(tools.includes(initial) ? initial : "Filters")},
      gesture = null,
      tick = 0,
      colour = "#ffffff",
      adjust = "Brightness",
      previewOnly = false;
    const defaults = () => ({
      rotation: 0,
      flip: false,
      crop: [0, 0, 1, 1],
      angle: 0,
      filter: "Original",
      amount: 80,
      tone: {},
      layers: [],
    });
    const filters = {
      Original: "none",
      Glow: "sepia(.24) brightness(1.07) saturate(1.25)",
      Noir: "grayscale(1) contrast(1.2)",
      Dusk: "hue-rotate(-14deg) saturate(.8) contrast(1.15)",
      Film: "sepia(.44) contrast(.92)",
      Cool: "hue-rotate(16deg) saturate(1.3)",
    };
    const save = () => {
      history.push(JSON.stringify(state));
      if (history.length > 24) history.shift();
    };
    function render(original = false) {
      if (!img.naturalWidth) return;
      const s = original ? defaults() : state,
        [left, top, w, h] = s.crop;
      const W = Math.max(1, Math.round(img.width * w)),
        H = Math.max(1, Math.round(img.height * h));
      c.width = s.rotation % 2 ? H : W;
      c.height = s.rotation % 2 ? W : H;
      g.save();
      g.translate(c.width / 2, c.height / 2);
      g.rotate(((s.rotation * 90 + s.angle) * Math.PI) / 180);
      const rad = Math.abs((s.angle * Math.PI) / 180),
        scale = Math.cos(rad) + Math.sin(rad) * Math.max(W / H, H / W);
      g.scale(scale * (s.flip ? -1 : 1), scale);
      g.drawImage(img, img.width * left, img.height * top, W, H, -W / 2, -H / 2, W, H);
      g.restore();
      if (s.filter !== "Original") {
        off.width = c.width;
        off.height = c.height;
        ctx.filter = filters[s.filter];
        ctx.drawImage(c, 0, 0);
        g.globalAlpha = s.amount / 100;
        g.drawImage(off, 0, 0);
        g.globalAlpha = 1;
      }
      if (Object.keys(s.tone).length) {
        const pixels = g.getImageData(0, 0, c.width, c.height),
          d = pixels.data,
          a = s.tone,
          sharp = (a.Sharpness || 0) / 90,
          old = sharp ? d.slice() : d;
        for (let i = 0; i < d.length; i += 4) {
          const l = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114,
            p = l / 255;
          const exposure =
            (a.Brightness || 0) * 1.4 +
            (a.Highlights || 0) * p * p +
            (a.Shadows || 0) * (1 - p) * (1 - p);
          const v =
            ((a.Vignette || 0) / 100) *
            ((((i / 4) % c.width) / c.width - 0.5) ** 2 + (i / 4 / c.width / c.height - 0.5) ** 2) *
            1.8;
          for (let j = 0; j < 3; j++) {
            const k = i + j;
            const edge =
              sharp && i >= 4 * c.width && i < d.length - 4 * c.width
                ? sharp *
                  (4 * old[k] - old[k - 4] - old[k + 4] - old[k - 4 * c.width] - old[k + 4 * c.width])
                : 0;
            const t = (j === 1 ? -(a.Tint || 0) : (1 - j) * (a.Warmth || 0)) * 0.8;
            d[k] =
              ((l + (d[k] - l) * (1 + (a.Saturation || 0) / 100) - 128) * (1 + (a.Contrast || 0) / 100) +
                128 +
                t +
                exposure +
                edge) *
              (1 - v);
          }
        }
        g.putImageData(pixels, 0, 0);
      }
      for (const layer of s.layers) {
        g.save();
        if (layer.text) {
          g.fillStyle = layer.colour;
          g.font = "bold " + Math.max(10, c.width * layer.size) + "px sans-serif";
          g.textAlign = "center";
          g.shadowBlur = 6;
          g.shadowColor = "#000a";
          g.fillText(layer.text, layer.x * c.width, layer.y * c.height, c.width * 0.95);
        } else {
          const size = Math.max(3, c.width * (layer.blur ? 0.07 : 0.012));
          if (layer.blur) {
            off.width = c.width;
            off.height = c.height;
            ctx.filter = "blur(" + Math.max(6, size / 4) + "px)";
            ctx.drawImage(c, 0, 0);
            for (const [x, y] of layer.points) {
              g.save();
              g.beginPath();
              g.arc(x * c.width, y * c.height, size / 2, 0, 7);
              g.clip();
              g.drawImage(off, 0, 0);
              g.restore();
            }
          } else {
            g.lineWidth = size;
            g.strokeStyle = layer.colour;
            g.lineJoin = g.lineCap = "round";
            g.beginPath();
            for (const [x, y] of layer.points) g.lineTo(x * c.width, y * c.height);
            g.stroke();
          }
        }
        g.restore();
      }
    }
    function frame() {
      cancelAnimationFrame(tick);
      tick = requestAnimationFrame(() => render(previewOnly));
    }
    function button(parent, name, fn, active = false) {
      const b = document.createElement("button");
      b.textContent = name;
      b.onclick = fn;
      b.setAttribute("aria-pressed", String(active));
      parent.append(b);
      return b;
    }
    function controls() {
      const box = el("tools");
      box.replaceChildren();
      const menu = el("menu");
      menu.replaceChildren();
      for (const name of ${JSON.stringify(tools)})
        button(
          menu,
          name,
          () => {
            tool = name;
            controls();
          },
          tool === name,
        );
      const range = (name, value, min, max, fn) => {
        const l = document.createElement("label"),
          r = document.createElement("input");
        l.textContent = name + " " + value;
        r.type = "range";
        r.min = min;
        r.max = max;
        r.value = value;
        r.setAttribute("aria-label", name);
        r.onpointerdown = save;
        r.oninput = () => {
          fn(+r.value);
          l.textContent = name + " " + r.value;
          frame();
        };
        box.append(l, r);
      };
      const layer = (text, size) => {
        if (!text.trim()) return;
        save();
        state.layers.push({ text, colour, size, x: 0.5, y: 0.52 });
        frame();
      };
      el("hint").textContent =
        tool === "Crop"
          ? "Drag a rectangle on the photo to crop"
          : tool === "Blur"
            ? "Paint to soften details · Blur does not guarantee privacy"
            : tool === "Draw"
              ? "Draw directly on the photo"
              : "Drag text and stickers to move them";
      if (tool === "Filters") {
        if (state.filter !== "Original")
          range("Intensity", state.amount, 0, 100, (v) => (state.amount = v));
        for (const name in filters) {
          const b = button(
            box,
            name,
            () => {
              save();
              state.filter = name;
              controls();
              frame();
            },
            state.filter === name,
          );
          const thumb = new Image();
          thumb.src = img.src;
          thumb.style.filter = filters[name];
          b.prepend(thumb);
        }
      } else if (tool === "Adjust") {
        const sel = document.createElement("select");
        for (const name of [
          "Brightness",
          "Contrast",
          "Highlights",
          "Shadows",
          "Warmth",
          "Tint",
          "Saturation",
          "Sharpness",
          "Vignette",
        ])
          sel.add(new Option(name, name, false, name === adjust));
        sel.onchange = () => {
          adjust = sel.value;
          controls();
        };
        box.append(sel);
        range(
          "",
          state.tone[adjust] || 0,
          ["Sharpness", "Vignette"].includes(adjust) ? 0 : -100,
          100,
          (v) => (state.tone[adjust] = v),
        );
      } else if (tool === "Crop") {
        button(box, "Rotate", () => {
          save();
          state.rotation = (state.rotation + 1) % 4;
          frame();
        });
        button(box, "Flip", () => {
          save();
          state.flip = !state.flip;
          frame();
        });
        for (const [name, ratio] of [
          ["Full", img.width / img.height],
          ["1:1", 1],
          ["4:5", 0.8],
          ["9:16", 9 / 16],
        ]) {
          button(box, name, () => {
            save();
            const r = state.rotation % 2 ? 1 / ratio : ratio,
              w = Math.min(1, (img.height * r) / img.width),
              h = Math.min(1, img.width / r / img.height);
            state.crop = [(1 - w) / 2, (1 - h) / 2, w, h];
            frame();
          });
        }
        range("Straighten", state.angle, -20, 20, (v) => (state.angle = v));
      } else if (tool === "Stickers") {
        for (const emoji of ["❤️", "✨", "🌸", "🥰", "😅", "🔥", "🥹", "🫶", "🌙"])
          button(box, emoji, () => layer(emoji, 0.16));
      } else if (tool !== "Blur") {
        const pick = document.createElement("input");
        pick.type = "color";
        pick.value = colour;
        pick.oninput = () => (colour = pick.value);
        box.append(pick);
        if (tool === "Text") {
          const input = document.createElement("input");
          input.type = "text";
          input.maxLength = 60;
          input.placeholder = "Add text";
          box.append(input);
          button(box, "Add", () => {
            layer(input.value, 0.075);
            input.value = "";
          });
        }
      }
    }
    const point = (e) => {
      const r = c.getBoundingClientRect(),
        unit = (v) => Math.min(1, Math.max(0, v));
      return [unit((e.clientX - r.left) / r.width), unit((e.clientY - r.top) / r.height)];
    };
    c.onpointerdown = (e) => {
      const [x, y] = point(e);
      c.setPointerCapture(e.pointerId);
      if (tool === "Draw" || tool === "Blur") {
        save();
        const l = { points: [[x, y]], colour, blur: tool === "Blur" };
        state.layers.push(l);
        gesture = { line: l };
      } else if (tool === "Crop") {
        save();
        gesture = { x, y };
      } else {
        const match = state.layers
          .slice()
          .reverse()
          .find((l) => l.text && Math.abs(l.x - x) < 0.3 && Math.abs(l.y - y) < 0.15);
        if (match) {
          save();
          gesture = { move: match };
        }
      }
    };
    c.onpointermove = (e) => {
      if (!gesture) return;
      const [x, y] = point(e);
      if (gesture.line) {
        if (gesture.line.points.length < 1000) gesture.line.points.push([x, y]);
      } else if (gesture.move) Object.assign(gesture.move, { x, y });
      else {
        render();
        g.strokeStyle = "white";
        g.lineWidth = c.width / 240;
        g.strokeRect(
          gesture.x * c.width,
          gesture.y * c.height,
          (x - gesture.x) * c.width,
          (y - gesture.y) * c.height,
        );
        return;
      }
      frame();
    };
    c.onpointerup = (e) => {
      if (gesture && gesture.x !== undefined) {
        const inv = ([x, y]) => {
          for (let i = 0; i < state.rotation; i++) [x, y] = [y, 1 - x];
          return [state.flip ? 1 - x : x, y];
        };
        const [a, b] = inv([gesture.x, gesture.y]),
          [x, y] = inv(point(e)),
          [l, t, w, h] = state.crop;
        if (Math.abs(x - a) > 0.05 && Math.abs(y - b) > 0.05)
          state.crop = [
            l + w * Math.min(a, x),
            t + h * Math.min(b, y),
            w * Math.abs(x - a),
            h * Math.abs(y - b),
          ];
      }
      gesture = null;
      frame();
    };
    c.onpointercancel = () => {
      gesture = null;
      frame();
    };
    el("undo").onclick = () => {
      if (history.length) {
        state = JSON.parse(history.pop());
        controls();
        frame();
      }
    };
    el("reset").onclick = () => {
      save();
      state = defaults();
      controls();
      frame();
    };
    el("compare").onpointerdown = (e) => {
      e.target.setPointerCapture(e.pointerId);
      previewOnly = true;
      frame();
    };
    el("compare").onpointerup = el("compare").onpointercancel = () => {
      previewOnly = false;
      frame();
    };
    el("done").onclick = () => {
      if (!img.naturalWidth) return;
      render();
      const value = JSON.stringify({
        uri: c.toDataURL("image/jpeg", 0.92),
        width: c.width,
        height: c.height,
      });
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(value);
      else parent.postMessage(value, "*");
    };
    state = defaults();
    img.onload = () => {
      render();
      controls();
    };
    img.src = "data:image/jpeg;base64,${base64}";
  </script>
</html>
`;
}
