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
    * { box-sizing:border-box; -webkit-tap-highlight-color:transparent }
    body { margin:0; color:white; background:#100e13; font:14px system-ui,sans-serif;
      height:100vh; height:100dvh; display:flex; flex-direction:column; overflow:hidden; user-select:none }
    main { flex:1; min-height:0; position:relative; overflow:hidden; border-radius:24px;
      display:grid; grid-template: minmax(0,1fr) / minmax(0,1fr); place-items:center; isolation:isolate; container-type:size }
    #backdrop { position:absolute; inset:-12%; width:124%; height:124%; object-fit:cover;
      filter:blur(30px) brightness(.38); z-index:-1; pointer-events:none }
    canvas { display:block; width:100%; height:auto; touch-action:none; max-width:100%; max-height:100% }
    main:after { content:""; position:absolute; inset:0; pointer-events:none;
      background:linear-gradient(#08050e85,transparent 22%,transparent 83%,#08050e65) }
    header,nav,#hint { position:absolute; z-index:1 }
    header { top:12px; inset-inline:12px; display:flex; gap:6px; pointer-events:none }
    header button { pointer-events:auto }
    button,select,input { color:inherit; font:inherit; border:0; background:#ffffff14;
      padding:0 12px; min-height:44px; border-radius:24px; flex-shrink:0; white-space:nowrap }
    button,select { cursor:pointer; touch-action:manipulation }
    button:active { transform:scale(.95) }
    button:disabled { opacity:.45; cursor:default }
    button:focus-visible,input:focus-visible,select:focus-visible { outline:2px solid #ffc1d3; outline-offset:-2px }
    .icon { width:44px; padding:0; display:grid; place-items:center; background:none }
    svg { width:23px; height:23px; pointer-events:none }
    header button.icon, nav, #hint { background:#211B20; border:1px solid #ffffff29 }
    #cancel { margin-right:auto }
    #done, #add, button[aria-pressed=true]:not(.look) { background:#ffe1ea; color:#51182d }
    nav { top:68px; right:12px; max-height:calc(100% - 80px); padding:4px; border-radius:28px;
      display:flex; flex-direction:column; align-items:flex-end; overflow:auto; scrollbar-width:none }
    nav button.icon { display:flex; align-items:center; justify-content:center; gap:12px }
    nav.expanded button { width:100%; padding:0 11px 0 16px; justify-content:flex-end; font-weight:500 }
    nav.expanded { border-radius:23px; background:#17141df2 }
    nav.expanded #more { border-top:1px solid #ffffff33; border-radius:0 }
    #hint { bottom:12px; left:50%; transform:translateX(-50%); max-width:86%; width:max-content;
      padding:7px 13px; border-radius:20px; font-size:12px; text-align:center; pointer-events:none }
    body.clean header, body.clean nav, body.clean #hint, #hint:empty,[hidden] { display:none!important }
    footer { flex:none; padding:8px 0 10px; display:flex; flex-direction:column; gap:4px; max-height:43%; overflow:auto }
    section, #sliders { display:flex; align-items:center; gap:6px; padding:2px 10px; flex:none;
      overflow-x:auto; scrollbar-width:none }
    section > :first-child { margin-left:auto } section > :last-child { margin-right:auto }
    #sliders:empty { display:none }
    label { font-size:12px; font-variant-numeric:tabular-nums; min-width:34px; text-align:center }
    input[type=range] { min-width:56px; flex:1; padding:0; accent-color:#ffb4ca; margin:0 }
    input[type=text] { min-width:80px; flex:1; padding:0 16px; font-size:16px; user-select:text }
    input::placeholder { color:#c4b9c4 }
    select { color-scheme:dark; background:#322b36; max-width:45% }
    .look { font-size:11px; background:transparent; padding:0; color:#e6dbe2 }
    .look img { display:block; width:56px; height:60px; border-radius:14px; object-fit:cover;
      margin:0 auto 4px; border:2px solid transparent; padding:2px }
    .look[aria-pressed=true] { color:#ffb4ca; font-weight:600 }
    .look[aria-pressed=true] img { border-color:#ffb4ca }
    .swatch { width:44px; height:44px; padding:7px; background-clip:content-box; border:2px solid transparent }
    button.swatch[aria-pressed=true] { background-clip:content-box; border-color:#ffc2d2 }
    input[type=color] { width:44px; padding:7px; border:0; background:conic-gradient(#ff7194,#ffdd78,#57d4b1,#70aeff,#c397ff,#ff7194); border-radius:50% }
    input[type=color]::-webkit-color-swatch-wrapper { padding:0 }
    input[type=color]::-webkit-color-swatch { border:2px solid white; border-radius:50% }
    @media(max-width:375px) { .swatch { width:44px; min-height:44px; padding:5px } #sliders { gap:4px; padding-inline:6px } }
    .sticker { font-size:30px; padding:0 5px; background:none }
    @media(max-height:440px) { #hint { display:none } .look img { height:40px } footer { padding-block:2px } }
    @media(prefers-reduced-motion:no-preference) { section > * { animation:enter .15s ease-out }
      @keyframes enter { from { opacity:.5; transform:translateY(4px) } } }
  @media(prefers-reduced-motion:reduce){ * { transition:none!important;animation:none!important;scroll-behavior:auto!important } }
</style>
  <main>
    <img id="backdrop" alt="" />
    <canvas aria-label="Edit photo"></canvas>
    <header>
      <button id="cancel"></button><button id="undo" disabled></button><button id="redo" disabled></button>
      <button id="compare"></button><button id="done"></button>
    </header>
    <nav id="menu" aria-label="Photo tools"></nav>
    <div id="hint"></div>
  </main>
  <footer><div id="sliders"></div><section id="tools"></section></footer>
  <script>
    const el = (id) => document.getElementById(id),
      c = document.querySelector("canvas"),
      g = c.getContext("2d", { willReadFrequently: true }),
      img = new Image();
    const off = document.createElement("canvas"),
      ctx = off.getContext("2d", { willReadFrequently: true });
    const paths = {
      "Cancel edits":"M6 6l12 12M18 6 6 18",
      Done:"M4 12l5 5L20 6",
      Undo:"M9 4 3 10l6 6M3 10h11a7 7 0 0 1 7 7v2",
      Redo:"M15 4l6 6-6 6M21 10H10a7 7 0 0 0-7 7v2",
      "Hold original":"M12 2v20M8 5H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3M16 5h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-3M16 9v6M18.5 9v6",
      Filters:"M12 2a5.5 5.5 0 1 0 .01 0M7.5 10a5.5 5.5 0 1 0 .01 0M16.5 10a5.5 5.5 0 1 0 .01 0",
      Adjust:"M3 6h5m4 0h9M3 12h11m4 0h3M3 18h4m4 0h10M8 4v4M18 10v4M7 16v4",
      Crop:"M6 2v15a1 1 0 0 0 1 1h15M2 6h15a1 1 0 0 1 1 1v15",
      Text:"M2 18 7 5l5 13M4 13h6M21 10v8m0-4a3.7 4 0 1 1-7.4 0 3.7 4 0 0 1 7.4 0",
      Stickers:"M4 7a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v7l-7 7H8a4 4 0 0 1-4-4ZM20 14h-4a3 3 0 0 0-3 3v4M9 9v.5M15 9v.5M8.5 13q1.5 2 4 1",
      Draw:"M4 16 16 4q2-2 4 0t0 4L8 20l-5 1ZM14 6l4 4m-14 6 4 4",
      Blur:"M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13ZM9 15q0 2 2 3",
      Rotate:"M4 10a8.3 8.3 0 1 1 1 7M4 4v6h6",
      Flip:"M12 2v20M8 5v14H2ZM16 5v14h6Z",
      Reset:"M4 10a8.3 8.3 0 1 1 1 7M4 4v6h6M12 8v4l3 2",
      "More tools":"M6 9l6 6 6-6", "Fewer tools":"M6 15l6-6 6 6",Add:"M12 19V5m-6 6 6-6 6 6",
    };
    function icon(b,name,label=false) {
      b.classList.add("icon");
      b.title=name;
      b.setAttribute("aria-label",name);
      b.textContent=label ? name : "";
      const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
      svg.setAttribute("viewBox","0 0 24 24");
      svg.setAttribute("aria-hidden","true");
      const line=document.createElementNS(svg.namespaceURI,"path");
      line.setAttribute("d",paths[name]);
      line.setAttribute("fill","none");
      line.setAttribute("stroke","currentColor");
      line.setAttribute("stroke-width","1.85");
      line.setAttribute("stroke-linecap","round");
      line.setAttribute("stroke-linejoin","round");
      svg.append(line);
      b.append(svg);
    }
    for(const [key,name] of Object.entries({cancel:"Cancel edits",undo:"Undo",redo:"Redo",compare:"Hold original",done:"Done"}))
      icon(el(key),name);
    const send = value => {
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(value);
      else parent.postMessage(value, "*");
    };
    el("cancel").onclick=()=>send("cancel");
    let expanded=false, draft="", brush=.012, softness=.07, textSize=.075;
    const future=[];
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
    const syncHistory = () => {
      el("undo").disabled=!history.length;
      el("redo").disabled=!future.length;
    };
    const save = () => {
      future.length=0;
      history.push(JSON.stringify(state));
      if (history.length > 24) history.shift();
      syncHistory();
    };
    // Keep one processed preview. Drag, ink and text only repaint overlays.
    const base = document.createElement("canvas");
    let baseKey = "";
    function render(original = false, exporting = false) {
      if (!img.naturalWidth) return;
      const s = original ? defaults() : state,
        [left, top, w, h] = s.crop;
      const W = Math.max(1, Math.round(img.width * w)),
        H = Math.max(1, Math.round(img.height * h));
      const ratio = exporting ? 1 : Math.min(1, 840 / Math.max(W, H));
      const width = Math.max(1, Math.round((s.rotation % 2 ? H : W)*ratio));
      const height = Math.max(1, Math.round((s.rotation % 2 ? W : H)*ratio));
      if(c.width !== width) c.width = width;
      if(c.height !== height) c.height = height;
      g.clearRect(0,0,width,height);
      const key = JSON.stringify([s.crop,s.rotation,s.angle,s.flip,s.filter,s.amount,s.tone,width,height]);
      if (!exporting && key === baseKey) {
        g.drawImage(base,0,0);
      } else {
      c.style.width = "min(100%, "+(100*c.width/c.height)+"cqh)";
      g.save();
      g.translate(c.width / 2, c.height / 2);
      g.rotate(((s.rotation * 90 + s.angle) * Math.PI) / 180);
      const rad = Math.abs((s.angle * Math.PI) / 180),
        scale = Math.cos(rad) + Math.sin(rad) * Math.max(W / H, H / W);
      g.scale(scale * ratio * (s.flip ? -1 : 1), scale * ratio);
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
      if(!exporting) {
        base.width = width;
        base.height = height;
        base.getContext("2d").drawImage(c,0,0);
        baseKey = key;
      }
      }
      const layers=!original&&draft.trim()
        ? [...s.layers,{text:draft,colour,size:textSize,x:.5,y:.52}] : s.layers;
      for (const layer of layers) {
        g.save();
        if (layer.text) {
          g.fillStyle = layer.colour;
          g.font = "bold " + Math.max(10, c.width * layer.size) + "px sans-serif";
          g.textAlign = "center";
          g.shadowBlur = 6;
          g.shadowColor = "#000a";
          g.fillText(layer.text, layer.x * c.width, layer.y * c.height, c.width * 0.95);
        } else {
          const size = Math.max(3, c.width * layer.size);
          if (layer.blur) {
            off.width = c.width;
            off.height = c.height;
            ctx.filter = "blur(" + Math.max(6, size / 4) + "px)";
            ctx.drawImage(c, 0, 0);
            g.beginPath();
            for (const [x, y] of layer.points) {
              g.moveTo(x*c.width+size/2, y*c.height);
              g.arc(x*c.width,y*c.height,size/2,0,Math.PI*2);
            }
            g.clip();
            g.drawImage(off,0,0);
          } else {
            g.lineWidth = size;
            g.strokeStyle = layer.colour;
            g.lineJoin = g.lineCap = "round";
            g.beginPath();
            for (const [x, y] of layer.points) g.lineTo(x * c.width, y * c.height);
            if (layer.points.length===1) g.lineTo(layer.points[0][0]*c.width+.01,layer.points[0][1]*c.height);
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
      const sliders=el("sliders");
      sliders.replaceChildren();
      const menu = el("menu");
      menu.replaceChildren();
      menu.classList.toggle("expanded",expanded);
      const mainTools=["Text","Stickers","Draw","Filters","Crop"];
      if (!mainTools.includes(tool)) mainTools.splice(3,1,tool);
      for (const name of expanded ? ${JSON.stringify(tools)} : mainTools) {
        const b=button(menu,name,()=>{
          tool=name; expanded=false; controls();
          if(tool==="Text") box.querySelector("input[type=text]").focus();
        },tool===name);
        icon(b,name,expanded);
      }
      if(expanded) icon(button(menu,"Reset",()=>{
        save(); state=defaults(); draft=""; expanded=false; controls(); frame();
      }),"Reset",true);
      const more=button(menu,"",()=>{ expanded=!expanded; controls(); });
      more.id="more";
      more.setAttribute("aria-expanded",String(expanded));
      icon(more,expanded?"Fewer tools":"More tools",expanded);
      const range = (name, value, min, max, fn) => {
        const l = document.createElement("label"),
          r = document.createElement("input");
        l.textContent = name + " " + value;
        r.type = "range";
        r.min = min;
        r.max = max;
        r.value = value;
        r.setAttribute("aria-label", name || adjust);
        if (["Intensity","Straighten",""].includes(name)) {
          r.onpointerdown = save;
          r.onkeydown = e => { if(e.key.startsWith("Arrow")) save(); };
        }
        r.oninput = () => {
          fn(+r.value);
          l.textContent = name + " " + r.value;
          frame();
        };
        sliders.append(l, r);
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
            : tool === "Text" || tool === "Stickers"
              ? "Drag to reposition"
              : "";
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
          b.className="look";
          const thumb = new Image();
          thumb.src = thumbnail; thumb.alt="";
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
        sliders.append(sel);
        range(
          "",
          state.tone[adjust] || 0,
          ["Sharpness", "Vignette"].includes(adjust) ? 0 : -100,
          100,
          (v) => (state.tone[adjust] = v),
        );
      } else if (tool === "Crop") {
        icon(button(box, "Rotate", () => {
          save();
          state.rotation = (state.rotation + 1) % 4;
          frame();
        }), "Rotate");
        icon(button(box, "Flip", () => {
          save();
          state.flip = !state.flip;
          frame();
        }), "Flip");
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
          button(box, emoji, () => layer(emoji, 0.16)).className="sticker";
      } else if (tool === "Blur") {
        range("Brush",Math.round(softness*100),2,18,v=>softness=v/100);
      } else {
        const text=tool==="Text";
        const pick=document.createElement("input");
        pick.type="color"; pick.value=colour;
        pick.setAttribute("aria-label","Custom colour");
        pick.oninput=()=>{
          colour=pick.value; frame();
          for(const b of box.querySelectorAll("button")) b.setAttribute("aria-pressed","false");
        };
        box.append(pick);
        if(text) {
          range("Size",Math.round(textSize*400),12,64,v=>textSize=v/400);
          const input=document.createElement("input");
          input.type="text"; input.maxLength=60; input.placeholder="Add text";
          input.value=draft;
          input.setAttribute("aria-label","Add text");
          input.oninput=()=>{draft=input.value; frame();};
          sliders.append(input);
          const add=button(sliders,"Add",()=>{
            if (!draft.trim()) return;
            layer(draft,textSize);
            input.value=draft="";
            input.blur();
          });
          add.id="add"; icon(add,"Add");
          input.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing) add.click()};
        } else range("Brush",Math.round(brush*1000),3,55,v=>brush=v/1000);
        for(const [name,value] of Object.entries({White:"#ffffff",Black:"#161319",Rose:"#ff668e",Gold:"#ffd056",Mint:"#51e6b0",Sky:"#65baff",Lilac:"#c6a0ff"})){
          const swatch=button(box,"",()=>{
            colour=value; frame();
            pick.value=colour;
            for (const b of box.querySelectorAll("button")) b.setAttribute("aria-pressed",String(b===swatch));
          },colour===value);
          swatch.setAttribute("aria-label",name); swatch.className="swatch";
          swatch.style.backgroundColor=value;
        }
      }
      if(tool==="Filters") box.querySelector('[aria-pressed=true]').scrollIntoView({block:"nearest",inline:"nearest"});
    }
    const point = (e) => {
      const r = c.getBoundingClientRect(),
        unit = (v) => Math.min(1, Math.max(0, v));
      return [unit((e.clientX - r.left) / r.width), unit((e.clientY - r.top) / r.height)];
    };
    c.onpointerdown = (e) => {
      if(expanded){expanded=false; controls(); return;}
      const [x, y] = point(e);
      c.setPointerCapture(e.pointerId);
      document.body.classList.add("clean");
      if (tool === "Draw" || tool === "Blur") {
        save();
        const l = { points: [[x, y]], size: tool === "Blur" ? softness : brush, colour, blur: tool === "Blur" };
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
      document.body.classList.remove("clean");
      gesture = null;
      frame();
    };
    c.onpointercancel = () => {
      document.body.classList.remove("clean");
      gesture = null;
      frame();
    };
    const restore=(from,to)=>{
      if (!from.length) return;
      to.push(JSON.stringify(state));
      state=JSON.parse(from.pop());
      syncHistory(); controls(); frame();
    };
    el("undo").onclick=()=>restore(history,future);
    el("redo").onclick=()=>restore(future,history);
    el("compare").onkeydown=e=>{if(e.key===" "||e.key==="Enter"){previewOnly=true;frame()}};
    el("compare").onkeyup=el("compare").onblur=()=>{previewOnly=false;frame()};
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
      cancelAnimationFrame(tick);
      render(false,true);
      const value = JSON.stringify({
        uri: c.toDataURL("image/jpeg", 0.92),
        width: c.width,
        height: c.height,
      });
      send(value);
    };
    let thumbnail;
    state = defaults();
    img.onload = () => {
      off.width=144; off.height=Math.max(1,Math.min(288,Math.round(144*img.height/img.width)));
      ctx.drawImage(img,0,0,off.width,off.height);
      thumbnail=off.toDataURL("image/jpeg",.85);
      el("backdrop").src=thumbnail;
      render();
      controls();
    };
    img.src = "data:image/jpeg;base64,${base64}";
  </script>
</html>
`;
}
