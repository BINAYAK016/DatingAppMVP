import { useTheme } from "../theme";
import React, { useCallback, useEffect, useState } from "react";
import { Switch, Text, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { router } from "expo-router";
import { Button, Field, Header, Loading, Page } from "../components/ui";
import { useStore } from "../lib/store";
import { Plan } from "../lib/pricing";

type Preferences = {
  plan: Plan;
  incognito: boolean;
  lifestyle: Record<string, string>;
  saved: { id: string; name: string }[];
};
export default function MembershipPreferences() {
  const { C, s } = useTheme();

  const st = useStore();
  const { request } = st;
  const [data, setData] = useState<Preferences | null>(null),
    [error, setError] = useState("");
  const [incognito, setIncognito] = useState(false),
    [lifestyle, setLifestyle] = useState<Record<string, string>>({});
  const [name, setName] = useState(""),
    [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const result = await request<Preferences>("/billing/preferences");
      setData(result);
      setIncognito(result.incognito);
      setLifestyle(result.lifestyle);
      setError("");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Preferences could not load.");
    }
  }, [request]);
  useEffect(() => {
    let active = true;
    request<Preferences>("/billing/preferences")
      .then((result) => {
        if (active) {
          setData(result);
          setIncognito(result.incognito);
          setLifestyle(result.lifestyle);
          setError("");
        }
      })
      .catch((e: unknown) => {
        if (active)
          setError(
            e instanceof Error ? e.message : "Preferences could not load.",
          );
      });
    return () => {
      active = false;
    };
  }, [request]);
  const perform = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
      await st.refresh();
      await load();
    } catch (e: unknown) {
      setError(
        e instanceof Error ? e.message : "Your preferences could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    st.request(
      "/billing/preferences",
      {
        incognito,
        lifestyle: Object.fromEntries(
          Object.entries(lifestyle)
            .map(([k, v]) => [k, v.trim()])
            .filter(([, v]) => v),
        ),
      },
      "PATCH",
    );
  return (
    <Page>
      <Header back title="Membership preferences" />
      {!data ? (
        <>
          {error ? (
            <>
              <Text accessibilityRole="alert" style={s.body}>
                {error}
              </Text>
              <Button title="Retry preferences" onPress={() => void load()} />
            </>
          ) : (
            <Loading />
          )}
        </>
      ) : (
        <>
          <View style={[s.card, { gap: 16 }]}>
            <Text accessibilityRole="header" style={s.h2}>
              Incognito discovery
            </Text>
            <Text style={s.body}>
              Only people you Like first can discover your profile. Existing
              matches can still see shared content. If paid access ends,
              discovery stays hidden until you turn Incognito off.
            </Text>
            <Switch
              accessibilityLabel="Incognito discovery"
              value={incognito}
              disabled={busy || (data.plan === "free" && !incognito)}
              onValueChange={setIncognito}
              trackColor={{ true: C.primary }}
            />
          </View>
          <View style={[s.card, { gap: 12 }]}>
            <Text accessibilityRole="header" style={s.h2}>
              Lifestyle preferences
            </Text>
            <Text style={s.small}>
              Match the lifestyle answers people voluntarily share. These
              filters require an exact answer, so leaving a field blank includes
              more people. Your basic age, city, gender and relationship
              preferences remain in Edit profile.
            </Text>
            {["smoking", "drinking", "pets", "fitness"].map((key) => (
              <Field
                key={key}
                label={`${key[0].toUpperCase() + key.slice(1)} preference · optional`}
                value={lifestyle[key] || ""}
                editable={!busy && data.plan !== "free"}
                onChangeText={(value) =>
                  setLifestyle((old) => ({ ...old, [key]: value.slice(0, 40) }))
                }
              />
            ))}
            <Button
              title="Clear additional filters"
              secondary
              disabled={busy}
              onPress={() => setLifestyle({})}
            />
          </View>
          <Button
            title="Save membership preferences"
            loading={busy}
            onPress={() => void perform(save)}
          />
          {data.plan === "free" && (
            <>
              <Text style={[s.body, { marginTop: 20 }]}>
                You can always switch Incognito off and clear additional
                filters. Plus and Premium enable these extras.
              </Text>
              <Button
                title="Explore Sangai plans"
                secondary
                onPress={() => router.push("/subscriptions")}
              />
            </>
          )}
          <View style={[s.card, { marginTop: 24, gap: 16 }]}>
            <Text accessibilityRole="header" style={s.h2}>
              Saved filter combinations
            </Text>
            <Text style={s.body}>
              Save your current basic discovery preferences together with these
              lifestyle filters.
            </Text>
            <Field
              label="Combination name"
              value={name}
              onChangeText={(value) => setName(value.slice(0, 60))}
              editable={!busy && data.plan !== "free"}
              placeholder="For example, weekends in Kathmandu"
            />
            <Button
              title="Save current filter combination"
              disabled={!name.trim() || data.plan === "free"}
              loading={busy}
              onPress={() =>
                void perform(async () => {
                  await save();
                  await st.request("/billing/filters", {
                    id: randomUUID(),
                    name: name.trim(),
                  });
                  setName("");
                })
              }
            />
            {data.saved.map((saved) => (
              <View key={saved.id} style={{ gap: 10, paddingVertical: 12 }}>
                <Text style={s.label}>{saved.name}</Text>
                <Button
                  title={`Apply ${saved.name}`}
                  secondary
                  disabled={busy || data.plan === "free"}
                  onPress={() =>
                    void perform(() =>
                      st.request(`/billing/filters/${saved.id}/apply`, {}),
                    )
                  }
                />
                <Button
                  title={`Delete ${saved.name}`}
                  secondary
                  disabled={busy}
                  onPress={() =>
                    void perform(() =>
                      st.request(
                        `/billing/filters/${saved.id}`,
                        undefined,
                        "DELETE",
                      ),
                    )
                  }
                />
              </View>
            ))}
          </View>
          {!!error && (
            <Text accessibilityRole="alert" style={[s.body, { marginTop: 20 }]}>
              {error}
            </Text>
          )}
        </>
      )}
    </Page>
  );
}
