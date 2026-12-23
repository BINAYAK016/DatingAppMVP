import { RecapCard } from "../../components/RecapCard";
import { NearbyMoments } from "../../components/NearbyMoments";
import { useAppearance } from "../../components/AppearanceProvider";
import { useTheme } from "../../theme";
import React, { useCallback, useMemo, useRef, useState } from "react";
import { FlatList, Text, View, ViewToken } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import {
  Button,
  Empty,
  Header,
  Icon,
  IconButton,
  Skeleton,
} from "../../components/ui";
import { PostCard } from "../../components/PostCard";
import { MatchStrip } from "../../components/MatchStrip";
import { useActions, useFeed } from "../../lib/store";
import { Post } from "../../lib/types";
import { useMediaVisible } from "../../lib/useMediaVisible";

export default function Sangai() {
  const { sessionKey } = useActions();
  return <SangaiFeed key={sessionKey} />;
}
function SangaiFeed() {
  const { t } = useAppearance();
  const { C, T, s } = useTheme();

  const st = useFeed();
  const visible = useMediaVisible();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [viewabilityConfig] = useState(() => ({
    viewAreaCoveragePercentThreshold: 45,
    minimumViewTime: 250,
  }));
  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken<Post>[] }) =>
      setActiveId(viewableItems[0]?.item.id || null),
    [],
  );
  const refreshState = st.refresh;
  const [older, setOlder] = useState<Post[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [finished, setFinished] = useState(false);
  const busy = useRef(false);
  const epoch = useRef(0);
  const initial = st.data?.feed ?? [];
  const posts = useMemo(() => {
    const visibleAuthors = new Set(st.data?.matches.map((m) => m.id));
    const merged = new Map((st.data?.feed ?? []).map((p) => [p.id, p]));
    for (const p of older) if (!merged.has(p.id)) merged.set(p.id, p);
    return [...merged.values()].filter(
      (p) => p.author.id === st.data?.me.id || visibleAuthors.has(p.author.id),
    );
  }, [older, st.data?.feed, st.data?.matches, st.data?.me]);
  const refresh = useCallback(async () => {
    epoch.current++;
    setOlder([]);
    setFinished(false);
    setRefreshing(true);
    try {
      await refreshState();
    } finally {
      setRefreshing(false);
    }
  }, [refreshState]);
  const more = async () => {
    if (busy.current || finished || !posts.length || initial.length < 30)
      return;
    busy.current = true;
    setLoading(true);
    const started = epoch.current;
    const last = posts[posts.length - 1];
    try {
      const result = await st.request<Post[]>(
        `/feed?before=${encodeURIComponent(last.created_at)}&beforeId=${last.id}`,
      );
      if (started === epoch.current) {
        setOlder((p) => [
          ...new Map([...p, ...result].map((x) => [x.id, x])).values(),
        ]);
        setFinished(result.length < 30);
      }
    } catch (e: any) {
      st.toast(e.message);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  };
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: C.bg }}>
      <FlatList
        data={posts}
        keyExtractor={(p) => p.id}
        renderItem={({ item }) => (
          <PostCard post={item} active={item.id === activeId && visible} />
        )}
        viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
        contentContainerStyle={[
          s.page,
          { paddingHorizontal: 0, paddingTop: 8, maxWidth: 540 },
        ]}
        showsVerticalScrollIndicator={false}
        initialNumToRender={4}
        maxToRenderPerBatch={3}
        windowSize={5}
        onEndReached={() => void more()}
        onEndReachedThreshold={0.4}
        refreshing={refreshing}
        onRefresh={() => void refresh()}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: 14 }}>
            <Header
              title={t("Sangai")}

              action={
                <IconButton
                  label="Create Post"
                  name="add"
                  variant="primary"
                  onPress={() =>
                    router.push({
                      pathname: "/compose",
                      params: { kind: "post" },
                    })
                  }
                />
              }
            />
            <View style={[s.row, { gap: 6, marginBottom: 16 }]}>
              <Icon name="lock-closed-outline" size={13} color={C.muted} />
              <Text style={s.small}>{t("Shared with your matches.")}</Text>
            </View>
            <MatchStrip />
            <RecapCard />
            <NearbyMoments />
            <Text
              accessibilityRole="header"
              style={[T.type.section, { marginTop: 4, marginBottom: 6 }]}
            >
              {t("Recent moments")}
            </Text>
          </View>
        }
        ListEmptyComponent={
          !st.data || st.data.partial ? (
            <View style={{ gap: 20 }}>
              <Skeleton height={320} />
              <Skeleton height={180} />
            </View>
          ) : (
            <View style={{ paddingHorizontal: 14 }}>
              <Empty
                icon="flower-outline"
                title="Your moments start here"
                body="Share a little of your everyday. Moments from you and your matches will appear here."
              />
              <Button
                title="Create Post"
                onPress={() =>
                  router.push({
                    pathname: "/compose",
                    params: { kind: "post" },
                  })
                }
              />
            </View>
          )
        }
        ListFooterComponent={
          loading ? (
            <Skeleton height={120} />
          ) : posts.length > 0 ? (
            <Text
              style={[s.small, { textAlign: "center", marginVertical: 20 }]}
            >
              {finished || initial.length < 30
                ? "You’re caught up with your matches."
                : "More moments below"}
            </Text>
          ) : null
        }
      />
    </SafeAreaView>
  );
}
