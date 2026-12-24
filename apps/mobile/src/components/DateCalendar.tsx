import React, { useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { useTheme } from "../theme";
import { BottomSheet, Chip, Field, Icon, IconButton } from "./ui";

// Calendar dates stay in local time until the invitation is reviewed.
function dateKey(day: Date) {
  return [
    day.getFullYear(),
    String(day.getMonth() + 1).padStart(2, "0"),
    String(day.getDate()).padStart(2, "0"),
  ].join("-");
}
const describe = (day: Date) =>
  day.toLocaleDateString([], { dateStyle: "full" });

export function DateCalendar({
  value,
  onChange,
}: {
  value: string;
  onChange: (day: string) => void;
}) {
  const { C, s } = useTheme();
  const [manual, setManual] = useState(false);
  const [month, setMonth] = useState<Date | null>(null);
  const today = new Date();
  const tomorrow = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() + 1,
    12,
  );
  const parsed = new Date(value + "T12:00:00");
  const valid = Number.isFinite(parsed.getTime()) && dateKey(parsed) === value;
  const open = () => {
    const start = valid && value >= dateKey(today) ? parsed : today;
    setMonth(new Date(start.getFullYear(), start.getMonth(), 1, 12));
  };
  const select = (day: Date) => {
    onChange(dateKey(day));
    setMonth(null);
    setManual(false);
  };
  const start = month ?? today;
  const at = (day: number, offset = 0) =>
    new Date(start.getFullYear(), start.getMonth() + offset, day, 12);
  const offset = at(1).getDay();
  const length = at(0, 1).getDate();
  return (
    <>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Text style={s.label}>{manual ? "Enter a date" : "Date"}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            if (manual) open();
            else setManual(true);
          }}
          style={{ minHeight: 44, justifyContent: "center" }}
        >
          <Text style={s.link}>{manual ? "Open calendar" : "Type date"}</Text>
        </Pressable>
      </View>
      {manual ? (
        <Field
          label="Date · YYYY-MM-DD"
          value={value}
          onChangeText={onChange}
          placeholder="YYYY-MM-DD"
        />
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            valid ? `Open calendar, ${describe(parsed)}` : "Open calendar"
          }
          onPress={open}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            backgroundColor: pressed ? C.blush : C.surface,
            padding: 14,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: C.line,
            marginBottom: 12,
          })}
        >
          <Icon name="calendar-outline" color={C.brandTextOnTint} />
          <Text style={[s.body, { flex: 1, color: valid ? C.ink : C.muted }]}>
            {valid ? describe(parsed) : "Choose a date"}
          </Text>
          <Icon name="chevron-down" size={18} color={C.muted} />
        </Pressable>
      )}
      <View style={[s.wrap, { marginBottom: 20 }]}>
        <Chip
          label="Today"
          selected={value === dateKey(today)}
          onPress={() => select(today)}
        />
        <Chip
          label="Tomorrow"
          selected={value === dateKey(tomorrow)}
          onPress={() => select(tomorrow)}
        />
      </View>
      <BottomSheet
        title="Choose a date"
        visible={!!month}
        onClose={() => setMonth(null)}
      >
        <View
          style={{
            backgroundColor: C.surface,
            paddingVertical:8, marginHorizontal:-12,
            borderRadius: 20,
            borderWidth: 1,
            borderColor: C.line,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 8,
            }}
          >
            <IconButton
              name="chevron-back"
              label="Previous month"
              disabled={
                at(1).getTime() <=
                new Date(today.getFullYear(), today.getMonth(), 1, 12).getTime()
              }
              onPress={() => setMonth(at(1, -1))}
            />
            <Text
              accessibilityLiveRegion="polite"
              style={[s.h2, { fontSize: 16, flex: 1, textAlign: "center" }]}
            >
              {start.toLocaleDateString([], { month: "long", year: "numeric" })}
            </Text>
            <IconButton
              name="chevron-forward"
              label="Next month"
              disabled={start.getFullYear() === 9999 && start.getMonth() === 11}
              onPress={() => setMonth(at(1, 1))}
            />
          </View>
          <View style={{ flexDirection: "row", marginBottom: 6 }}>
            {Array.from({ length: 7 }, (_, i) => (
              <Text key={i} style={[s.small, { flex: 1, textAlign: "center" }]}>
                {at(1 - offset + i).toLocaleDateString([], {
                  weekday: "narrow",
                })}
              </Text>
            ))}
          </View>
          {Array.from(
            { length: Math.ceil((offset + length) / 7) },
            (_, week) => (
              <View key={week} style={{ flexDirection: "row" }}>
                {Array.from({ length: 7 }, (_, i) => {
                  const n = week * 7 + i + 1 - offset;
                  if (n < 1 || n > length)
                    return <View key={i} style={{ flex: 1 }} />;
                  const day = at(n);
                  const key = dateKey(day);
                  const past = key < dateKey(today);
                  const selected = key === value;
                  const isToday = key === dateKey(today);
                  return (
                    <Pressable
                      key={i}
                      accessibilityRole="button"
                      accessibilityLabel={describe(day)}
                      accessibilityState={{ disabled: past, selected }}
                      {...(Platform.OS === "web"
                        ? { "aria-pressed": selected }
                        : {})}
                      disabled={past}
                      onPress={() => select(day)}
                      style={{
                        flex: 1,
                        minHeight: 46,
                        justifyContent: "center",
                        alignItems: "center",
                      }}
                    >
                      {({ pressed }) => (
                        <View
                          style={{
                            width: "100%",
                            maxWidth: 40,
                            minHeight: 40,
                            justifyContent: "center",
                            borderRadius: 20,
                            backgroundColor: selected
                              ? C.primary
                              : pressed || isToday
                                ? C.blush
                                : "transparent",
                          }}
                        >
                          <Text
                            style={[
                              s.body,
                              {
                                textAlign: "center",
                                color: selected
                                  ? C.white
                                  : isToday
                                    ? C.brandTextOnTint
                                    : C.ink,
                                opacity: past ? 0.32 : 1,
                                fontWeight: isToday || selected ? "700" : "400",
                              },
                            ]}
                          >
                            {n}
                          </Text>
                        </View>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            ),
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => setMonth(new Date())}
          style={{
            minHeight: 48,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={s.link}>Back to this month</Text>
        </Pressable>
      </BottomSheet>
    </>
  );
}
