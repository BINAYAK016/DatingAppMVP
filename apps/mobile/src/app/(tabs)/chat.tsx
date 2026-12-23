import { useAppearance } from "../../components/AppearanceProvider";
import { useTheme, themedStyles } from "../../theme";
import React, { useMemo, useState } from "react";
import {
  View,
  Text,
  TextInput,
  FlatList,
  Pressable,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import {
  Avatar,
  Button,
  Empty,
  Header,
  Icon,
  Skeleton,
} from "../../components/ui";
import { MatchStrip } from "../../components/MatchStrip";
import { useSocialStore } from "../../lib/store";

export default function ChatList() {
  const { t } = useAppearance();
  const { C, s, T } = useTheme();
  const styles = useStyles();

  const { data, refresh, loadMoreMatches, toast, request } = useSocialStore();
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const pinned = useMemo(
    () => new Set(data?.matches.filter((p) => p.pinned).map((p) => p.id)),
    [data?.matches],
  );
  const pin = async (id: string) => {
    const remove = pinned.has(id);
    try {
      await request(`/chat/${id}/preferences`, { pinned: !remove }, "PATCH");
      await refresh();
      toast(remove ? "Unpinned" : "Conversation pinned");
    } catch (e: any) {
      toast(e.message);
    }
  };
  const query = search.trim().toLocaleLowerCase();
  const { fresh, threads } = useMemo(() => {
    const conversations = (data?.matches ?? [])
      .filter(
        (m) =>
          (!unreadOnly || m.unread) &&
          (!query ||
            m.name.toLocaleLowerCase().includes(query) ||
            m.preview?.toLocaleLowerCase().includes(query)),
      )
      .sort(
        (a, b) =>
          Number(pinned.has(b.id)) - Number(pinned.has(a.id)) ||
          (Date.parse(b.last_message_at || "") || 0) -
            (Date.parse(a.last_message_at || "") || 0),
      );
    const fresh = conversations.filter(
      (p) => p.last_message_at === null && !pinned.has(p.id),
    );
    const threads = conversations.filter(
      (p) => p.last_message_at !== null || pinned.has(p.id),
    );
    return { fresh, threads };
  }, [data?.matches, pinned, unreadOnly, query]);
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: C.bg }}>
      <FlatList
        data={threads}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(person) => person.id}
        contentContainerStyle={[s.page, { paddingBottom: 24 }]}
        initialNumToRender={8}
        maxToRenderPerBatch={5}
        windowSize={5}
        onEndReached={() =>
          void loadMoreMatches().catch((error) => toast(error.message))
        }
        onEndReachedThreshold={0.3}
        showsVerticalScrollIndicator={false}
        refreshing={refreshing}
        onRefresh={() => {
          setRefreshing(true);
          void refresh().finally(() => setRefreshing(false));
        }}
        ListHeaderComponent={
          <>
            <Header title={t("Chat")} />
            <Pressable accessibilityRole="button" accessibilityLabel="Call history"
              onPress={() => router.push("/calls")}
              style={[s.row, { alignSelf: "flex-start", gap: 8, paddingVertical: 10, marginBottom: 8 }]}>
              <Icon name="time-outline" size={20} color={C.primary} />
              <Text style={[s.label, { color: C.primary }]}>Call history</Text>
            </Pressable>
            <View style={[s.row, { marginBottom: 16, gap: 8 }]}>
              <View
                style={[
                  s.row,
                  {
                    flex: 1,
                    borderRadius: 24,
                    backgroundColor: C.surfaceSubtle,
                    borderWidth: 1,
                    borderColor: C.line,
                    paddingHorizontal: 14,
                    gap: 8,
                  },
                ]}
              >
                <Icon name="search-outline" size={18} color={C.muted} />
                <TextInput
                  accessibilityLabel="Search conversations"
                  placeholder={t("Search conversations")}
                  placeholderTextColor={C.muted}
                  value={search}
                  onChangeText={setSearch}
                  style={[s.body, { flex: 1, minWidth: 0, minHeight: 44 }]}
                  autoCorrect={false}
                  returnKeyType="search"
                />
                {!!search && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Clear search"
                    hitSlop={10}
                    onPress={() => setSearch("")}
                  >
                    <Icon name="close-circle" color={C.muted} size={20} />
                  </Pressable>
                )}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: unreadOnly }}
                aria-pressed={unreadOnly}
                onPress={() => setUnreadOnly((v) => !v)}
                style={{
                  borderRadius: 24,
                  minHeight: 46,
                  paddingHorizontal: 15,
                  justifyContent: "center",
                  backgroundColor: unreadOnly ? C.primary : C.blush,
                }}
              >
                <Text
                  style={[
                    s.label,
                    { color: unreadOnly ? C.white : C.brandTextOnTint },
                  ]}
                >
                  {t("Unread")}
                </Text>
              </Pressable>
            </View>
            {data && !data.partial ? (
              <MatchStrip inbox />
            ) : (
              <Skeleton height={88} />
            )}
            {!!fresh.length && (
              <View style={{ gap: 8, paddingTop: 12 }}>
                <Text style={T.type.section}>{t("New matches")}</Text>
                {fresh.map((p) => (
                  <Pressable
                    key={p.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Chat with ${p.name}`}
                    onPress={() => router.push(`/chat/${p.id}`)}
                    style={[s.row, { paddingVertical: 8 }]}
                  >
                    <Avatar person={p} size={46} />
                    <View style={{ flex: 1 }}>
                      <Text style={s.label}>{p.name}</Text>
                      <Text style={s.small} numberOfLines={1}>
                        {p.prompt || "Send your first hello"}
                      </Text>
                    </View>
                    <Icon name="chatbubble-outline" size={20} />
                  </Pressable>
                ))}
              </View>
            )}
            <View style={styles.section}>
              <Text accessibilityRole="header" style={T.type.section}>
                {t("Conversations")}
              </Text>
              <View style={[s.row, { gap: 5 }]}>
                <Icon name="lock-closed-outline" size={12} color={C.muted} />
                <Text style={s.meta}>{t("Just your matches")}</Text>
              </View>
            </View>
          </>
        }
        renderItem={({ item: person }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Chat with ${person.name}`}
            accessibilityHint="Hold to pin or unpin this chat for this session"
            onLongPress={() => pin(person.id)}
            onPress={() => router.push(`/chat/${person.id}`)}
            style={({ pressed }) => [
              styles.conversation,
              pressed && { backgroundColor: C.blush },
            ]}
          >
            <Avatar person={person} size={54} />
            <View style={styles.preview}>
              <View style={[s.row, { gap: 4 }]}>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.name,
                    { flex: 1 },
                    !!person.unread && { fontWeight: "700" },
                  ]}
                >
                  {pinned.has(person.id) && (
                    <Icon name="pin" size={15} color={C.primary} />
                  )}{" "}
                  {person.name}
                </Text>
                {!!person.last_message_at && (
                  <Text style={s.meta}>{chatTime(person.last_message_at)}</Text>
                )}
              </View>
              <Text
                style={[
                  styles.lastMessage,
                  !!person.unread && { color: C.ink },
                ]}
                numberOfLines={1}
              >
                {person.preview || "A new connection. Say hello."}
              </Text>
            </View>
            {!!person.unread && (
              <View
                style={styles.unread}
                accessibilityLabel={`${person.unread} unread messages`}
              >
                <Text style={styles.unreadText}>
                  {person.unread > 99 ? "99+" : person.unread}
                </Text>
              </View>
            )}
            <Icon name="chevron-forward" size={15} color={C.muted} />
          </Pressable>
        )}
        ListEmptyComponent={
          !data || data.partial ? (
            <View style={{ gap: 12 }}>
              <Skeleton height={76} />
              <Skeleton height={76} />
              <Skeleton height={76} />
            </View>
          ) : fresh.length ? (
            <Text style={s.small}>Start a chat with a new match above.</Text>
          ) : query || unreadOnly ? (
            <Empty
              title={query ? "No chats found" : "All caught up"}
              body={
                query
                  ? "Try a name or a word in the latest message."
                  : "You’ve read your latest messages."
              }
            />
          ) : (
            <>
              <Empty
                icon="chatbubbles-outline"
                title="Your next hello starts here"
                body="When you both choose each other, your conversation opens here."
              />
              <Button
                title="Discover people"
                onPress={() => router.navigate("/(tabs)")}
              />
            </>
          )
        }
      />
    </SafeAreaView>
  );
}
function chatTime(value: string) {
  const when = new Date(value);
  return when.toDateString() === new Date().toDateString()
    ? when.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : when.toLocaleDateString([], { month: "short", day: "numeric" });
}
const useStyles = themedStyles(({ C, T }) =>
  StyleSheet.create({
    section: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: 16,
      flexWrap: "wrap",
      gap: 8,
    },
    conversation: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 82,
      padding: 12,
      marginBottom: 8,
      borderRadius: T.radius.card,
      backgroundColor: C.surface,
      borderWidth: 1,
      borderColor: C.line,
    },
    preview: { flex: 1, minWidth: 0, gap: 4 },
    name: { fontSize: 17, lineHeight: 24, fontWeight: "600", color: C.ink },
    lastMessage: { fontSize: 14, lineHeight: 21, color: C.textOnTint },
    unread: {
      minWidth: 24,
      height: 24,
      borderRadius: 11,
      backgroundColor: C.primary,
      paddingHorizontal: 5,
      alignItems: "center",
      justifyContent: "center",
    },
    unreadText: { fontSize: 12, color: C.white, fontWeight: "600" },
  }),
);
