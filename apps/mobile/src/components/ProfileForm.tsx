import { FirstPhoto, InterestGarden, SignupChoices } from "./SignupPieces";
import { Squish } from "./SignupScene";
import { useTheme, themedStyles } from "../theme";
import React, { useRef, useState } from "react";
import { PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import { BirthPicker } from "./BirthPicker";
import { router } from "expo-router";
import {
  Avatar,
  BottomSheet,
  Button,
  Chip,
  Field,
  Icon,
  PersonImage,
  PrivateImage,
  SelectionTile,
} from "./ui";
import { useConversationStore } from "../lib/store";
import { CITIES, INTERESTS, State } from "../lib/types";

export const INTENTS = [
  "Serious relationship",
  "Marriage",
  "Casual dating",
  "Friendship first",
  "Still figuring it out",
];
export const SECTIONS = [
  "The basics",
  "Your first impression",
  "What matters to you",
  "Your preferences",
  "Your conversation starter",
];
export const draftFrom = (me: State["me"]) => ({
  name: me.name,
  birthDate: me.birth_date?.slice(0, 10) || "",
  city: me.city || "Kathmandu",
  gender: me.gender,
  adult: !!me.adult_declared_at,
  bio: me.bio,
  intent: me.intent,
  interests: me.interests,
  languages: me.languages || [],
  hobbies: me.hobbies || [],
  preferences: { ...me.preferences, intents: me.preferences.intents || [] },
  lifestyle: me.lifestyle || {},
  profession: me.profession || "",
  education: me.education || "",
  prompt: me.prompt,
});
export type ProfileDraft = ReturnType<typeof draftFrom>;

export function ProfileForm({
  step,
  draft: d,
  setDraft,
  me,
  editing = false,
  onPrivateFocus,
}: {
  step: number;
  draft: ProfileDraft;
  setDraft: React.Dispatch<React.SetStateAction<ProfileDraft>>;
  me: State["me"];
  editing?: boolean;
  onPrivateFocus?: (value: boolean) => void;
}) {
  const { C, T, s } = useTheme();
  const styles = useStyles();

  const st = useConversationStore();
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const removalPending = useRef(false);
  const gallery = React.useMemo(
    () => (me.media ?? []).filter((m) => m.id !== me.avatar_id),
    [me.media, me.avatar_id],
  );
  const [drag, setDrag] = useState<number | null>(null);
  const [galleryWidth, setGalleryWidth] = useState(0);
  const reorder = React.useCallback(
    async (from: number, to: number) => {
      if (
        from === to ||
        to < -1 ||
        to >= gallery.length ||
        !me.avatar_id ||
        removalPending.current
      )
        return;
      const ids = [me.avatar_id, ...gallery.map((m) => m.id)];
      const [moving] = ids.splice(from + 1, 1);
      ids.splice(to + 1, 0, moving);
      if (to === -1 && gallery[from].kind === "video") return;
      removalPending.current = true;
      setRemoving(true);
      try {
        await st.request("/profile/gallery", { ids }, "PATCH");
        await st.refresh();
        st.toast("Photo order saved.");
      } catch (e: any) {
        st.toast(e.message);
      } finally {
        removalPending.current = false;
        setRemoving(false);
      }
    },
    [gallery, me.avatar_id, st],
  );
  const removeMedia = async () => {
    if (!removeId || removalPending.current) return;
    removalPending.current = true;
    setRemoving(true);
    try {
      await st.request(`/profile/media/${removeId}`, {}, "DELETE");
      await st.refresh();
      setRemoveId(null);
      st.toast("Removed from your profile.");
    } catch (e: any) {
      st.toast(e.message);
    } finally {
      removalPending.current = false;
      setRemoving(false);
    }
  };
  const [preferencesTab, setPreferencesTab] = useState<
    "preferences" | "lifestyle"
  >("preferences");
  const set = <K extends keyof ProfileDraft>(key: K, value: ProfileDraft[K]) =>
    setDraft((old) => ({ ...old, [key]: value }));
  const toggle = (values: string[], v: string) =>
    values.includes(v) ? values.filter((x) => x !== v) : [...values, v];
  const genders = ["Woman", "Man", "Non-binary", "Prefer not to say"];
  const choices = (
    items: string[],
    current: string[],
    onChange: (values: string[]) => void,
  ) =>
    !editing ? (
      items === INTERESTS ? (
        <InterestGarden
          me={me}
          name={d.name}
          values={current}
          toggle={(v) => onChange(toggle(current, v))}
        />
      ) : (
        <SignupChoices
          items={items}
          selected={current}
          illustrated={items !== CITIES}
          toggle={(v) => onChange(toggle(current, v))}
        />
      )
    ) : (
      <View style={[s.wrap, { marginTop: 12, marginBottom: 24 }]}>
        {items.map((v) => (
          <Chip
            key={v}
            label={v}
            icon={
              items === INTERESTS
                ? (
                    [
                      "cafe-outline",
                      "trail-sign-outline",
                      "color-palette-outline",
                      "musical-notes-outline",
                      "restaurant-outline",
                      "airplane-outline",
                      "book-outline",
                      "camera-outline",
                      "fitness-outline",
                      "game-controller-outline",
                      "film-outline",
                      "footsteps-outline",
                    ] as const
                  )[items.indexOf(v)]
                : undefined
            }
            selected={current.includes(v)}
            onPress={() => onChange(toggle(current, v))}
          />
        ))}
      </View>
    );
  const group = (label: string) => (
    <Text
      accessibilityRole="header"
      style={[s.label, { marginTop: 20, color: C.ink }]}
    >
      {label}
    </Text>
  );
  const intentIcons: React.ComponentProps<typeof Icon>["name"][] = [
    "heart-outline",
    "diamond-outline",
    "sparkles-outline",
    "people-outline",
    "compass-outline",
  ];
  return (
    <>
      {step === 0 && (
        <>
          <Field
            label="First name"
            signupIcon={editing ? undefined : "person-outline"}
            autoComplete="given-name"
            hint="The name you want your matches to know."
            value={d.name}
            onChangeText={(v) => set("name", v)}
          />
          {!editing && (
            <>
              <BirthPicker
                onOpenChange={onPrivateFocus}
                value={d.birthDate}
                onSelect={(date) => set("birthDate", date)}
              />
              <Field
                label="Date of birth · YYYY-MM-DD"
                signupIcon="calendar-outline"
                onFocusChange={onPrivateFocus}
                value={d.birthDate}
                onChangeText={(v) => {
                  const digits = v.replace(/\D/g, "").slice(0, 8);
                  set(
                    "birthDate",
                    [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6)]
                      .filter(Boolean)
                      .join("-"),
                  );
                }}
                placeholder="YYYY-MM-DD"
                hint="For example, 1998-04-23."
              />
              <Text style={[s.small, { marginBottom: 2 }]}>
                Your birth date stays private. Only your age appears on your
                profile.
              </Text>
            </>
          )}
          {group("Your city · no precise location")}
          {!editing ? (
            <SignupChoices
              items={CITIES}
              selected={[d.city]}
              toggle={(v) => set("city", v)}
            />
          ) : (
            <View style={[s.wrap, { marginVertical: 12, marginBottom: 24 }]}>
              {CITIES.map((v) => (
                <Chip
                  key={v}
                  label={v}
                  selected={d.city === v}
                  onPress={() => set("city", v)}
                />
              ))}
            </View>
          )}
          {group("Your gender")}
          {!editing ? (
            <SignupChoices
              illustrated
              items={genders}
              selected={[d.gender]}
              toggle={(v) => set("gender", v)}
            />
          ) : (
            <View style={[s.wrap, { marginVertical: 12, marginBottom: 24 }]}>
              {genders.map((v) => (
                <Chip
                  key={v}
                  label={v}
                  selected={d.gender === v}
                  onPress={() => set("gender", v)}
                />
              ))}
            </View>
          )}
          {!editing && (
            <Squish
              label="I declare that I am at least 18"
              checked={d.adult}
              onPress={() => set("adult", !d.adult)}
            >
              <View
                style={[
                  s.row,
                  {
                    padding: 14,
                    borderRadius: 18,
                    backgroundColor: d.adult ? C.blush : C.surfaceSubtle,
                  },
                ]}
              >
                <Icon
                  name={d.adult ? "checkbox" : "square-outline"}
                  color={C.brandTextOnTint}
                  size={26}
                />
                <View style={{ flex: 1 }}>
                  <Text style={s.label}>I declare that I am at least 18</Text>
                  <Text style={s.small}>Sangai is for adults.</Text>
                </View>
              </View>
            </Squish>
          )}
        </>
      )}
      {step === 1 && (
        <>
          {!editing ? (
            <FirstPhoto me={me} />
          ) : (
            <View style={styles.photoIntro}>
              <View style={styles.avatarPhoto}>
                <PersonImage person={me} style={StyleSheet.absoluteFill} />
              </View>
              <View style={{ flex: 1, gap: 8 }}>
                <Text style={s.label}>Your first hello</Text>
                <Text style={s.small}>Choose a photo that feels like you.</Text>
                <Button
                  title={
                    me.avatar_id ? "Change profile photo" : "Add profile photo"
                  }
                  secondary
                  onPress={() =>
                    router.push({
                      pathname: "/compose",
                      params: { kind: "avatar" },
                    })
                  }
                />
              </View>
            </View>
          )}
          {editing && (
            <>
              {st.data?.features?.galleryOrder && gallery.length > 1 && (
                <Text style={[s.small, { marginBottom: 12 }]}>
                  Drag the grip to reorder. Tap the star to make a photo your
                  cover.
                </Text>
              )}
              <View
                style={styles.gallery}
                onLayout={(e) => {
                  setGalleryWidth(e.nativeEvent.layout.width);
                }}
              >
                {gallery.map((m, index) => (
                  <View
                    key={m.id}
                    style={[
                      styles.galleryTile,
                      drag === index && {
                        borderWidth: 3,
                        borderColor: C.primary,
                      },
                    ]}
                  >
                    {m.kind === "video" ? (
                      <View style={styles.videoTile}>
                        <Icon
                          name="videocam-outline"
                          size={32}
                          color={C.brandTextOnTint}
                        />
                        <Text style={s.small}>Profile video</Text>
                      </View>
                    ) : (
                      <PrivateImage id={m.id} style={StyleSheet.absoluteFill} />
                    )}
                    {st.data?.features?.galleryOrder && me.avatar_id && (
                      <View
                        style={[
                          s.row,
                          {
                            position: "absolute",
                            bottom: 6,
                            left: 6,
                            right: 6,
                            justifyContent: "space-between",
                            gap: 2,
                          },
                        ]}
                      >
                        {gallery.length > 1 && (
                          <GalleryGrip
                            index={index}
                            count={gallery.length}
                            galleryWidth={galleryWidth}
                            removing={removing}
                            setDrag={setDrag}
                            reorder={reorder}
                          />
                        )}
                        {m.kind !== "video" && (
                          <Pressable
                            disabled={removing}
                            accessibilityRole="button"
                            accessibilityLabel={`Use photo ${index + 1} as cover`}
                            style={{
                              borderRadius: 22,
                              padding: 11,
                              backgroundColor: C.surface,
                            }}
                            onPress={() => void reorder(index, -1)}
                          >
                            <Icon name="star-outline" size={22} />
                          </Pressable>
                        )}
                      </View>
                    )}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Remove from profile"
                      accessibilityState={{ disabled: removing }}
                      disabled={removing}
                      style={styles.remove}
                      onPress={() => setRemoveId(m.id)}
                    >
                      <Icon name="close" size={18} color={C.ink} />
                    </Pressable>
                  </View>
                ))}
              </View>
              <View style={{ marginBottom: 24 }}>
                <Button
                  secondary
                  icon="add-outline"
                  title="Add profile photo or video"
                  disabled={(me.media?.length || 0) >= 6}
                  onPress={() =>
                    router.push({
                      pathname: "/compose",
                      params: { kind: "gallery" },
                    })
                  }
                />
                <Text style={[s.small, { marginTop: 8 }]}>
                  {me.media?.length || 0} of 6 profile photos and videos
                </Text>
                <Text style={[s.small, { marginTop: 8 }]}>
                  Adding, changing or removing photos and videos saves
                  immediately.
                </Text>
              </View>
            </>
          )}
          <Field
            label="A little about you"
            signupIcon={editing ? undefined : "pencil"}
            multiline
            value={d.bio}
            onChangeText={(v) => set("bio", v)}
            placeholder="What would you love someone to know?"
          />
        </>
      )}
      {step === 2 && (
        <>
          <Text style={[s.label, { marginBottom: 12 }]}>
            What are you looking for?
          </Text>
          {!editing ? (
            <SignupChoices
              illustrated
              items={INTENTS}
              selected={[d.intent]}
              toggle={(v) => set("intent", v)}
            />
          ) : (
            <View style={{ gap: 10, marginBottom: 24 }}>
              {INTENTS.map((v, i) => (
                <SelectionTile
                  key={v}
                  title={v}
                  icon={intentIcons[i]}
                  selected={d.intent === v}
                  onPress={() => set("intent", v)}
                />
              ))}
            </View>
          )}
          {group("Interests · choose at least one")}
          {choices(INTERESTS, d.interests, (v) => set("interests", v))}
          <Field
            label="Languages · optional, comma separated"
            signupIcon={editing ? undefined : "language-outline"}
            placeholder="Nepali, English"
            value={d.languages.join(",")}
            onChangeText={(v) => set("languages", v.split(","))}
          />
          <Field
            label="Hobbies · optional, comma separated"
            signupIcon={editing ? undefined : "musical-notes-outline"}
            placeholder="Hiking, cooking, photography"
            value={d.hobbies.join(",")}
            onChangeText={(v) => set("hobbies", v.split(","))}
          />
        </>
      )}
      {step === 3 && (
        <>
          {editing && (
            <View style={[s.wrap, { marginBottom: 20 }]}>
              <Chip
                label="Dating preferences"
                selected={preferencesTab === "preferences"}
                onPress={() => setPreferencesTab("preferences")}
              />
              <Chip
                label="Lifestyle"
                selected={preferencesTab === "lifestyle"}
                onPress={() => setPreferencesTab("lifestyle")}
              />
            </View>
          )}
          {(!editing || preferencesTab === "preferences") && (
            <>
              <Text style={[s.body, { marginBottom: 20 }]}>
                Your preferences stay private. Leave a group empty to welcome
                everyone.
              </Text>
              {group("Cities you want to discover")}
              {choices(CITIES, d.preferences.cities, (v) =>
                set("preferences", { ...d.preferences, cities: v }),
              )}
              {group("Who would you like to meet?")}
              {choices(genders, d.preferences.genders, (v) =>
                set("preferences", { ...d.preferences, genders: v }),
              )}
              {group("Relationship intentions")}
              {choices(INTENTS, d.preferences.intents, (v) =>
                set("preferences", { ...d.preferences, intents: v }),
              )}
              <View style={[s.row, !editing && { marginTop: 12 }]}>
                <View style={{ flex: 1 }}>
                  <Field
                    label="Minimum age · 18+"
                    value={String(d.preferences.minAge)}
                    keyboardType="number-pad"
                    onChangeText={(v) =>
                      set("preferences", {
                        ...d.preferences,
                        minAge: Number(v),
                      })
                    }
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Field
                    label="Maximum age"
                    value={String(d.preferences.maxAge)}
                    keyboardType="number-pad"
                    onChangeText={(v) =>
                      set("preferences", {
                        ...d.preferences,
                        maxAge: Number(v),
                      })
                    }
                  />
                </View>
              </View>
            </>
          )}
          {(!editing || preferencesTab === "lifestyle") && (
            <>
              {!editing && <View style={s.divider} />}
              <Field
                label="Profession · optional"
                signupIcon={editing ? undefined : "briefcase-outline"}
                value={d.profession}
                onChangeText={(v) => set("profession", v)}
              />
              <Field
                label="Education · optional"
                signupIcon={editing ? undefined : "school-outline"}
                value={d.education}
                onChangeText={(v) => set("education", v)}
              />
              <Text style={[s.small, { marginBottom: 20 }]}>
                Lifestyle answers appear on your profile. Leave them blank to
                keep them private.
              </Text>
              {["smoking", "drinking", "pets", "fitness"].map((key) => (
                <Field
                  key={key}
                  signupIcon={
                    editing
                      ? undefined
                      : key === "smoking"
                        ? "leaf-outline"
                        : key === "drinking"
                          ? "wine-outline"
                          : key === "pets"
                            ? "paw-outline"
                            : "fitness-outline"
                  }
                  label={`${key[0].toUpperCase() + key.slice(1)} · optional`}
                  value={d.lifestyle[key] || ""}
                  onChangeText={(v) =>
                    set("lifestyle", { ...d.lifestyle, [key]: v })
                  }
                />
              ))}
            </>
          )}
        </>
      )}
      {step === 4 && (
        <>
          <View
            style={[
              s.card,
              { gap: 10 },
              !editing && { backgroundColor: C.blush, borderRadius: 22 },
            ]}
          >
            <Text style={s.label}>How you’ll appear</Text>
            <View style={s.row}>
              <Avatar person={me} size={62} />
              <View style={{ flex: 1 }}>
                <Text style={s.h2}>
                  {d.name}
                  {me.age > 0 ? ", " + me.age : ""}
                </Text>
                <Text style={s.small}>
                  {[d.city, d.profession, d.intent].filter(Boolean).join(" · ")}
                </Text>
              </View>
            </View>
            {!!d.bio && <Text style={s.body}>{d.bio}</Text>}
            <View style={s.wrap}>
              {d.interests.map((i) => (
                <Chip key={i} label={i} />
              ))}
            </View>
          </View>
          <View style={styles.promptNote}>
            <Text style={[s.meta, { color: C.textOnTint, marginBottom: 10 }]}>
              A CONVERSATION STARTER
            </Text>
            <Text
              style={[
                s.body,
                {
                  fontFamily: T.font.editorial,
                  fontSize: 22,
                  lineHeight: 30,
                  color: C.ink,
                },
              ]}
            >
              {d.prompt?.trim()
                ? `“${d.prompt.trim()}”`
                : "What would you love to be asked?"}
            </Text>
          </View>
          {!d.prompt.trim() && (
            <View style={[s.wrap, { marginBottom: 16 }]}>
              {[
                "My perfect Sunday starts with",
                "My ideal weekend is",
                "I could talk for hours about",
                "A small thing that makes me smile",
              ].map((prompt) =>
                !editing ? (
                  <Squish
                    key={prompt}
                    label={prompt + "…"}
                    onPress={() => set("prompt", prompt + " ")}
                  >
                    <View
                      style={{
                        backgroundColor: C.peach,
                        borderRadius: 16,
                        padding: 13,
                      }}
                    >
                      <Text style={[s.label, { color: C.textOnTint }]}>
                        {prompt}…
                      </Text>
                    </View>
                  </Squish>
                ) : (
                  <Chip
                    key={prompt}
                    label={prompt + "…"}
                    onPress={() => set("prompt", prompt + " ")}
                  />
                ),
              )}
            </View>
          )}
          <Field
            label="Your conversation starter"
            signupIcon={editing ? undefined : "chatbubble-ellipses-outline"}
            multiline
            value={d.prompt}
            onChangeText={(v) => set("prompt", v)}
          />
          <Text style={s.small}>
            Your profile appears in Discover. Your messages, posts and stories
            are shared only with current mutual matches.
          </Text>
        </>
      )}
      <BottomSheet
        visible={!!removeId}
        onClose={() => {
          if (!removing) setRemoveId(null);
        }}
        title="Remove from your profile?"
      >
        <Text style={[s.body, { marginBottom: 24 }]}>
          This photo or video will be removed immediately. Your written changes
          stay in this editor.
        </Text>
        <View style={{ gap: 12 }}>
          <Button
            title={removing ? "Removing…" : "Remove photo or video"}
            loading={removing}
            disabled={removing}
            onPress={() => void removeMedia()}
          />
          <Button
            title="Keep on profile"
            secondary
            loading={removing}
            disabled={removing}
            onPress={() => setRemoveId(null)}
          />
        </View>
      </BottomSheet>
    </>
  );
}
export const cleanDraft = (d: ProfileDraft) => ({
  ...d,
  languages: d.languages.map((v) => v.trim()).filter(Boolean),
  hobbies: d.hobbies.map((v) => v.trim()).filter(Boolean),
});
const useStyles = themedStyles(({ C }) =>
  StyleSheet.create({
    photoIntro: {
      flexDirection: "row",
      alignItems: "center",
      gap: 20,
      marginBottom: 24,
    },
    avatarPhoto: {
      width: 100,
      height: 132,
      borderRadius: 14,
      backgroundColor: C.peach,
      overflow: "hidden",
    },
    gallery: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 12,
      marginBottom: 16,
    },
    galleryTile: {
      width: "47%",
      aspectRatio: 0.85,
      borderRadius: 14,
      backgroundColor: C.peach,
      overflow: "hidden",
    },
    remove: {
      position: "absolute",
      right: 8,
      top: 8,
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: C.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    videoTile: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      gap: 12,
    },
    promptNote: {
      backgroundColor: C.lavender,
      padding: 24,
      borderRadius: 24,
      marginBottom: 24,
    },
  }),
);

function GalleryGrip({
  index,
  count,
  galleryWidth,
  removing,
  setDrag,
  reorder,
}: {
  index: number;
  count: number;
  galleryWidth: number;
  removing: boolean;
  setDrag: (i: number | null) => void;
  reorder: (from: number, to: number) => Promise<void>;
}) {
  const { C } = useTheme();
  const handlers = React.useMemo(() => {
    const target = (dx: number, dy: number) => {
      const w = galleryWidth / 2;
      if (!w) return index;
      const col = Math.max(0, Math.min(1, (index % 2) + Math.round(dx / w)));
      return Math.max(
        0,
        Math.min(
          count - 1,
          2 * (Math.floor(index / 2) + Math.round(dy / (w / 0.85))) + col,
        ),
      );
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !removing,
      onPanResponderGrant: () => setDrag(index),
      onPanResponderMove: (_, g) => setDrag(target(g.dx, g.dy)),
      onPanResponderRelease: (_, g) => {
        setDrag(null);
        void reorder(index, target(g.dx, g.dy));
      },
      onPanResponderTerminate: () => setDrag(null),
    }).panHandlers;
  }, [index, count, galleryWidth, removing, setDrag, reorder]);
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={`Move gallery item ${index + 1}`}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) =>
        void reorder(
          index,
          index + (e.nativeEvent.actionName === "increment" ? 1 : -1),
        )
      }
      {...handlers}
      style={{
        borderRadius: 22,
        padding: 11,
        backgroundColor: C.surface,
      }}
    >
      <Icon name="reorder-three" size={22} />
    </View>
  );
}
