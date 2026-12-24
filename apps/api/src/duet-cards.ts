import { BadRequestException } from "@nestjs/common";
import { z } from "zod";
import { text } from "./validation";

export const packs = [
  "Icebreakers",
  "Funny",
  "Food & Travel",
  "Deeper",
] as const;
export type Pack = (typeof packs)[number];
// IDs are permanent within definition version 3. Append new cards, never reorder.
const prompts: Record<Pack, [string, string, string][]> = {
  Icebreakers: [
    [
      "We have an hour before sunset. Where to?",
      "A rooftop with a view",
      "A walk by the water",
    ],
    [
      "You get the aux cable. What goes on?",
      "An old favourite",
      "My latest obsession",
    ],
    ["How do you flirt?", "A very specific compliment", "A terrible pun"],
    ["Our first photo together?", "Photo booth strip", "A candid mid-laugh"],
    [
      "Pick a tiny Sunday tradition",
      "Crossword over coffee",
      "Walk to the bakery",
    ],
    ["A little green flag?", "Remembers my order", "Saves me a seat"],
    ["How should we break the ice?", "Trade a song", "Draw each other"],
    [
      "Two tickets just landed in your lap",
      "Outdoor cinema",
      "An intimate gig",
    ],
    [
      "Which text makes you smile?",
      "This made me think of you",
      "I planned something for us",
    ],
    ["Our first friendly rivalry?", "Pool hall", "Mini golf"],
  ],
  Funny: [
    ["Our sitcom needs a sidekick", "A judgmental cat", "A very nosy grandma"],
    [
      "Which curse could you live with?",
      "Hiccups when flirting",
      "Sneezes when lying",
    ],
    [
      "The karaoke machine broke. Now what?",
      "Air guitar battle",
      "Interpretive dance",
    ],
    [
      "Our first date goes viral for…",
      "Matching by accident",
      "Losing a race to a duck",
    ],
    [
      "A goose steals our picnic. Your move?",
      "Negotiate a truce",
      "Film the heist",
    ],
    ["Choose your entrance music", "A dramatic orchestra", "One tiny kazoo"],
    [
      "What should our pet be called?",
      "Professor Pickle",
      "Dumpling the Third",
    ],
    [
      "Which useless power wins?",
      "Know every dog’s name",
      "Always pick a ripe mango",
    ],
    ["We need a couples costume", "Wi-Fi and one bar", "Momo and achar"],
    [
      "Pick a laugh track for awkward silences",
      "Polite applause",
      "A distant goat",
    ],
  ],
  "Food & Travel": [
    ["Where do we chase the sunrise?", "Sarangkot", "Nagarkot"],
    [
      "Our night market strategy?",
      "Split six snacks",
      "Find the longest queue",
    ],
    ["Last momo on the plate?", "Split it perfectly", "Rock paper scissors"],
    ["One bag, two tickets. Pick the route", "Coastal train", "Mountain bus"],
    [
      "Which detour is worth missing a turn?",
      "A hidden waterfall",
      "A hillside tea shop",
    ],
    ["We open a tiny food truck", "Midnight noodles", "All-day waffles"],
    [
      "A surprise inside our picnic basket?",
      "Fresh strawberries",
      "Warm samosas",
    ],
    ["One class on holiday?", "Make fresh pasta", "Blend our own tea"],
    [
      "Pick our favourite kind of map",
      "Hand-drawn by a local",
      "A list of saved cafés",
    ],
    [
      "Where are we sleeping tonight?",
      "Treehouse in the mist",
      "Houseboat on a lake",
    ],
  ],
  Deeper: [
    [
      "After a hard day, what feels like care?",
      "Listen to me",
      "Take a task off my plate",
    ],
    [
      "Which takes more courage for you?",
      "Asking for help",
      "Saying how I feel",
    ],
    [
      "What would you save in a time capsule?",
      "A voice recording",
      "A handwritten letter",
    ],
    [
      "What makes a place feel like home?",
      "Familiar rituals",
      "People dropping by",
    ],
    [
      "A year from now, what do you hope for?",
      "A calmer life",
      "A bolder life",
    ],
    [
      "What helps after a misunderstanding?",
      "A little time to think",
      "Talking it through now",
    ],
    [
      "Which compliment would stay with you?",
      "I feel safe with you",
      "You make me brave",
    ],
    [
      "What do you wish people noticed more?",
      "The effort I put in",
      "The things I remember",
    ],
    [
      "Which kind of day would you live again?",
      "A big turning point",
      "An ordinary day with someone",
    ],
    [
      "What makes you feel closer?",
      "Trying something new together",
      "Sharing a comfortable silence",
    ],
  ],
};
export const packCards = packs.flatMap((pack, i) =>
  prompts[pack].map(([q, a, b], n) => ({
    id: "duet-" + i + "-" + n,
    game: "this-or-that",
    pack,
    source: "prebuilt" as const,
    creatorId: null,
    q,
    options: [
      { id: "0", label: a },
      { id: "1", label: b },
    ],
  })),
);

const unsafe = [
  /(?:https?|www|ftp|mailto|tel)\s*[:.]|@|(?:[\p{L}\d-]+\.)+[\p{L}]{2,}\b|\b(?:dot|\.)\s*(?:com|org|net|io|me|app|link|co|np|xyz)\b/iu,
  /\b(?:send|pay|transfer|wire|give|donate)\s+(?:(?:me|us)\s+)?(?:rs\.?\s*)?\p{N}|\b(?:dollars?|rupees?|bucks|bitcoin|bank transfer)\b/iu,
  /(?:\p{N}[\s()+.,/-]*){7}|(?:\b(?:zero|one|two|three|four|five|six|seven|eight|nine)\b\W*){7}/iu,
  /[$€£₹]|\b(?:cash|paypal|venmo|esewa|khalti|upi|bank account|gift cards?|crypto|npr|usd|loan|lend|borrow|wire|money|pay me|send funds|transfer funds|paisa|पैसा)\b|पैसा|रुपैयाँ/iu,
  /\b(?:nudes?|naked|porn\w*|sext?\w*|sexual\w*|blowjobs?|dicks?|puss(?:y|ies)|boobs?|hook\s*up|onlyfans|horny|penis|vagina|orgasm\w*|fuck\w*|bitch\w*|cunt\w*|asshole\w*|slut\w*|rape\w*|idiot\w*|loser\w*|stupid|kys|kill yourself|kill you|hate you|nigg\w*|randi|muji|chikne)\b|मुजी|रन्डी|चिक्ने|यौन/iu,
];
export function parseCustomCard(input: unknown) {
  const data = z
    .object({ questionId: text(60), q: text(80), a: text(32), b: text(32) })
    .strict()
    .parse(input);
  const fields = [data.q, data.a, data.b].map((s) =>
    s
      .normalize("NFKC")
      .replace(/[\p{Cf}\p{Cc}]/gu, "")
      .trim(),
  );
  const joined = fields.join(" ").toLowerCase();
  const compact = joined
    .replace(
      /[013457@$]/g,
      (c) =>
        ({
          "0": "o",
          "1": "i",
          "3": "e",
          "4": "a",
          "5": "s",
          "7": "t",
          "@": "a",
          $: "s",
        })[c]!,
    )
    .replace(/[^\p{L}]/gu, "");
  if (
    fields.some((s) => !s) ||
    fields[1].toLowerCase() === fields[2].toLowerCase() ||
    fields[0].length > 80 ||
    fields.slice(1).some((s) => s.length > 32)
  )
    throw new BadRequestException(
      "Write a short question and two different choices.",
    );
  if (
    unsafe.some((pattern) => pattern.test(joined)) ||
    /(sendnude|porn|fuck|bitch|asshole|killurself|killyourself|sendmoney|cashapp|paypal|sexting|blowjob|onlyfans|sendmefunds)/.test(
      compact,
    )
  )
    throw new BadRequestException(
      "Keep cards kind and safe. Leave out sexual content, contact details, links and money requests.",
    );
  return {
    questionId: data.questionId,
    q: fields[0],
    a: fields[1],
    b: fields[2],
  };
}
