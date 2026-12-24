import { useFocusEffect } from "expo-router";
import React, { useCallback, useRef, useState } from "react";
import { Linking, Platform, Text, TextInput, View } from "react-native";
import * as Location from "expo-location";
import { useTheme } from "../theme";
import { CITIES } from "../lib/types";
import { isForeground, listenForResume } from "../lib/lifecycle";
import { useStore } from "../lib/store";
import { BottomSheet, Button, Chip, Icon, IconButton } from "./ui";

// Public city centres only. Resolve a suggestion in memory, never in the API.
const centres: Record<string, [number, number]> = {
  Kathmandu: [27.717, 85.324],
  Bhaktapur: [27.672, 85.43],
  Lalitpur: [27.664, 85.318],
  Pokhara: [28.21, 83.986],
  Sydney: [-33.869, 151.209],
  Melbourne: [-37.814, 144.963],
  Perth: [-31.95, 115.86],
  Brisbane: [-27.47, 153.026],
};
function nearbyCity({
  latitude,
  longitude,
}: {
  latitude: number;
  longitude: number;
}) {
  let result = "",
    distance = 35;
  for (const city of CITIES) {
    const centre = centres[city];
    if (!centre) continue;
    const km =
      111 *
      Math.hypot(
        latitude - centre[0],
        (longitude - centre[1]) * Math.cos((latitude * Math.PI) / 180),
      );
    if (km < distance) {
      result = city;
      distance = km;
    }
  }
  return result;
}
export async function suggestArea() {
  if (Platform.OS === "web") {
    return new Promise<string>((resolve, reject) =>
      navigator.geolocation.getCurrentPosition(
        (position) => resolve(nearbyCity(position.coords)),
        reject,
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
      ),
    );
  }
  if (!(await Location.requestForegroundPermissionsAsync()).granted)
    throw Error();
  const position = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Low,
  });
  return nearbyCity(position.coords);
}

export function MapSuggestions({ city }: { city: string }) {
  const { s } = useTheme();
  const [failed, setFailed] = useState(false);
  const find = async (kind: string) => {
    setFailed(false);
    const query =
      kind +
      " in " +
      city +
      (["Kathmandu", "Bhaktapur", "Lalitpur", "Pokhara"].includes(city)
        ? ", Nepal"
        : ", Australia");
    try {
      await Linking.openURL(
        "https://www.google.com/maps/search/?api=1&query=" +
          encodeURIComponent(query),
      );
    } catch {
      setFailed(true);
    }
  };
  return (
    <View style={{ gap: 8, marginTop: 10 }}>
      <Text style={s.small}>Explore {city} in Google Maps</Text>
      <View style={s.wrap}>
        {["Cafés", "Parks", "Restaurants"].map((kind) => (
          <Button
            key={kind}
            compact
            secondary
            icon="open-outline"
            title={kind}
            onPress={() => void find(kind)}
          />
        ))}
      </View>
      {failed && (
        <Text accessibilityRole="alert" style={s.small}>
          Couldn’t open Google Maps.
        </Text>
      )}
    </View>
  );
}

export function NearbyChooser({
  area,
  change,
  compact = false,
  pin = false,
  addPlace,
  disabled = false,
}: {
  area: string | null;
  compact?: boolean;
  pin?: boolean;
  addPlace?: (place: string) => boolean;
  disabled?: boolean;
  change: (area: string | null) => void;
}) {
  const { C, s } = useTheme();
  const [open, setOpen] = useState(false),
    [chosen, setChosen] = useState(""),
    [busy, setBusy] = useState(false),
    [hint, setHint] = useState(""),
    [cafe, setCafe] = useState(false),
    [place, setPlace] = useState("");
  const attempt = useRef(0);
  const close = () => {
    attempt.current++;
    setOpen(false);
    setBusy(false);
    setHint("");
    setCafe(false);
    setPlace("");
    setChosen("");
  };
  const start = () => {
    setChosen(area || "");
    setOpen(true);
  };
  const permission = async () => {
    const id = ++attempt.current;
    setBusy(true);
    setHint("");
    try {
      const city = await suggestArea();
      if (attempt.current !== id) return;
      setChosen(city);
      setHint(
        city
          ? "Suggested " + city + ". Confirm or choose another area."
          : "No supported city nearby. Choose an area yourself.",
      );
    } catch {
      if (attempt.current === id)
        setHint("Location unavailable. You can still choose an area yourself.");
    } finally {
      if (attempt.current === id) setBusy(false);
    }
  };
  const maps = async () => {
    const query = place.trim() || "cafés";
    try {
      await Linking.openURL(
        "https://www.google.com/maps/search/?api=1&query=" +
          encodeURIComponent(query + (chosen ? " in " + chosen : " near me")),
      );
    } catch {
      setHint("Couldn’t open Google Maps. You can still type a café name.");
    }
  };
  return (
    <>
      {pin ? (
        <IconButton
          name={area ? "location" : "location-outline"}
          label={area ? "Change location" : "Choose an approximate area"}
          disabled={disabled}
          onPress={start}
          size={25}
        />
      ) : compact ? (
        <Button
          title="Check if you’re nearby"
          disabled={disabled}
          compact
          secondary
          icon="location-outline"
          onPress={start}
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
            onPress={() => (area ? change(null) : start())}
          />
        </View>
      )}
      <BottomSheet
        visible={open}
        onClose={close}
        title={pin ? "Add a location" : "Nearby right now"}
      >
        {pin && (
          <View style={[s.row, { marginBottom: 16 }]}>
            <Chip
              label="Area"
              selected={!cafe}
              onPress={() => {
                setCafe(false);
                setHint("");
              }}
            />
            <Chip
              label="Café or place"
              selected={cafe}
              onPress={() => {
                attempt.current++;
                setBusy(false);
                setCafe(true);
                setHint("");
              }}
            />
          </View>
        )}
        {cafe ? (
          <View style={{ gap: 14 }}>
            <Text style={s.body}>
              Find a public spot in Google Maps, then enter its name here. Only
              the name you add to your caption stays on the post. This won’t
              turn on Nearby.
            </Text>
            <TextInput
              accessibilityLabel="Public place name"
              value={place}
              maxLength={60}
              onChangeText={setPlace}
              placeholder="Café or park name"
              placeholderTextColor={C.muted}
              style={{
                ...s.body,
                color: C.ink,
                backgroundColor: C.surface,
                padding: 14,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: C.line,
              }}
            />
            <Button
              title="Find cafés in Google Maps"
              icon="open-outline"
              secondary
              onPress={() => void maps()}
            />
            {!!hint && <Text style={s.small}>{hint}</Text>}
            <Button
              title="Add name to caption"
              disabled={!place.trim() || disabled}
              onPress={() => {
                if (addPlace?.(place.trim())) close();
              }}
            />
          </View>
        ) : (
          <>
            <Text style={[s.body, { marginBottom: 16 }]}>
              Only current matches can see your area for up to 2 hours. Never an
              address, distance or exact location. Suggestions stay on your
              device until you confirm.
            </Text>
            <Button
              title="Suggest my area"
              secondary
              icon="navigate-outline"
              loading={busy}
              disabled={busy}
              onPress={() => void permission()}
            />
            {!!hint && (
              <Text
                accessibilityLiveRegion="polite"
                style={[s.small, { marginTop: 10 }]}
              >
                {hint}
              </Text>
            )}
            <View style={[s.wrap, { marginVertical: 18 }]}>
              {CITIES.map((city) => (
                <Chip
                  key={city}
                  label={city}
                  selected={city === chosen}
                  onPress={() => {
                    attempt.current++;
                    setBusy(false);
                    setHint("");
                    setChosen(city);
                  }}
                />
              ))}
            </View>
            <Button
              title={
                chosen
                  ? pin
                    ? "Add " + chosen + " to moment"
                    : "Share " + chosen + " with matches"
                  : "Choose an area"
              }
              disabled={busy || !chosen || disabled}
              onPress={() => {
                change(chosen);
                close();
              }}
            />
            <View style={{ height: 10 }} />
            <Button
              title={
                area
                  ? pin
                    ? "Remove area"
                    : "Turn off nearby"
                  : "Keep location private"
              }
              secondary
              onPress={() => {
                if (area) change(null);
                close();
              }}
            />
          </>
        )}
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
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      const load = () =>
        request("/nearby" + (peer ? "?peer=" + peer : "?scope=presence"))
          .then((d) => {
            if (alive) setData(d);
          })
          .catch(() => {
            if (alive) setData(null);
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
    }, [peer, request]),
  );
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
          <MapSuggestions city={data.area} />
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
