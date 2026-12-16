// Folded paper pieces for the welcome animation, in the original 640 × 390
// mark's coordinate system. The other crane mirrors this one at runtime.
// Regenerate from the repo root with node scripts/render-welcome-crane.cjs.
const sharp = require("../apps/api/node_modules/sharp");
const path = require("node:path");

async function render(name, paths) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="390">
    <defs>
      <linearGradient id="paper" x2=".7" y2="1"><stop stop-color="#ffb5c1"/><stop offset="1" stop-color="#ffcad0"/></linearGradient>
      <linearGradient id="fold" x2="1" y2=".5"><stop stop-color="#ed8d96"/><stop offset="1" stop-color="#fdaab0"/></linearGradient>
    </defs>${paths.map(([fill, d]) => `<path fill="${fill}" d="${d}"/>`).join("")}
  </svg>`;
  await sharp(Buffer.from(svg))
    .png()
    .toFile(path.join(__dirname, "../apps/mobile/assets", `crane-${name}.png`));
}

Promise.all([
  render("body", [
    ["#fda5ac", "M4 190 L110 230 L142 295 Z"],
    ["#e48a94", "M92 224 L117 233 L142 295 Z"],
    [
      "url(#paper)",
      "M98 216 L177 248 L222 200 L256 147 L284 140 L313 181 L275 166 L243 275 L178 272 L142 295 Z",
    ],
    ["#ec959d", "M275 166 L279 150 L313 181 Z"],
    ["#df818d", "M279 150 L243 276 L232 270 Z"],
    ["#ffdae0", "M175 250 L215 219 L227 286 L178 272 Z"],
    ["#f898a3", "M178 272 L217 280 L319.8 383 Q228 325 178 272"],
    ["url(#paper)", "M215 282 L225 286 L243 274 Q294 322 319.8 383 Z"],
  ]),
  render("wing", [
    ["url(#paper)", "M52 55 L186 162 L222 204 L215 220 L175 251 L82 202 Z"],
    ["#ffdee3", "M52 55 L185 161 L175 251 Z"],
    ["#e88a96", "M185 161 L222 203 L214 219 Z"],
    ["#f8a2ac", "M82 202 L175 251 L101 231 Z"],
  ]),
  render("arch", [
    [
      "url(#paper)",
      "M106 99 C121 -23 287 -25 315 92 C282 11 173 35 172 111 L215 161 L222 204 Z",
    ],
    ["url(#fold)", "M106 99 Q110 70 127 46 L214 161 L222 204 Z"],
    ["#e98d97", "M106 99 L111 82 L186 162 Z"],
  ]),
]).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
