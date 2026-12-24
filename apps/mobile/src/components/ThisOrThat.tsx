import { gameLabel, resultLabel } from "../lib/gameLabels";
import React, { useEffect, useState } from "react";
import {
  Text,
  View,
  TextInput,
  StyleSheet,
  Pressable,
  useWindowDimensions,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useTheme } from "../theme";
import type { Person } from "../lib/types";
import type { GameSessionV2, GameQuestionV2 } from "../lib/gameV2";
import type { useGameSessionV2 } from "../lib/useGameSessionV2";
import { useReducedMotion } from "../lib/useReducedMotion";
import { Avatar, Button, Icon, IconButton, Page } from "./ui";
import { Twins, Pop, GamePress, GameArt } from "./GamePieces";

type Props = {
  game: ReturnType<typeof useGameSessionV2>;
  session: GameSessionV2;
  me: Person;
  peer?: Person;
  backToChat: (text?: string) => void;
  playAgain: () => void;
};
const berry = "#782741";
const cream = "#FFFBF4";
const tones = [
  { colors: ["#FFE1DF", "#FFB7BD"] as const, ink: "#842945", shade: "#E98D99" },
  { colors: ["#E8E3FF", "#C7BCF4"] as const, ink: "#533E83", shade: "#A897DC" },
];
function Letter({ side }: { side: number }) {
  const tint = tones[side];
  return (
    <View
      style={[
        css.letter,
        {
          backgroundColor: cream,
          transform: [{ rotate: side ? "9deg" : "-9deg" }],
        },
      ]}
    >
      <Text style={{ fontSize: 21, color: tint.ink, fontWeight: "900" }}>
        {side ? "B" : "A"}
      </Text>
    </View>
  );
}
function CardEditor({
  number,
  disabled,
  save,
  close,
}: {
  number: number;
  disabled: boolean;
  save: (q: string, a: string, b: string) => void;
  close: () => void;
}) {
  const [q, setQ] = useState(""),
    [a, setA] = useState(""),
    [b, setB] = useState("");
  const { s } = useTheme();
  return (
    <Pop>
      <View style={{ gap: 18 }}>
        <Text style={[s.h2, css.center]}>Make round {number} yours</Text>
        <View
          style={[
            css.editor,
            { backgroundColor: cream, borderColor: "#F3C8CC", borderWidth: 2 },
          ]}
        >
          <Text style={[css.kicker, { color: berry }]}>MADE BY YOU</Text>
          <TextInput
            accessibilityLabel="Your question"
            multiline
            maxLength={80}
            value={q}
            onChangeText={setQ}
            placeholder="What would you ask?"
            placeholderTextColor="#926D78"
            style={[css.title, { color: berry, paddingVertical: 8 }]}
            editable={!disabled}
          />
          <Text style={{ textAlign: "center", color: "#765360", fontSize: 12 }}>
            {q.length}/80
          </Text>
          <View style={css.row}>
            {[a, b].map((value, i) => (
              <View
                key={i}
                style={[css.preview, { backgroundColor: tones[i].colors[0] }]}
              >
                <Letter side={i} />
                <TextInput
                  accessibilityLabel={i ? "Choice B" : "Choice A"}
                  multiline
                  placeholder={i ? "That…" : "This…"}
                  placeholderTextColor={tones[i].ink}
                  maxLength={32}
                  style={[
                    css.choiceText,
                    { width: "100%", color: tones[i].ink, fontSize: 17 },
                  ]}
                  value={value}
                  onChangeText={i ? setB : setA}
                  editable={!disabled}
                />
              </View>
            ))}
          </View>
        </View>
        <Text style={[s.small, css.center]}>
          One swap each. Keep it kind and leave out contact details.
        </Text>
        <Button
          title="Add it to the deck"
          disabled={
            disabled ||
            !q.trim() ||
            !a.trim() ||
            !b.trim() ||
            a.trim().toLowerCase() === b.trim().toLowerCase()
          }
          onPress={() => save(q, a, b)}
        />
        <Button
          title="Keep the original"
          disabled={disabled}
          secondary
          onPress={close}
        />
      </View>
    </Pop>
  );
}

function Result({
  session,
  backToChat,
  playAgain,
}: Pick<Props, "session" | "backToChat" | "playAgain">) {
  const { s, C } = useTheme();
  const { agree, different } = session.results!;
  const highlight = agree.length
    ? "You both chose " +
      resultLabel(agree[0].choice, agree[0].question, session.definition)
    : different.length
      ? resultLabel(
          different[0].you,
          different[0].question,
          session.definition,
        ) +
        " meets " +
        resultLabel(
          different[0].partner,
          different[0].question,
          session.definition,
        )
      : "You left a little mystery.";
  const [line, setLine] = useState(
    agree.length
      ? "We both picked " +
          resultLabel(agree[0].choice, agree[0].question, session.definition) +
          "! What made you choose it?"
      : different.length
        ? "Tell me the story behind your pick of " +
          resultLabel(
            different[0].partner,
            different[0].question,
            session.definition,
          ) +
          "?"
        : "What should we put on our next card?",
  );
  return (
    <Pop>
      <View style={{ gap: 16 }}>
        <LinearGradient colors={["#953B58", "#641E3D"]} style={css.editor}>
          <View style={css.row}>
            <GameArt kind={session.kind} size={72} />
          </View>
          <Text style={[css.kicker, { color: "#FFD7D8" }]}>THAT’S A WRAP</Text>
          <Text style={[css.title, { color: cream }]}>
            {agree.length
              ? agree.length +
                (agree.length === 1 ? " shared pick" : " shared picks")
              : "Two originals"}
          </Text>
          <Text
            style={[css.center, { color: cream, fontSize: 18, lineHeight: 25 }]}
          >
            {highlight}
          </Text>
        </LinearGradient>
        <View
          style={{
            padding: 16,
            borderRadius: 24,
            borderBottomLeftRadius: 5,
            backgroundColor: C.blush,
          }}
        >
          <Text style={s.small}>
            Conversation starter · edit before sharing
          </Text>
          <TextInput
            accessibilityLabel="Chat opener"
            value={line}
            maxLength={240}
            onChangeText={setLine}
            multiline
            style={[
              s.body,
              { paddingVertical: 8, minHeight: 62, color: C.ink },
            ]}
          />
        </View>
        <Button
          title="Take it to chat"
          onPress={() => backToChat(line.trim())}
          disabled={!line.trim()}
        />
        <Button title="Play again" secondary onPress={playAgain} />
      </View>
    </Pop>
  );
}
function Landing({ person, label }: { person?: Person; label: string }) {
  return (
    <Pop drop>
      <View style={{ alignItems: "center", gap: 3 }}>
        {person ? (
          <Avatar person={person} size={34} />
        ) : (
          <Icon name="person-circle" size={34} color={berry} />
        )}
        <Text
          numberOfLines={1}
          style={{
            fontSize: 12,
            color: "#41223D",
            fontWeight: "700",
            maxWidth: 68,
          }}
        >
          {label}
        </Text>
      </View>
    </Pop>
  );
}

export function ThisOrThat({
  game,
  session,
  me,
  peer,
  backToChat,
  playAgain,
}: Props) {
  const { s, C } = useTheme();
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const { view, definition } = session;
  const other = me.id === session.host ? session.guest : session.host;
  const name = peer?.name || "Your match";
  const [seen, setSeen] = useState<string[]>([]);
  const [editor, setEditor] = useState("");
  const [cancel, setCancel] = useState(false);
  const [popping, setPopping] = useState<{
    card: GameQuestionV2;
    choice: string;
  } | null>(null);
  useEffect(() => {
    if (!popping) return;
    const timer = setTimeout(() => setPopping(null), 380);
    return () => clearTimeout(timer);
  }, [popping]);
  const disabled = game.busy || !!game.pending || !!popping;
  const reveal = view.picks?.find((p) => !seen.includes(p.id));
  const shown =
    popping?.card ??
    (reveal
      ? definition.questions.find((q) => q.id === reveal.id)
      : view.question);
  const landed = popping ? undefined : reveal;
  const index = definition.questions.findIndex((q) => q.id === shown?.id);
  const editSlot = definition.questions.findIndex(
    (q) => q.id === editor && q.id === view.swapId,
  );
  const safety = (cardId?: string) =>
    router.push({
      pathname: "/safety",
      params: {
        target: other,
        context: "game",
        gameId: session.id,
        ...(cardId ? { cardId } : {}),
      },
    });
  const invited = session.state === "invited" && !view.playAhead;
  const skip = landed?.mine === "skip";
  const shared = landed && landed.mine === landed.theirs;
  const maker = shown?.creatorId === me.id ? me.name : name;
  const pack = definition.questions[0]?.pack || "Classic";
  return (
    <Page padding={16}>
      <View
        style={{ maxWidth: 520, width: "100%", alignSelf: "center", gap: 16 }}
      >
        <View style={[css.row, { justifyContent: "space-between" }]}>
          <IconButton
            name="chevron-back"
            label="Back to conversation"
            onPress={() => backToChat()}
          />
          <Twins me={me} peer={peer} />
          <IconButton
            name="shield-checkmark-outline"
            label="Report or block"
            onPress={() => safety()}
          />
        </View>
        <Text style={[css.kicker, { color: C.brandTextOnTint }]}>
          THIS OR THAT · {pack.toUpperCase()}
        </Text>
        {!!game.error && (
          <View style={{ gap: 6 }} accessibilityLiveRegion="polite">
            <Text style={[s.small, css.center]}>{game.error}</Text>
            <Button
              compact
              secondary
              disabled={game.busy}
              title={game.pending ? "Retry last action" : "Refresh game"}
              onPress={game.pending ? game.retry : () => void game.reload()}
            />
          </View>
        )}
        {cancel ? (
          <View style={{ gap: 12 }}>
            <Text style={[s.h2, css.center]}>
              End this game for both of you?
            </Text>
            <Button
              title="End game"
              disabled={disabled}
              onPress={() => void game.act("cancel")}
            />
            <Button
              title="Keep playing"
              secondary
              onPress={() => setCancel(false)}
            />
          </View>
        ) : invited ? (
          <Pop>
            <View style={[css.editor, { backgroundColor: C.blush }]}>
              <View style={css.row}>
                <GameArt kind="this-or-that" />
              </View>
              <Text style={[css.title, { color: C.ink }]}>
                {session.guest === me.id
                  ? name + " wants to play"
                  : "Invite sent to " + name}
              </Text>
              <Text style={[s.body, css.center]}>
                Five rounds. Two choices. Your picks stay secret until you both
                answer each card.
              </Text>
              {session.guest === me.id ? (
                <>
                  <Button
                    title="Let’s play"
                    disabled={disabled}
                    onPress={() => void game.act("accept")}
                  />
                  <Button
                    title="Maybe later"
                    disabled={disabled}
                    secondary
                    onPress={() => void game.act("decline")}
                  />
                </>
              ) : (
                <Button title="Back to chat" onPress={() => backToChat()} />
              )}
            </View>
          </Pop>
        ) : editor && editSlot >= 0 ? (
          <CardEditor
            number={editSlot + 1}
            disabled={disabled}
            close={() => setEditor("")}
            save={(q, a, b) =>
              void game.act("swap-card", { questionId: editor, q, a, b })
            }
          />
        ) : shown ? (
          <View style={{ gap: 16 }}>
            <View style={css.row}>
              {definition.questions.map((q, i) => (
                <View
                  key={q.id}
                  style={[
                    css.token,
                    {
                      backgroundColor:
                        i === index
                          ? C.primary
                          : seen.includes(q.id) || view.myChoices?.[q.id]
                            ? C.blush
                            : C.surfaceSubtle,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: i === index ? "white" : C.brandTextOnTint,
                      fontWeight: "700",
                    }}
                  >
                    {i + 1}
                  </Text>
                </View>
              ))}
            </View>
            <Pop key={shown.id + (landed ? "land" : "play")}>
              <View style={{ gap: 16 }}>
                <Text
                  style={[css.title, { color: C.ink }]}
                  accessibilityRole="header"
                >
                  {shown.q}
                </Text>
                <Text
                  accessibilityLiveRegion="polite"
                  style={[s.small, css.center]}
                >
                  {landed
                    ? skip
                      ? "Round skipped · picks stay private"
                      : shared
                        ? "Same pick!"
                        : "Different picks"
                    : view.playAhead && index === 0
                      ? "Invite sent · Pick now. They can play later."
                      : "Tap a card to lock in your pick"}
                </Text>
                <View style={[css.row, { gap: 12, paddingVertical: 6 }]}>
                  {shown.options.map((opt, i) => {
                    const tint = tones[i];
                    const picked = popping?.choice === opt.id;
                    const mine = landed?.mine === opt.id,
                      theirs = landed?.theirs === opt.id;
                    return (
                      <GamePress
                        grow
                        key={opt.id}
                        disabled={disabled || !!landed}
                        selected={picked || mine}
                        label={
                          gameLabel(opt.label, shown) +
                          (mine ? ", you" : "") +
                          (theirs ? ", " + name : "")
                        }
                        onPress={() => {
                          if (!reduced)
                            setPopping({ card: shown, choice: opt.id });
                          void game.act("choice", {
                            questionId: shown.id,
                            choiceId: opt.id,
                          });
                        }}
                      >
                        <LinearGradient
                          colors={tint.colors}
                          style={[
                            css.face,
                            {
                              minHeight: Math.max(
                                200,
                                Math.min(height * 0.35, 315),
                              ),
                              borderBottomColor: tint.shade,
                              transform: [
                                {
                                  rotate: reduced
                                    ? "0deg"
                                    : i
                                      ? "2deg"
                                      : "-2deg",
                                },
                                { scale: picked ? 1.05 : 1 },
                              ],
                              opacity: popping && !picked ? 0.64 : 1,
                            },
                          ]}
                        >
                          <Letter side={i} />
                          <Text
                            style={[
                              css.choiceText,
                              {
                                color: tint.ink,
                                fontSize: width < 375 ? 16 : 20,
                              },
                            ]}
                          >
                            {gameLabel(opt.label, shown)}
                          </Text>
                          <View
                            style={[
                              css.row,
                              { minHeight: 53, flexWrap: "wrap", gap: 4 },
                            ]}
                          >
                            {mine && <Landing person={me} label="You" />}
                            {theirs && <Landing person={peer} label={name} />}
                            {!mine && !theirs && (
                              <Icon
                                name={
                                  picked
                                    ? "checkmark-circle"
                                    : i
                                      ? "moon"
                                      : "sunny"
                                }
                                size={32}
                                color={tint.ink}
                              />
                            )}
                          </View>
                        </LinearGradient>
                      </GamePress>
                    );
                  })}
                  {!landed && (
                    <View pointerEvents="none" style={css.or}>
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: "900",
                          color: cream,
                        }}
                      >
                        OR
                      </Text>
                    </View>
                  )}
                </View>
                {shown.creatorId && (
                  <View style={css.row}>
                    <Text style={s.small}>Made by {maker}</Text>
                    {shown.creatorId !== me.id && (
                      <IconButton
                        name="flag-outline"
                        label="Report this card"
                        onPress={() => safety(shown.id)}
                      />
                    )}
                  </View>
                )}
                {landed ? (
                  <Button
                    title={
                      session.complete &&
                      view.picks?.every(
                        (p) => p.id === landed.id || seen.includes(p.id),
                      )
                        ? "See our result"
                        : "Continue"
                    }
                    onPress={() => setSeen((prev) => [...prev, landed.id])}
                  />
                ) : (
                  <View style={[css.row, { flexWrap: "wrap" }]}>
                    {!!view.swapId && (
                      <Button
                        compact
                        secondary
                        title="Make a card"
                        icon="create-outline"
                        disabled={disabled}
                        onPress={() => setEditor(view.swapId!)}
                      />
                    )}
                    <Button
                      compact
                      secondary
                      title="Skip"
                      icon="play-skip-forward-outline"
                      disabled={disabled}
                      onPress={() =>
                        void game.act("skip", { questionId: shown.id })
                      }
                    />
                  </View>
                )}
              </View>
            </Pop>
          </View>
        ) : session.complete && session.results ? (
          <Result
            session={session}
            backToChat={backToChat}
            playAgain={playAgain}
          />
        ) : (
          <Pop>
            <View style={[css.editor, { backgroundColor: C.peach }]}>
              <View style={css.row}>
                <GameArt kind="this-or-that" />
              </View>
              <Text style={[css.title, { color: C.ink }]}>
                Your picks are in
              </Text>
              <Text style={[s.body, css.center]}>
                Come back for the reveal when {name} has played.
              </Text>
              <Button title="Back to chat" onPress={() => backToChat()} />
            </View>
          </Pop>
        )}
        {!cancel && !session.complete && editSlot < 0 && (
          <Pressable
            accessibilityRole="button"
            disabled={disabled}
            style={{ padding: 14 }}
            onPress={() => setCancel(true)}
          >
            <Text style={[s.small, css.center]}>Cancel game</Text>
          </Pressable>
        )}
      </View>
    </Page>
  );
}
const css = StyleSheet.create({
  center: { textAlign: "center" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
  },
  editor: { borderRadius: 30, padding: 20, gap: 16 },
  preview: {
    flex: 1,
    paddingVertical: 18,
    paddingHorizontal: 8,
    borderRadius: 20,
    alignItems: "center",
    gap: 8,
  },
  kicker: {
    textAlign: "center",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1.4,
  },
  title: {
    textAlign: "center",
    fontSize: 27,
    lineHeight: 33,
    letterSpacing: -0.8,
    fontWeight: "800",
  },
  choiceText: {
    fontWeight: "800",
    textAlign: "center",
    letterSpacing: -0.45,
    lineHeight: 26,
  },
  letter: {
    width: 43,
    height: 43,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  token: {
    width: 31,
    height: 31,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  face: {
    borderRadius: 26,
    paddingVertical: 22,
    paddingHorizontal: 13,
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
    borderBottomWidth: 6,
  },
  or: {
    position: "absolute",
    width: 40,
    height: 40,
    borderRadius: 22,
    borderColor: cream,
    borderWidth: 3,
    backgroundColor: berry,
    alignItems: "center",
    justifyContent: "center",
  },
});
