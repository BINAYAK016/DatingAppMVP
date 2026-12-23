import React, { useCallback, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useActions } from "../lib/store";
import { useTheme } from "../theme";
import { Icon, IconButton } from "../components/ui";

type Entry = {
  id: string;
  peer: string;
  name: string;
  mode: "voice" | "video";
  status:
    "ringing" | "active" | "completed" | "missed" | "declined" | "canceled";
  direction: "incoming" | "outgoing";
  created_at: string;
  accepted_at: string | null;
  ended_at: string | null;
};
export default function CallHistory() {
  const { C, s } = useTheme();
  const { request } = useActions();
  const [items, setItems] = useState<Entry[]>([]);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      const result = await request<{
        items: Entry[];
        remainingSeconds: number | null;
      }>("/calls/history");
      setItems(result.items);
      setRemaining(result.remainingSeconds);
      setError("");
    } catch (e: any) {
      setError(e.message || "Could not load call history.");
    }
  }, [request]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={[s.page, { gap: 14 }]}>
        <View style={[s.row, { gap: 12 }]}>
          <IconButton
            name="chevron-back"
            label="Back"
            onPress={() => router.back()}
          />
          <Text style={s.title}>Call history</Text>
        </View>
        <Text style={[s.small, { color: C.muted }]}>
          {remaining === null
            ? "Unlimited calls with Plus or Premium."
            : Math.floor(remaining / 60) +
              "m " +
              Math.floor(remaining % 60) +
              "s of free call time left today. Resets at midnight UTC."}
        </Text>
        {!!error && (
          <Pressable onPress={() => void load()}>
            <Text style={s.body}>{error} Tap to retry.</Text>
          </Pressable>
        )}
        {!error && !items.length && (
          <Text style={s.body}>
            Your voice and video calls will appear here.
          </Text>
        )}
        {items.map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            onPress={() => router.push("/chat/" + item.peer)}
            style={[
              s.row,
              {
                gap: 14,
                padding: 16,
                borderRadius: 18,
                backgroundColor: C.surfaceSubtle,
              },
            ]}
          >
            <Icon
              name={item.mode === "video" ? "videocam-outline" : "call-outline"}
              size={24}
              color={item.status === "missed" ? C.primary : C.muted}
            />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={s.label}>{item.name}</Text>
              <Text style={s.small}>
                {item.direction} · {item.status} ·{" "}
                {new Date(item.created_at).toLocaleString()}
              </Text>
            </View>
            <Icon name="chevron-forward" size={18} color={C.muted} />
          </Pressable>
        ))}
        <Pressable onPress={() => void load()}>
          <Text style={[s.label, { color: C.primary }]}>Refresh</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}
