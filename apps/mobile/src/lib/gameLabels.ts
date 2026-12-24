import type { GameQuestionV2, GameDefinitionV2 } from "./gameV2";

// Presentation only. Published decks and custom cards keep their original text.
export function gameLabel(label: string, question?: GameQuestionV2) {
  if (!question || question.source === "custom" || question.creatorId)
    return label;
  return label.replace(/ \p{Extended_Pictographic}\uFE0F?$/u, "");
}
export function resultLabel(
  label: string,
  prompt: string,
  definition: GameDefinitionV2,
) {
  const questions = definition.questions.filter((q) => q.q === prompt);
  return questions.length === 1 ? gameLabel(label, questions[0]) : label;
}
export function revealLabel(
  title: string,
  mechanic: GameDefinitionV2["mechanic"],
) {
  return mechanic === "truths" || mechanic === "guess"
    ? title.replace(/ \p{Extended_Pictographic}\uFE0F?$/u, "")
    : title;
}
