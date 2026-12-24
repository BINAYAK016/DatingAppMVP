// Original paper folds on a 120-unit grid. Regenerate with node scripts/render-game-folds.cjs.
const sharp = require("../apps/api/node_modules/sharp");
const fs = require("node:fs");
const path = require("node:path");
const out = path.resolve(__dirname, "../apps/mobile/assets/games");
fs.mkdirSync(out, { recursive: true });
const rose = ["#ffe0d8", "#ffb7b6", "#f68191", "#d74d6e", "#ac3155", "#762243"];
const gold = ["#fff2cb", "#ffdb90", "#ffb051", "#f87b46", "#c74835", "#873045"];
const plum = ["#f7def0", "#e6bfea", "#c082c7", "#985091", "#6e396d", "#48244d"];
const facet = (fill, points) =>
  '<polygon fill="' +
  fill +
  '" stroke="' +
  fill +
  '" stroke-width=".22" stroke-linejoin="round" points="' +
  points +
  '"/>';
const group = (transform, body) =>
  '<g transform="' + transform + '">' + body + "</g>";
const fold = (paper, panels) =>
  panels.map(([face, points]) => facet(paper[face], points)).join("");
const heart = (paper) =>
  fold(paper, [
    [3, "0,14 14,0 28,0 40,12 52,0 66,0 80,14 80,34 40,74 0,34"],
    [1, "0,14 14,0 28,0 40,12 22,27"],
    [0, "14,0 28,0 22,27"],
    [2, "28,0 40,12 22,27"],
    [2, "0,14 22,27 0,34"],
    [1, "0,34 22,27 40,74"],
    [3, "22,27 40,12 40,74"],
    [2, "40,12 53,0 66,0 80,14 59,27"],
    [1, "53,0 66,0 59,27"],
    [4, "59,27 80,14 80,34"],
    [3, "59,27 80,34 40,74"],
    [4, "40,12 59,27 40,74"],
    [5, "40,74 59,27 53,55"],
  ]);
const maskHalf = fold(plum, [
  [3, "60,47 42,33 20,30 4,21 10,64 33,88 47,85 60,95"],
  [1, "4,21 42,33 60,47 24,48"],
  [0, "4,21 24,48 10,64"],
  [2, "10,64 24,48 33,88"],
  [4, "24,48 60,47 49,62"],
  [5, "10,64 33,88 23,71"],
  [4, "33,88 47,85 60,71"],
  [2, "49,62 60,47 60,95"],
  [5, "25,51 45,57 50,66 34,65"],
  [0, "28,54 44,59 50,66 36,63"],
]);
const star = (paper) => {
  const points = Array.from({ length: 10 }, (_, i) => {
    const a = ((i - 2.5) * Math.PI) / 5,
      r = i % 2 ? 19 : 41;
    return [Math.cos(a) * r, Math.sin(a) * r].join(",");
  });
  return points
    .map((p, i) =>
      facet(
        paper[[2, 1, 3, 2, 4, 3, 2, 1, 3, 0][i]],
        "0,0 " + p + " " + points[(i + 1) % 10],
      ),
    )
    .join("");
};
const box = fold(rose, [
  [3, "15,39 59,18 105,39 103,87 60,108 17,87"],
  [2, "15,39 60,60 60,108 17,87"],
  [1, "15,39 60,60 17,87"],
  [4, "60,60 105,39 103,87"],
  [5, "60,60 103,87 60,108"],
  [0, "15,39 59,18 105,39 60,60"],
  [1, "15,39 59,18 60,60"],
]);
const planes = fold(rose, [
  [4, "5,49 66,74 71,112 49,96"],
  [1, "5,49 66,74 38,73"],
  [2, "5,49 38,73 49,96"],
  [5, "38,73 66,74 47,80"],
  [0, "47,80 66,74 71,112"],
  [3, "115,13 33,39 53,51 62,91"],
  [1, "115,13 33,39 53,51"],
  [4, "115,13 53,51 51,72"],
  [5, "51,72 70,60 61,49"],
  [2, "115,13 61,49 74,77"],
  [0, "61,49 74,77 51,72"],
]);
const pieces = {
  "this-or-that":
    group("translate(3 32) rotate(-14 29 29) scale(.78)", heart(rose)) +
    group(
      "translate(42 26) rotate(13 36 36) scale(.9)",
      heart(["#fff5df", "#ffdbcd", "#ffa899", "#fa797a", "#da4868", "#9d2546"]),
    ),
  "two-truths": group(
    "rotate(-8 60 60)",
    maskHalf +
      group("translate(120 0) scale(-1 1)", maskHalf) +
      fold(rose, [
        [2, "53,53 60,44 67,53 60,79"],
        [0, "53,53 60,44 60,79"],
      ]),
  ),
  "would-you-rather": planes,
  "compatibility-challenge":
    group("translate(78 39) rotate(16) scale(.75)", star(rose)) +
    group("translate(44 71) rotate(-14)", star(gold)),
  "rapid-fire": fold(gold, [
    [3, "53,9 99,9 70,47 100,47 24,114 47,65 17,65"],
    [0, "53,9 99,9 47,49"],
    [1, "53,9 47,49 17,65"],
    [4, "17,65 47,49 70,47 47,65"],
    [2, "47,49 99,9 70,47"],
    [1, "47,65 100,47 24,114"],
    [3, "24,114 100,47 57,75"],
    [2, "47,65 57,75 24,114"],
  ]),
  "guess-my-answer":
    box +
    fold(gold, [
      [3, "12,46 60,68 108,46 108,54 60,78 12,55"],
      [1, "12,46 60,68 60,78 12,55"],
      [2, "45,66 60,59 75,66 75,81 60,91 45,81"],
      [0, "45,66 60,59 60,91 45,81"],
    ]) +
    '<path fill="#772440" d="M58 74a5 5 0 1 1 4 0l2 7h-8Z"/>',
  "20-questions":
    box +
    fold(rose, [
      [2, "15,39 59,18 46,6 2,26"],
      [1, "59,18 105,39 118,26 72,6"],
      [0, "15,39 60,60 46,74 2,52"],
      [2, "60,60 105,39 118,52 73,74"],
    ]) +
    '<path d="M48 25Q49 13 62 13Q76 13 75 25C75 35 62 32 62 42M62 51v.1" stroke="#7d284d" stroke-width="8" fill="none" stroke-linecap="round"/>',
};
async function render() {
  for (const [name, shapes] of Object.entries(pieces)) {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="480" height="480">' +
      shapes +
      "</svg>";
    await sharp(Buffer.from(svg))
      .resize(384)
      .png()
      .toFile(path.join(out, name + ".png"));
  }
}
render().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
