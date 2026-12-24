import React, { useState, useCallback } from "react";
import { Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useTheme } from "../theme";
import { useStore } from "../lib/store";
import { Page, Header, Button, BottomSheet, Empty } from "../components/ui";
import { PostCard } from "../components/PostCard";
export default function Recaps() {
  const st = useStore(),
    { s, C } = useTheme(),
    { owner } = useLocalSearchParams<{ owner?: string }>();
  const [items, setItems] = useState<any[]>([]),
    [error, setError] = useState(""),
    [deleting, setDeleting] = useState<string | null>(null),
    [busy, setBusy] = useState(false);
  const mine = !owner || owner === st.data?.me.id;
  const request = st.request;
  const load = useCallback(
    () =>
      request<any[]>("/recaps" + (owner ? "?owner=" + owner : ""))
        .then(setItems)
        .catch((e: any) => setError(e.message)),
    [request, owner],
  );
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  const change = async (id: string, body: any) => {
    if (busy) return;
    setBusy(true);
    try {
      await st.request("/recaps/" + id, body);
      setDeleting(null);
      await load();
    } catch (e: any) {
      st.toast(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Page>
      <Header title={mine ? "Your weekly recaps" : "Weekly recaps"} back />
      <Text style={[s.small, { marginBottom: 16 }]}>
        Up to five moments from each completed week, Monday to Sunday in UTC.
        Your recaps start private.
      </Text>
      {!!error && <Text style={s.danger}>{error}</Text>}
      {!items.length && !error && (
        <Empty
          icon="calendar-outline"
          title="No recaps yet"
          body={
            mine
              ? "Post a moment this week to see it here next Monday."
              : "Recaps shared with you will appear here."
          }
        />
      )}
      {items.map((r) => (
        <View
          key={r.id}
          style={{
            borderTopWidth: 1,
            borderTopColor: C.line,
            paddingTop: 20,
            marginTop: 16,
          }}
        >
          <Text style={s.h2}>Week of {r.week_start}</Text>
          <Text style={[s.small, { marginVertical: 12 }]}>
            {r.shared ? "Shared with current matches" : "Private · only you"}
          </Text>
          {mine && (
            <View style={{ gap: 10, marginBottom: 18 }}>
              <Button
                title={
                  r.shared ? "Make recap private" : "Share recap with matches"
                }
                disabled={busy}
                onPress={() => void change(r.id, { shared: !r.shared })}
              />
              <Button
                title="Delete recap"
                icon="trash-outline"
                compact
                secondary
                disabled={busy}
                onPress={() => setDeleting(r.id)}
              />
            </View>
          )}
          {r.moments.map((p: any) => (
            <PostCard key={p.id} post={p} />
          ))}
        </View>
      ))}
      <BottomSheet
        visible={!!deleting}
        onClose={() => {
          if (!busy) setDeleting(null);
        }}
        title="Delete this recap?"
      >
        <Text style={[s.body, { marginBottom: 18 }]}>
          This removes the recap. Your original Moments stay in your feed.
        </Text>
        <Button
          title="Delete recap permanently"
          loading={busy}
          disabled={busy}
          onPress={() => void change(deleting!, { deleted: true })}
        />
        <Button
          title="Keep recap"
          secondary
          onPress={() => setDeleting(null)}
        />
      </BottomSheet>
    </Page>
  );
}
