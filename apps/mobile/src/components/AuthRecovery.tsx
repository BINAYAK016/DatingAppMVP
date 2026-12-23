import { useTheme } from "../theme";
import React, { useState } from "react";
import { Text, View } from "react-native";
import { useStore } from "../lib/store";
import { Button, Header, Icon, Page, Loading } from "./ui";
export function AuthRecovery() {
  const { C, s } = useTheme();

  const st = useStore();
  const [leaving, setLeaving] = useState(false);
  if (!st.sessionError || st.sessionLoading) return <Loading />;
  return (
    <Page>
      <Header title="Let’s reconnect" action={<View />} />
      <View style={{ alignItems: "center", paddingVertical: 32, gap: 24 }}>
        <Icon
          name="cloud-offline-outline"
          size={48}
          color={C.brandTextOnTint}
        />
        <Text style={[s.body, { textAlign: "center" }]}>
          You’re signed in. We couldn’t load your account yet. Check your
          connection and try again.
        </Text>
      </View>
      <Button
        title="Try again"
        disabled={leaving}
        onPress={() => void st.refresh()}
      />
      <View style={{ height: 12 }} />
      <Button
        title={leaving ? "Signing out…" : "Sign out"}
        secondary
        disabled={leaving}
        onPress={async () => {
          setLeaving(true);
          try {
            await st.signOut();
          } catch {
            /* The store reports a failed logout and preserves browser sign-in for retry. */
          } finally {
            setLeaving(false);
          }
        }}
      />
    </Page>
  );
}
