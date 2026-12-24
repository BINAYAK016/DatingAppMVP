import React, { useEffect, useRef, useState } from "react";
import { AppState, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useStore } from "../lib/store";
import { useTheme } from "../theme";
import { Icon } from "./Icon";

const labels: Record<string, string> = {
  message: "New message",
  snap: "New snap",
  game: "Game update",
};

// Uses the authorized Activity projection. Establish a baseline on sign-in so
// reopening the app never announces old notifications as new.
export function ForegroundUpdates() {
  const { token, data } = useStore();
  const { C } = useTheme();
  const insets = useSafeAreaInsets();
  const seen = useRef<Set<string> | null>(null);
  const [banner, setBanner] = useState<{
    id: string;
    kind: string;
    actor?: string | null;
    resource?: string | null;
  } | null>(null);
  useEffect(() => {
    if (!token || !data) return;
    const updates = data.notifications;
    if (!seen.current) {
      seen.current = new Set(updates.map((n) => n.id));
      return;
    }
    const fresh = updates.filter((n) => !seen.current!.has(n.id));
    for (const n of updates) seen.current.add(n.id);
    // The incoming-call screen handles calls. Respect the user's preference.
    const next = fresh.find((n) => !n.read && labels[n.kind]);
    if (next && data.me.notifications && AppState.currentState === "active")
      setBanner({
        id: next.id,
        kind: next.kind,
        actor: next.actor,
        resource: next.resource_id,
      });
    if (seen.current.size > 500)
      seen.current = new Set(updates.map((n) => n.id));
  }, [token, data]);
  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => setBanner(null), 4500);
    return () => clearTimeout(timer);
  }, [banner]);
  if (!banner) return null;
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        top: insets.top + 8,
        left: 16,
        right: 16,
        zIndex: 110,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={labels[banner.kind] + ". Open update"}
        onPress={() => {
          setBanner(null);
          if (banner.kind === "game" && banner.resource)
            router.push({
              pathname: "/game/[id]",
              params: { id: banner.resource, version: "2" },
            });
          else if (
            banner.actor &&
            (banner.kind === "message" || banner.kind === "snap")
          )
            router.push("/chat/" + banner.actor);
          else router.push("/activity");
        }}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          padding: 14,
          borderRadius: 20,
          backgroundColor: C.surface,
          borderWidth: 1,
          borderColor: C.line,
          elevation: 5,
        }}
      >
        <View
          style={{
            width: 38,
            height: 38,
            borderRadius: 19,
            backgroundColor: C.blush,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Icon
            name={
              banner.kind === "game"
                ? "game-controller-outline"
                : banner.kind === "snap"
                  ? "camera-outline"
                  : "chatbubble-outline"
            }
            color={C.brandTextOnTint}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: C.ink, fontWeight: "600", fontSize: 15 }}>
            {labels[banner.kind]}
          </Text>
          <Text style={{ color: C.muted, fontSize: 14 }}>Tap to open</Text>
        </View>
        <Icon name="chevron-forward" size={18} color={C.muted} />
      </Pressable>
    </View>
  );
}
