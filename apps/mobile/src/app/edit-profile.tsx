import { useTheme, themedStyles } from "../theme";
import React, { useRef, useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { router, useLocalSearchParams, useNavigation } from "expo-router";
import {
  usePreventRemove,
  type NavigationAction,
} from "expo-router/react-navigation";
import { useStore } from "../lib/store";
import {
  Button,
  BottomSheet,
  Header,
  Icon,
  IconButton,
  Loading,
  Page,
} from "../components/ui";
import {
  cleanDraft,
  draftFrom,
  ProfileForm,
  SECTIONS,
} from "../components/ProfileForm";

export default function EditProfile() {
  const { data } = useStore();
  return data ? <Editor key={data.me.id} /> : <Loading />;
}
function Editor() {
  const { C, s } = useTheme();
  const styles = useStyles();

  const st = useStore(),
    me = st.data!.me;
  const { section } = useLocalSearchParams<{ section?: string }>();
  const [draft, setDraft] = useState(() => draftFrom(me));
  const [initialDraft] = useState(() =>
    JSON.stringify(cleanDraft(draftFrom(me))),
  );
  const [discardAction, setDiscardAction] = useState<NavigationAction | null>(
    null,
  );
  const allowLeave = useRef(false);
  const saving = useRef(false);
  const navigation = useNavigation();
  const [step, setStep] = useState<number | null>(() =>
      section && /^[0-4]$/.test(section) ? Number(section) : null,
    ),
    [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(cleanDraft(draft)) !== initialDraft;
  usePreventRemove(dirty, ({ data }) => {
    if (allowLeave.current) navigation.dispatch(data.action);
    else if (!saving.current) setDiscardAction(data.action);
  });
  const save = async () => {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      await st.request("/profile", cleanDraft(draft), "PATCH");
      await st.refresh();
      st.toast("Your profile is updated.");
      allowLeave.current = true;
      router.back();
    } catch (e: any) {
      st.toast(e.message);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  const icons = [
    "person-outline",
    "images-outline",
    "heart-outline",
    "options-outline",
    "chatbubble-ellipses-outline",
  ] as const;
  const summaries = [
    [draft.name, draft.city].filter(Boolean).join(" · "),
    "Photos, videos & your bio",
    [draft.intent, `${draft.interests.length} interests`]
      .filter(Boolean)
      .join(" · "),
    "Dating preferences & lifestyle",
    draft.prompt || "Give someone a reason to say hello",
  ];
  return (
    <>
      <Page
        key={step === null ? "sections" : step}
        footer={
          <Button
            title={busy ? "Saving…" : "Save my profile"}
            loading={busy}
            disabled={busy}
            onPress={() => void save()}
          />
        }
      >
        <Header
          back
          title="Edit profile"
          action={
            step !== null ? (
              <IconButton
                name="grid-outline"
                label="All profile sections"
                onPress={() => setStep(null)}
              />
            ) : (
              <View />
            )
          }
        />
        {step === null ? (
          <>
            <Text style={[s.body, { marginBottom: 24 }]}>
              Photos and videos save immediately. Tap Save my profile to keep written changes.
            </Text>
            <View>
              {SECTIONS.map((name, i) => (
                <Pressable
                  key={name}
                  accessibilityRole="button"
                  accessibilityLabel={name}
                  onPress={() => setStep(i)}
                  style={({ pressed }) => [
                    styles.section,
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <Icon name={icons[i]} size={24} color={C.brandTextOnTint} />
                  <View style={{ flex: 1 }}>
                    <Text style={[s.label, { fontSize: 16 }]}>{name}</Text>
                    <Text style={[s.small, { marginTop: 5 }]}>
                      {summaries[i]}
                    </Text>
                  </View>
                  <Icon name="chevron-forward" size={18} color={C.muted} />
                </Pressable>
              ))}
            </View>
            <Text style={[s.small, { marginTop: 24 }]}>
              Save my profile saves your written details and preferences. Photo
              and video changes save immediately.
            </Text>
          </>
        ) : (
          <>
            <Text
              style={[s.small, { color: C.brandTextOnTint, marginBottom: 8 }]}
            >
              SECTION {step + 1} OF 5
            </Text>
            <Text
              accessibilityRole="header"
              style={[s.h2, { marginBottom: 24 }]}
            >
              {SECTIONS[step]}
            </Text>
            <ProfileForm
              step={step}
              draft={draft}
              setDraft={setDraft}
              me={me}
              editing
            />
            <View style={{ marginTop: 24 }}>
              <Button
                title="All profile sections"
                secondary
                onPress={() => setStep(null)}
              />
            </View>
          </>
        )}
      </Page>
      <BottomSheet
        visible={!!discardAction}
        onClose={() => setDiscardAction(null)}
        title="Leave without saving?"
      >
        <Text style={[s.body, { marginBottom: 24 }]}>
          Your written changes will be lost. Photos and videos already saved
          will stay on your profile.
        </Text>
        <View style={{ gap: 12 }}>
          <Button title="Keep editing" onPress={() => setDiscardAction(null)} />
          <Button
            title="Discard written changes"
            secondary
            onPress={() => {
              allowLeave.current = true;
              if (discardAction) navigation.dispatch(discardAction);
              setDiscardAction(null);
            }}
          />
        </View>
      </BottomSheet>
    </>
  );
}
const useStyles = themedStyles(({ C }) =>
  StyleSheet.create({
    section: {
      flexDirection: "row",
      alignItems: "center",
      gap: 16,
      minHeight: 84,
      padding: 20,
      marginBottom: 12,
      backgroundColor: C.surface,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: C.line,
    },
  }),
);
