import React, { useCallback, useState } from "react";
import { Text, View, Pressable } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { useTheme } from "../theme";
import { isForeground, listenForResume } from "../lib/lifecycle";
import { useSocialStore } from "../lib/store";
import { CITIES, type Post } from "../lib/types";
import { Icon, Button, Chip } from "./ui";
import { suggestArea, MapSuggestions } from "./NearbyControl";
export function NearbyMoments() {
  const st = useSocialStore(),
    { C, s } = useTheme(),
    [posts, setPosts] = useState<Post[]>([]);
  const request = st.request;
  const [city, setCity] = useState("");
  const [finding, setFinding] = useState(false);
  const [manual, setManual] = useState(false);
  const [hint, setHint] = useState("");
  const locate = async () => {
    setFinding(true);
    setHint("");
    try {
      const area = await suggestArea();
      setCity(area);
      setManual(!area);
      if (!area) {
        setHint("No supported city nearby. Pick a city to explore.");
      }
    } catch {
      setManual(true);
      setHint("Location unavailable. Choose a city instead.");
    } finally {
      setFinding(false);
    }
  };
  const nearby = city
    ? posts.filter((post) => post.nearby_area === city)
    : posts;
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
      <View
        style={{
          backgroundColor: C.peach,
          padding: 14,
          borderRadius: 20,
          gap: 10,
          marginBottom: 12,
        }}
      >
        <Text style={s.label}>
          {city ? "Around " + city : "Find places and moments near you"}
        </Text>
        <Text style={s.small}>
          Your city filters this view only. Matches won’t see where you are.
          Maps opens with the city name.
        </Text>
        <View style={s.wrap}>
          <Button
            compact
            secondary
            icon="navigate-outline"
            title="Use my location"
            disabled={finding}
            loading={finding}
            onPress={() => void locate()}
          />
          <Button
            compact
            secondary
            disabled={finding}
            title={city ? "Clear city" : manual ? "Close" : "Pick a city"}
            onPress={() => {
              setHint("");
              setManual(!city && !manual);
              setCity("");
            }}
          />
        </View>
        {!!hint && <Text style={s.small}>{hint}</Text>}
        {manual && (
          <View style={s.wrap}>
            {CITIES.map((name) => (
              <Chip
                key={name}
                label={name}
                disabled={finding}
                selected={city === name}
                onPress={() => {
                  setHint("");
                  setCity(name);
                  setManual(false);
                }}
              />
            ))}
          </View>
        )}
        {!!city && <MapSuggestions city={city} />}
      </View>
      {!nearby.length ? (
        <Text style={s.small}>
          {city
            ? "No recent moments shared around " + city + "."
            : "Moments from matches who choose to share their approximate area will appear here."}
        </Text>
      ) : (
        nearby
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
