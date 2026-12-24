import { useTheme, themedStyles } from "../theme";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { connectionSettingsEnabled } from "../lib/connection";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { featured } from "../lib/portraits";
import { WelcomeBrand } from "../components/WelcomeBrand";
import {
  DemoConfigRecovery,
  DemoConnectionSettings,
} from "../components/DemoConnection";
import {
  Button,
  Header,
  Icon,
  Loading,
  Page,
  PersonImage,
  Skeleton,
  humanMessage,
} from "../components/ui";
import { DEMO_GROUPS, DemoGroup, DemoPerson, DemoUsersPage } from "../lib/demo";
import { useStore } from "../lib/store";

export default function Demo() {
  const st = useStore();
  if (!st.ready || st.bootstrapError) return <Loading />;
  if (st.demoMode === null) return <DemoConfigRecovery />;
  if (!st.demoMode)
    return <Redirect href={st.token ? "/(tabs)" : "/welcome"} />;
  return <DemoSelector key={st.url} />;
}

function DemoSelector() {
  const { C, s } = useTheme();
  const styles = useStyles();

  const st = useStore();
  const { account, profiles } = useLocalSearchParams<{
    account?: string;
    profiles?: string;
  }>();
  const showWelcome = !st.token && profiles !== "1" && account !== "1";
  const autoOpening = useRef(false);
  const [group, setGroup] = useState<DemoGroup>("men");
  const [settings, setSettings] = useState(false);
  const [entering, setEntering] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [entryError, setEntryError] = useState("");
  const busy = !!entering || leaving;
  const ownAccountActive = !!st.token && !!st.data && !st.data.me.demo;
  const enteringRef = useRef(false),
    mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // Changing sessions remounts the navigator. Guard local state updates with
  // mounted, but let the global router finish the handoff after sign-in or logout.
  const enter = async (person: DemoPerson) => {
    if (enteringRef.current) return;
    enteringRef.current = true;
    setEntering(person.id);
    setEntryError("");
    try {
      await st.signIn("/auth/demo", { id: person.id });
      router.replace("/(tabs)");
    } catch (error: any) {
      if (mounted.current && error.name !== "SessionChangedError")
        setEntryError(humanMessage(error.message));
    } finally {
      enteringRef.current = false;
      if (mounted.current) setEntering(null);
    }
  };
  const openOwnAccount = useCallback(async () => {
    if (enteringRef.current || (st.token && !st.data)) return;
    enteringRef.current = true;
    setLeaving(true);
    setEntryError("");
    try {
      // Revoke the demo session before opening ordinary signup/login. Web
      // logout must succeed on the server to clear the HttpOnly cookie.
      if (st.token && st.data?.me.demo) await st.signOut();
      router.replace(
        ownAccountActive
          ? "/(tabs)"
          : { pathname: "/welcome", params: { account: "1" } },
      );
    } catch (error: any) {
      if (mounted.current && error.name !== "SessionChangedError")
        setEntryError(humanMessage(error.message));
    } finally {
      enteringRef.current = false;
      if (mounted.current) setLeaving(false);
    }
  }, [st, ownAccountActive]);
  useEffect(() => {
    if (account !== "1" || autoOpening.current || (st.token && !st.data))
      return;
    // Enter the public selector before clearing a protected tab's session.
    // This keeps the route guard from losing the explicit account-entry hint.
    const timer = setTimeout(() => {
      if (autoOpening.current) return;
      autoOpening.current = true;
      void openOwnAccount();
    }, 0);
    return () => clearTimeout(timer);
  }, [account, st.token, st.data, openOwnAccount]);
  return (
    <>
      <Page padding={0}>
        {showWelcome && (
          <WelcomeBrand
            onRegister={() =>
              router.push({
                pathname: "/welcome",
                params: { account: "1", entry: "register" },
              })
            }
            onLogin={() =>
              router.push({
                pathname: "/welcome",
                params: { account: "1", entry: "login" },
              })
            }
            onExplore={() => router.setParams({ profiles: "1" })}
          />
        )}
        <View style={{ padding: 20 }}>
          <Header title="Sangai Beta" eyebrow="DEMO MODE" action={<View />} />
          <Text style={[s.body, { marginBottom: 6 }]}>
            Explore with a fictional profile.
          </Text>
          <Text style={[s.small, { marginBottom: 12 }]}>
            Fictional adults with AI-generated portraits. No signup needed.
          </Text>
          <Text
            style={[
              s.small,
              {
                color: C.textOnTint,
                fontSize: 13,
                lineHeight: 18,
                padding: 12,
                backgroundColor: C.lavender,
                borderRadius: 14,
                marginBottom: 16,
              },
            ]}
          >
            Demo accounts are shared. Other testers can see their activity or
            reset the demo world. Use fictional messages, photos and profile
            details.
          </Text>
          <View style={{ marginBottom: 24 }}>
            <Button
              title={
                leaving
                  ? "Opening your account…"
                  : ownAccountActive
                    ? "Return to my account"
                    : "Use my own account"
              }
              secondary
              loading={leaving}
              disabled={busy || (!!st.token && !st.data)}
              onPress={() => void openOwnAccount()}
            />
          </View>
          {!!st.data?.me.demo && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Return to current demo account"
              disabled={busy}
              onPress={() => router.replace("/(tabs)")}
              style={styles.returnLink}
            >
              <Icon name="arrow-back" size={18} color={C.brandTextOnTint} />
              <Text style={s.link}>Return as {st.data.me.name}</Text>
            </Pressable>
          )}
          <Text accessibilityRole="header" style={[s.h2, { marginBottom: 14 }]}>
            Choose a profile
          </Text>
          <View style={[s.wrap, { marginBottom: 20 }]}>
            {DEMO_GROUPS.map((item) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={item.title}
                accessibilityState={{
                  selected: group === item.id,
                  disabled: busy,
                }}
                aria-pressed={group === item.id}
                disabled={busy}
                onPress={() => {
                  setGroup(item.id);
                  setEntryError("");
                }}
                style={[
                  styles.group,
                  group === item.id && styles.selectedGroup,
                  busy && { opacity: 0.5 },
                ]}
              >
                <Text
                  style={[s.label, group === item.id && { color: C.white }]}
                >
                  {item.title} · 2
                </Text>
              </Pressable>
            ))}
          </View>
          {!!entryError && (
            <Text
              accessibilityRole="alert"
              style={[s.body, { color: C.red, marginBottom: 16 }]}
            >
              {entryError}
            </Text>
          )}
          <DemoUsers
            key={`${st.url}:${group}`}
            group={group}
            entering={entering}
            busy={busy}
            onEnter={enter}
          />
          <View style={{ gap: 12, marginTop: 20 }}>
            {connectionSettingsEnabled && (
              <Button
                title="Connection settings"
                secondary
                disabled={busy}
                onPress={() => setSettings(true)}
              />
            )}
            <Pressable
              accessibilityRole="link"
              onPress={() => void Linking.openURL(st.url + "/policies")}
              style={styles.policy}
            >
              <Text style={s.small}>Privacy, safety & beta terms</Text>
            </Pressable>
          </View>
        </View>
      </Page>
      <DemoConnectionSettings
        visible={settings}
        onClose={() => setSettings(false)}
      />
    </>
  );
}

function DemoUsers({
  group,
  entering,
  busy,
  onEnter,
}: {
  group: DemoGroup;
  entering: string | null;
  busy: boolean;
  onEnter: (person: DemoPerson) => void;
}) {
  const { C, s } = useTheme();
  const styles = useStyles();

  const st = useStore(),
    { request } = st;
  const [items, setItems] = useState<DemoPerson[]>([]),
    [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true),
    [moreLoading, setMoreLoading] = useState(false),
    [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const pending = useRef(false),
    mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    let active = true;
    request<DemoUsersPage>(`/demo/users?group=${group}&limit=10`)
      .then((result) => {
        if (active) {
          setItems(result.items.filter(featured));
          setNextCursor(result.nextCursor);
          setError("");
        }
      })
      .catch((failure: any) => {
        if (active && failure.name !== "SessionChangedError")
          setError(humanMessage(failure.message));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [request, group, retry]);
  const loadMore = async () => {
    if (!nextCursor || pending.current) return;
    pending.current = true;
    setMoreLoading(true);
    setError("");
    try {
      const result = await request<DemoUsersPage>(
        `/demo/users?group=${group}&limit=10&cursor=${encodeURIComponent(nextCursor)}`,
      );
      if (!mounted.current) return;
      setItems((old) => [
        ...new Map(
          [...old, ...result.items.filter(featured)].map((person) => [
            person.id,
            person,
          ]),
        ).values(),
      ]);
      setNextCursor(result.nextCursor);
    } catch (failure: any) {
      if (mounted.current && failure.name !== "SessionChangedError")
        setError(humanMessage(failure.message));
    } finally {
      pending.current = false;
      if (mounted.current) setMoreLoading(false);
    }
  };
  if (loading)
    return (
      <View accessibilityLabel="Loading demo profiles" style={{ gap: 16 }}>
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} height={190} />
        ))}
      </View>
    );
  return (
    <View style={{ gap: 16 }}>
      {items.map((person) => (
        <View key={person.id} style={styles.person}>
          <View style={[s.row, { alignItems: "flex-start" }]}>
            <PersonImage
              person={{ ...person, demo: true }}
              style={{ width: 98, height: 126, borderRadius: 18 }}
            />
            <View style={{ flex: 1, gap: 5 }}>
              <Text accessibilityRole="header" style={s.h2}>
                {person.name}, {person.age}
              </Text>
              <Text style={s.small}>
                {person.city} · {person.gender}
              </Text>
              <Text style={s.small}>
                {person.pronouns} · {person.orientation}
              </Text>
              <Text style={s.small}>
                Interested in {person.looking_for.join(", ")}
              </Text>
              <Text style={[s.meta, { color: C.brandTextOnTint }]}>
                AI PORTRAIT · DEMO
              </Text>
            </View>
          </View>
          <Text numberOfLines={2} style={[s.body, { marginVertical: 14 }]}>
            {person.bio}
          </Text>
          <Button
            title={
              entering === person.id
                ? `Entering as ${person.name}…`
                : `Enter as ${person.name}`
            }
            loading={entering === person.id}
            disabled={busy || st.loading}
            onPress={() => onEnter(person)}
          />
          {!!st.data?.me.demo && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`View ${person.name} profile`}
              disabled={busy}
              onPress={() => router.push(`/profile/${person.id}`)}
              style={styles.policy}
            >
              <Text style={s.link}>View profile</Text>
            </Pressable>
          )}
        </View>
      ))}
      {!!error && (
        <Text accessibilityRole="alert" style={[s.body, { color: C.red }]}>
          {error}
        </Text>
      )}
      {!items.length && !error && (
        <Text style={s.body}>
          No demo profiles are available in this group.
        </Text>
      )}
      {!items.length && !!error && (
        <Button
          title="Retry loading demos"
          onPress={() => {
            setLoading(true);
            setError("");
            setRetry((value) => value + 1);
          }}
        />
      )}
      {!!nextCursor && (
        <Button
          title={moreLoading ? "Loading more profiles…" : "Load more profiles"}
          disabled={moreLoading || busy}
          secondary
          onPress={() => void loadMore()}
        />
      )}
    </View>
  );
}

const useStyles = themedStyles(({ C }) =>
  StyleSheet.create({
    group: {
      minHeight: 44,
      borderRadius: 22,
      paddingHorizontal: 16,
      paddingVertical: 11,
      backgroundColor: C.blush,
    },
    selectedGroup: { backgroundColor: C.primary },
    person: {
      borderRadius: 24,
      padding: 20,
      backgroundColor: C.surface,
      borderWidth: 1,
      borderColor: C.line,
    },
    returnLink: {
      flexDirection: "row",
      gap: 8,
      alignItems: "center",
      minHeight: 44,
      marginBottom: 16,
    },
    policy: { minHeight: 44, justifyContent: "center", alignItems: "center" },
  }),
);
