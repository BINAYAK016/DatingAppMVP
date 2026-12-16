import React, { useEffect, useState } from "react";
import { Platform, Text, View } from "react-native";
import * as Location from "expo-location";
import { useTheme } from "../theme";
import { CITIES } from "../lib/types";
import { useStore } from "../lib/store";
import { BottomSheet, Button, Chip, Icon, IconButton } from "./ui";

export function NearbyChooser({
  area,
  change,
  compact = false,
  disabled = false,
}: {
  area: string | null;
  compact?: boolean;
  disabled?: boolean;
  change: (area: string | null) => void;
}) {
  const { C, s } = useTheme();
  const [open, setOpen] = useState(false),
    [chosen, setChosen] = useState(CITIES[0]),
    [busy, setBusy] = useState(false),
    [hint, setHint] = useState("");
  const permission = async () => {
    setBusy(true);
    try {
      if (Platform.OS === "web") {
        if (!navigator.geolocation) throw Error();
        await new Promise<void>((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(() => resolve(), reject, {
            enableHighAccuracy: false,
            timeout: 10000,
            maximumAge: 60000,
          }),
        );
      } else {
        const p = await Location.requestForegroundPermissionsAsync();
        if (!p.granted) throw Error();
      }
      setHint(
        "Access allowed. Confirm a broad area below. Precise coordinates are never sent to Sangai.",
      );
    } catch {
      setHint(
        "Location access is unavailable. You can still choose and confirm a broad area yourself.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {compact ? (
        <Button
          title="Check if you’re nearby"
          disabled={disabled}
          compact
          secondary
          icon="location-outline"
          onPress={() => setOpen(true)}
        />
      ) : (
        <View
          style={{
            backgroundColor: C.surface,
            borderWidth: 1,
            borderColor: C.line,
            borderRadius: 18,
            padding: 16,
            gap: 10,
            marginVertical: 12,
          }}
        >
          <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
            <Icon name="location-outline" color={C.brandTextOnTint} />
            <Text style={[s.label, { flex: 1 }]}>Nearby right now</Text>
          </View>
          <Text style={s.small}>
            {area
              ? area + " · shared with matches for up to 2 hours"
              : "Off · your current area stays private."}
          </Text>
          <Button
            title={area ? "Turn off nearby" : "Choose an approximate area"}
            disabled={disabled}
            secondary
            onPress={() => (area ? change(null) : setOpen(true))}
          />
        </View>
      )}
      <BottomSheet
        visible={open}
        onClose={() => setOpen(false)}
        title="Share a little, safely"
      >
        <Text style={[s.body, { marginBottom: 16 }]}>
          Only current matches can see your confirmed area and a nearby
          suggestion in chat. Never an address, distance or exact location.
          Sharing expires after 2 hours.
        </Text>
        <Button
          title="Allow location access"
          secondary
          loading={busy}
          disabled={busy}
          onPress={() => void permission()}
        />
        {!!hint && (
          <Text
            accessibilityLiveRegion="polite"
            style={[s.small, { marginVertical: 12 }]}
          >
            {hint}
          </Text>
        )}
        <Text style={[s.label, { marginTop: 16, marginBottom: 12 }]}>
          Confirm your approximate area
        </Text>
        <View style={[s.wrap, { marginBottom: 20 }]}>
          {CITIES.map((a) => (
            <Chip
              key={a}
              label={a}
              selected={chosen === a}
              onPress={() => setChosen(a)}
            />
          ))}
        </View>
        <Button
          title={"Share " + chosen + " with matches"}
          onPress={() => {
            change(chosen);
            setOpen(false);
          }}
        />
        <Button
          title="Keep location private"
          secondary
          onPress={() => setOpen(false)}
        />
      </BottomSheet>
    </>
  );
}
export function NearbyControl({ peer }: { peer?: string }) {
  const st = useStore(),
    { C, s } = useTheme();
  const request = st.request;
  const [data, setData] = useState<any>(null);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () =>
      request("/nearby" + (peer ? "?peer=" + peer : ""))
        .then((d) => {
          if (alive) setData(d);
        })
        .catch(() => {
          if (alive) setData(null);
        });
    void load();
    const timer = setInterval(() => void load(), 30000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [peer, request]);
  if (peer && !data) return null;
  return (
    <View>
      {data?.nearby && (
        <View
          style={{
            padding: 14,
            borderRadius: 16,
            backgroundColor: C.peach,
            marginBottom: 10,
          }}
        >
          <Text style={s.label}>You’re both around {data.area}</Text>
          <Text style={s.small}>
            A coffee in a public place could be a lovely next step. Approximate
            area only.
          </Text>
        </View>
      )}
      {peer && !data?.mine && !dismissed && (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 12,
            paddingVertical: 4,
            gap: 8,
          }}
        >
          <NearbyChooser
            compact
            area={null}
            change={(area) => {
              void request("/nearby", {
                enabled: !!area,
                area: area || undefined,
                confirmed: !!area,
              })
                .then(() => request("/nearby?peer=" + peer))
                .then(setData)
                .catch((e: any) => st.toast(e.message));
            }}
          />
          <IconButton
            name="close"
            label="Dismiss nearby suggestion"
            size={18}
            onPress={() => setDismissed(true)}
          />
        </View>
      )}
      {!peer && (
        <NearbyChooser
          area={data?.mine?.area || null}
          change={(area) => {
            void st
              .request("/nearby", {
                enabled: !!area,
                area: area || undefined,
                confirmed: !!area,
              })
              .then(() => setData({ mine: area ? { area } : null }))
              .catch((e: any) => st.toast(e.message));
          }}
        />
      )}
    </View>
  );
}
