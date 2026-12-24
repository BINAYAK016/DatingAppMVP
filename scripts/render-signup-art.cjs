// Original vector layers for the native UI. Run node scripts/render-signup-art.cjs.
const sharp = require("../apps/api/node_modules/sharp");
const path = require("node:path");

function draw(name, w, h, art, density = 3) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * density}" height="${h * density}">${art}</svg>`;
  return sharp(Buffer.from(svg))
    .png()
    .toFile(path.join(__dirname, "../apps/mobile/assets", name + ".png"));
}

const peaks = `
<path fill="#fac0bc" d="M0 106L71 62 104 80 135 57 152 65 203 28 222 43 234 41 290 91 319 77 357 93 448 20 477 35 488 32 559 96 600 68 637 89 684 43 720 76V420H0Z"/>
<path fill="#ffebe2" d="M145 70L203 28 222 43 234 41 267 71 236 56 232 61 198 41 203 60 191 55 170 74 174 61Z M397 61L448 20 477 35 488 32 530 71 491 46 495 61 474 48 469 56 448 34 417 66 423 51Z"/>
<path fill="#ea94a5" d="M0 83L62 34 88 50 97 48 146 94 176 81 252 135 277 126 304 146 365 103 380 110 402 90 444 122 474 114 507 83 531 91 603 29 643 59 658 53 720 96V420H0Z"/>
<path fill="#ffe1d4" d="M4 80L62 34 88 50 97 48 135 83 99 61 91 68 78 55 60 55 42 75 45 60Z M552 73L603 29 643 59 658 53 698 81 664 69 649 71 634 64 639 78 603 44 594 61 588 55Z"/>
<path fill="#d87592" d="M0 144L50 138 127 89 146 109 164 116 194 146 215 136 305 182 393 170 465 139 498 152 543 132 573 137 669 81 720 118V420H0Z"/>
<path fill="#bf537f" d="M0 97Q53 124 94 155T208 188L260 215 407 244Q495 177 582 165L637 146 720 109V420H0Z"/>
<path fill="#a94970" d="M0 174Q65 172 146 217T341 267Q556 219 625 211L720 170V420H0Z"/>
`;
const heart = `
<defs>
 <radialGradient id="rose" cx=".39" cy=".2" r=".82">
   <stop stop-color="#ff909d"/><stop offset=".42" stop-color="#ff607f"/><stop offset=".83" stop-color="#ed3965"/><stop offset="1" stop-color="#be214d"/>
 </radialGradient>
 <linearGradient id="ruby" x2=".35" y2="1"><stop stop-color="#ff7e88"/><stop offset="1" stop-color="#ab2148"/></linearGradient>
 <radialGradient id="cheek"><stop stop-color="#ffb5ac"/><stop offset="1" stop-color="#ff8891" stop-opacity="0"/></radialGradient>
</defs>
<path fill="none" stroke="#b32853" stroke-width="6" stroke-linecap="round" d="M69 90l-4 21 M91 90l5 21"/>
<g fill="url(#ruby)" stroke="#b82950" stroke-width="1.6">
 <path d="M69 112Q68 102 57 104Q44 107 48 113Q52 118 67 115Q70 115 69 112Z"/>
 <path d="M92 112Q93 102 104 104Q117 107 113 113Q109 118 94 115Q91 115 92 112Z"/>
</g>
<path fill="url(#rose)" stroke="url(#ruby)" stroke-width="2" d="M80 104C69 104 23 70 23 40C23 5 59 -2 80 21C101 -2 137 5 137 40C137 70 91 104 80 104Z"/>
<path d="M34 31Q39 18 52 17" fill="none" stroke="#ffe3d6" stroke-linecap="round" stroke-width="6"/>
<circle cx="32" cy="40" r="2.8" fill="#ffdace"/>
<path fill="#ffb2b4" d="M94 17Q113 6 125 27Q110 18 94 17"/>
<ellipse cx="48" cy="61" rx="15" ry="10" fill="url(#cheek)"/><ellipse cx="112" cy="61" rx="15" ry="10" fill="url(#cheek)"/>
<g stroke="#ffdfd0" stroke-width="1.7" stroke-linecap="round"><path d="M46 60l-2 3m7-3-2 3M111 60l-2 3m7-3-2 3"/></g>
`;
const glove = `<defs><linearGradient id="silk" x2=".2" y2="1"><stop stop-color="#fffdfa"/><stop offset=".75" stop-color="#ffe9d3"/><stop offset="1" stop-color="#ffb59a"/></linearGradient></defs>
<path d="M10 31Q4 27 3 18Q2 12 6 12L9 15 8 8Q8 3 12 5L15 10Q13 2 18 2Q21 2 22 10Q25 4 28 9L28 19Q34 14 35 19Q36 25 26 32Q17 37 10 31" fill="url(#silk)" stroke="#c63956" stroke-width="1.7" stroke-linejoin="round"/>`;
const letter = `<rect x="1" y="1" width="70" height="46" rx="7" fill="#fff1cf" stroke="#bc4555" stroke-width="2"/>
<path d="M2 44L36 17 70 44" fill="#ffdfa9"/><path d="M2 6L31 29Q36 33 41 29L70 6" fill="#fffcf1" stroke="#f2ac82" stroke-width="2"/>
<path fill="#dc365c" d="M36 22C27 15 22 27 36 34C50 27 45 15 36 22"/>`;
Promise.all([
  draw("rose-peaks", 720, 420, peaks, 1.5),
  draw("heart-buddy", 160, 120, heart),
  draw("heart-glove", 38, 38, glove),
  draw("heart-letter", 72, 48, letter),
  draw(
    "paper-glow",
    300,
    300,
    `<defs><radialGradient id="light"><stop stop-color="#fffefd"/><stop offset=".4" stop-color="#fff8eb" stop-opacity=".85"/><stop offset="1" stop-color="#fff4e0" stop-opacity="0"/></radialGradient></defs><circle cx="150" cy="150" r="150" fill="url(#light)"/>`,
    1.5,
  ),
]).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
