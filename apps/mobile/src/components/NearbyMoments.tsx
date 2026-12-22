import React, { useCallback, useState } from "react";
import { Text, View, Pressable } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { useTheme } from "../theme";
import { isForeground, listenForResume } from "../lib/lifecycle";
import { useSocialStore } from "../lib/store";
import { Post } from "../lib/types";
import { Icon } from "./ui";
export function NearbyMoments() {
  const st = useSocialStore(),
    { C, s } = useTheme(),
    [posts, setPosts] = useState<Post[]>([]);
  const request = st.request;
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      const load = () =>
        request<{ posts: Post[] }>("/nearby")
          .then((d) => {
            if (alive) setPosts(d.posts);
          })
          .catch(() => {
            if (alive) setPosts([]);
          });
      const check = () => {
        if (isForeground()) void load();
      };
      check();
      const resume = listenForResume(check);
      const timer = setInterval(check, 30000);
      return () => {
        alive = false;
        resume();
        clearInterval(timer);
      };
    }, [request]),
  );
  return (
    <View style={{ marginBottom: 20 }}>
      <Text style={[s.h2, { marginBottom: 12 }]}>Nearby right now</Text>
      {!posts.length ? (
        <Text style={s.small}>
          Moments from matches who choose to share their approximate area will
          appear here.
        </Text>
      ) : (
        posts
          .filter(
            (p) =>
              p.author.id === st.data?.me.id ||
              st.data?.matches.some((m) => m.id === p.author.id),
          )
          .slice(0, 4)
          .map((p) => (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              onPress={() => router.push("/post/" + p.id)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                padding: 16,
                backgroundColor: C.peach,
                borderRadius: 18,
                marginBottom: 8,
              }}
            >
              <Icon name="location-outline" color={C.brandTextOnTint} />
              <View style={{ flex: 1 }}>
                <Text style={s.label}>
                  {p.author.name} · {p.nearby_area}
                </Text>
                <Text numberOfLines={1} style={s.small}>
                  {p.body || p.prompt_answer || "A little moment nearby"}
                </Text>
              </View>
              <Icon name="chevron-forward" size={16} />
            </Pressable>
          ))
      )}
    </View>
  );
}
