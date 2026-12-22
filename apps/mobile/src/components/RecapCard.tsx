import React, { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { useTheme } from "../theme";
import { useConversationStore } from "../lib/store";
import { Button, Icon } from "./ui";
export function RecapCard({ owner }: { owner?: string }) {
  const st = useConversationStore(),
    { C, s } = useTheme();
  const [recap, setRecap] = useState<any>(null);
  const request = st.request;
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void request<any[]>(
        "/recaps?scope=summary" + (owner ? "&owner=" + owner : ""),
      )
        .then((d) => {
          if (alive) setRecap(d[0] || null);
        })
        .catch(() => {
          if (alive) setRecap(null);
        });
      return () => {
        alive = false;
      };
    }, [owner, request]),
  );
  if (!recap) return null;
  return (
    <View
      style={{
        padding: 20,
        borderRadius: 22,
        backgroundColor: C.lavender,
        marginVertical: 16,
        gap: 10,
      }}
    >
      <Icon name="albums-outline" color={C.brandTextOnTint} />
      <Text style={s.h2}>
        {owner && owner !== st.data?.me.id
          ? "A week in moments"
          : "Your week in 5 moments"}
      </Text>
      <Text style={s.small}>
        {recap.count ?? recap.moments.length} moments ·{" "}
        {recap.shared
          ? "Shared with current matches"
          : "Only you can see this recap"}
      </Text>
      <Button
        title="Open weekly recap"
        secondary
        onPress={() =>
          router.push("/recaps" + (owner ? "?owner=" + owner : ""))
        }
      />
    </View>
  );
}
