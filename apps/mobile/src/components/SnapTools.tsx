import React from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Icon, type IconName } from "./Icon";
import type { PhotoTool } from "../lib/editorDocument";

export const modes = [
  {
    title: "View once",
    icon: "eye-outline",
    detail: "Disappears after opening",
  },
  {
    title: "One replay",
    icon: "refresh-outline",
    detail: "Replay once right away",
  },
  {
    title: "Keep in chat",
    icon: "chatbubble-outline",
    detail: "Stays in the conversation",
  },
] as const;
export type Panel = "mode" | "timer" | "video" | null;

function Tool({
  label,
  icon,
  active,
  press,
  badge,
}: {
  label: string;
  icon: IconName;
  active?: boolean;
  press: () => void;
  badge?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={active === undefined ? {} : { expanded: active }}
      onPress={press}
      style={({ pressed }) => [
        styles.tool,
        (active || pressed) && styles.active,
      ]}
    >
      <Icon name={icon} color={active ? "#42182a" : "white"} size={23} />
      {badge && <Text style={styles.badge}>{badge}</Text>}
    </Pressable>
  );
}

export function SnapTools({
  video,
  mode,
  setMode,
  seconds,
  setSeconds,
  panel,
  setPanel,
  edit,
  children,
}: {
  video: boolean;
  mode: number;
  setMode: (i: number) => void;
  seconds: number;
  setSeconds: (n: number) => void;
  panel: Panel;
  setPanel: (p: Panel) => void;
  edit: (t: PhotoTool) => void;
  children?: React.ReactNode;
}) {
  const toggle = (id: Panel) => setPanel(panel === id ? null : id);
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {panel && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss tools"
          onPress={() => setPanel(null)}
          style={StyleSheet.absoluteFill}
        />
      )}
      <View style={styles.stack} pointerEvents="box-none">
        {panel && (
          <ScrollView
            key={panel}
            style={[
              styles.popover,
              panel === "timer" && { width: 174 },
              panel === "video" && { width: 288 },
            ]}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 8 }}
          >
            <View style={styles.heading}>
              <Text style={styles.title}>
                {panel === "mode"
                  ? "Viewing options"
                  : panel === "timer"
                    ? "Photo timer"
                    : "Edit video"}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close tools"
                onPress={() => setPanel(null)}
                style={styles.tool}
              >
                <Icon name="close" size={20} color="white" />
              </Pressable>
            </View>
            {panel === "mode"
              ? modes.map(({ title, icon, detail }, i) => (
                  <Pressable
                    key={title}
                    accessibilityRole="button"
                    accessibilityLabel={title}
                    accessibilityState={{ selected: mode === i }}
                    {...(Platform.OS === "web"
                      ? { "aria-pressed": mode === i }
                      : {})}
                    onPress={() => {
                      setMode(i);
                      setPanel(null);
                    }}
                    style={({ pressed }) => [
                      styles.item,
                      (pressed || mode === i) && styles.selected,
                    ]}
                  >
                    <Icon
                      name={icon}
                      color={mode === i ? "#ffb9cc" : "white"}
                      size={20}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.choice}>{title}</Text>
                      <Text style={styles.hint}>{detail}</Text>
                    </View>
                    {mode === i && (
                      <Icon name="checkmark" color="#ffb9cc" size={18} />
                    )}
                  </Pressable>
                ))
              : panel === "timer"
                ? [3, 5, 10, 30].map((n) => (
                    <Pressable
                      key={n}
                      accessibilityRole="button"
                      accessibilityLabel={n + " seconds"}
                      accessibilityState={{ selected: seconds === n }}
                      {...(Platform.OS === "web"
                        ? { "aria-pressed": seconds === n }
                        : {})}
                      onPress={() => {
                        setSeconds(n);
                        setPanel(null);
                      }}
                      style={({ pressed }) => [
                        styles.item,
                        (pressed || seconds === n) && styles.selected,
                      ]}
                    >
                      <Text style={[styles.choice, { flex: 1 }]}>
                        {n} seconds
                      </Text>
                      {n === seconds && (
                        <Icon name="checkmark" color="#ffb9cc" size={18} />
                      )}
                    </Pressable>
                  ))
                : children}
          </ScrollView>
        )}
        <ScrollView
          style={styles.rail}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ alignItems: "center", paddingVertical: 4 }}
        >
          {video ? (
            <Tool
              label="Edit video"
              icon="cut-outline"
              active={panel === "video"}
              press={() => toggle("video")}
            />
          ) : (
            <>
              <Tool
                label="Add text to photo"
                icon="text-outline"
                press={() => edit("Text")}
              />
              <Tool
                label="Add stickers"
                icon="happy-outline"
                press={() => edit("Stickers")}
              />
              <Tool
                label="Draw on photo"
                icon="pencil-outline"
                press={() => edit("Draw")}
              />
              <Tool
                label="Edit photo"
                icon="color-filter-outline"
                press={() => edit("Filters")}
              />
            </>
          )}
          <View style={styles.rule} />
          <Tool
            label="Viewing options"
            icon={modes[mode].icon}
            active={panel === "mode"}
            press={() => toggle("mode")}
          />
          {!video && mode !== 2 && (
            <Tool
              label={`Photo timer, ${seconds} seconds`}
              icon="timer-outline"
              badge={seconds + "s"}
              active={panel === "timer"}
              press={() => toggle("timer")}
            />
          )}
        </ScrollView>
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  stack: {
    position: "absolute",
    top: 8,
    right: 12,
    left: 12,
    bottom: 8,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "flex-end",
    gap: 10,
  },
  tool: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  active: { backgroundColor: "#ffd4df" },
  badge: {
    position: "absolute",
    bottom: 0,
    right: 0,
    overflow: "hidden",
    backgroundColor: "#ffd4df",
    color: "#451327",
    fontWeight: "700",
    fontSize: 11,
    borderRadius: 10,
    paddingHorizontal: 4,
  },
  rail: {
    backgroundColor: "rgba(21,16,23,0.74)",
    borderColor: "#ffffff38",
    borderWidth: 1,
    borderRadius: 28,
    width: 54,
    flexGrow: 0,
    flexShrink: 0,
    maxHeight: "100%",
  },
  rule: {
    width: 26,
    height: 1,
    backgroundColor: "#ffffff40",
    marginVertical: 5,
  },
  popover: {
    flexGrow: 0,
    flexShrink: 1,
    maxHeight: "100%",
    width: 246,
    borderRadius: 22,
    backgroundColor: "rgba(27,22,30,0.97)",
    borderColor: "#ffffff30",
    borderWidth: 1,
  },
  heading: { flexDirection: "row", alignItems: "center", paddingLeft: 10 },
  title: {
    fontFamily: "SangaiDM",
    color: "white",
    fontSize: 16,
    fontWeight: "700",
    flex: 1,
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 12,
    gap: 10,
    minHeight: 46,
    borderRadius: 15,
  },
  selected: { backgroundColor: "#523040" },
  choice: {
    fontFamily: "SangaiDM",
    fontSize: 15,
    color: "white",
    fontWeight: "600",
  },
  hint: {
    fontFamily: "SangaiDM",
    fontSize: 12,
    color: "#e2d3dc",
    marginTop: 3,
  },
});
