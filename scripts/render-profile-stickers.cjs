// Hand-drawn sticker artwork for the signup cards. Run with Node after installing the API dependencies.
const sharp = require("../apps/api/node_modules/sharp");
const path = require("node:path");

const face = (x, y) => `<g transform="translate(${x},${y})">
<path d="M-8 -3v3M8 -3v3M-3 2q3 5 6 0" stroke="#522038" stroke-width="2.6" stroke-linecap="round" fill="none"/>
<path stroke="#ed7385" stroke-width="3" stroke-linecap="round" d="M-12 2h2M10 2h2"/></g>`;
const petals = Array.from(
  { length: 8 },
  (_, i) =>
    `<ellipse cx="44" cy="17" rx="9.5" ry="13" transform="rotate(${i * 45} 44 30)" fill="#ff829b"/>`,
).join("");
const art = {
  bloom:
    petals + '<circle cx="44" cy="30" r="15.5" fill="#ffdd80"/>' + face(44, 30),
  sun:
    '<path d="M44 2l7 8 11-2 1 11 9 6-6 9 3 10-11 2-6 10-9-5-11 4-5-10-11-4 4-10-4-10 11-3 5-10 8 3Z" fill="#ffad45"/><circle cx="44" cy="29" r="19" fill="#ffe07d"/>' +
    face(44, 29),
  star:
    '<path d="M39 6Q44 -1 49 6L56 18 71 21Q78 23 73 29L62 40 64 51Q65 59 57 56L44 49 30 56Q22 59 24 50L26 39 15 29Q10 23 18 21L32 18Z" fill="#bc97fb"/>' +
    face(44, 32),
  cloud:
    '<path d="M30 50C10 50 9 26 23 24C24 4 50 2 56 16Q74 13 74 29C87 41 73 51 62 50Z" fill="#fcfcff" stroke="#86b9df" stroke-width="2.5"/>' +
    face(45, 31),
  hearts:
    '<path d="M33 48Q0 19 17 11Q28 5 36 18Q49 4 56 17Q63 31 33 48" fill="#e64e73"/><path d="M53 54C8 26 42 7 53 24C70 7 95 29 53 54" fill="#ff96a7" stroke="#ffe1e8" stroke-width="2"/>' +
    face(54, 33),
  ring: '<circle cx="44" cy="36" r="17" fill="none" stroke="#ed9636" stroke-width="8"/><circle cx="44" cy="35" r="17" fill="none" stroke="#ffdf71" stroke-width="5"/><path d="M27 12 35 3H53L61 12 44 28Z" fill="#48bacb"/><path d="M27 12 35 3H53L61 12Z" fill="#abecff"/><path d="M37 12 44 3 51 12 44 28Z" fill="#eaffff"/>',
  date: '<path d="M16 17l33 9Q44 55 27 49T16 17" fill="#cf608b"/><path d="M26 21 49 3" stroke="#bb447b" stroke-width="4"/><path d="M16 24 47 33Q40 53 26 47T16 24" fill="#ff96a7"/><path d="M42 24 74 15Q80 46 64 49T42 24" fill="#ffa52c"/><path d="M46 29 73 22Q73 46 61 46T46 29" fill="#ffdd69"/><circle cx="59" cy="16" r="9" fill="#ffdc5a" stroke="#fff4c6" stroke-width="3"/>',
  chat:
    '<path d="M20 42Q-3 8 31 6C60 3 62 43 34 43L17 52Z" fill="#40b8a2"/><path d="M64 48Q87 14 54 13C25 10 23 50 50 50L67 56Z" fill="#8ee2ca" stroke="#f1fff9" stroke-width="2"/>' +
    face(54, 31),
  compass:
    '<circle cx="44" cy="30" r="25" fill="#9470d7"/><circle cx="44" cy="30" r="19" fill="#fff4ef"/><path d="M31 45 38 25 57 15 49 35Z" fill="#74a6ea"/><path d="M38 25 57 15 49 35Z" fill="#ff5a7c"/><circle cx="44" cy="30" r="3" fill="white"/>',
};
Promise.all(
  Object.entries(art).map(([id, content]) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="264" height="186" viewBox="0 0 88 62"><ellipse cx="44" cy="57" rx="20" ry="3" fill="#552a5220"/>${content}<path d="M10 7l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z M79 38l1 4 4 1-4 2-1 4-2-4-4-2 4-1Z" fill="#ee9a22"/></svg>`;
    return sharp(Buffer.from(svg))
      .png()
      .toFile(
        path.join(__dirname, "../apps/mobile/assets", "pick-" + id + ".png"),
      );
  }),
).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
