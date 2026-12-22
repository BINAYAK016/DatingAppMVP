import React, { useEffect, useRef, useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { ImagePickerAsset } from "expo-image-picker";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEventListener } from "expo";
import { useActions } from "../lib/store";
import { pickMedia, releasePickedMedia } from "../lib/media";
import { uploadMedia } from "../lib/uploadMedia";
import { ChatCamera } from "./ChatCamera";
import { PhotoEditor } from "./PhotoEditor";
import { Icon } from "./ui";
import { LinearGradient } from "expo-linear-gradient";
import { SnapTools, modes, type Panel } from "./SnapTools";
import type { PhotoTool } from "../lib/editorDocument";
const defaults = {
  turn: 0,
  mute: false,
  square: false,
  start: 0,
  end: 30,
  text: "",
};
type Edits = typeof defaults;
// Expo Video exposes these playback controls as writable native properties.
function seek(
  player: ReturnType<typeof useVideoPlayer>,
  seconds: number,
  mute: boolean,
) {
  player.muted = mute;
  player.currentTime = seconds;
}
function Clip({
  uri,
  edit,
  onDuration,
}: {
  uri: string;
  edit: Edits;
  onDuration: (duration: number) => void;
}) {
  const player = useVideoPlayer(uri, (p) => {
    p.timeUpdateEventInterval = 0.1;
    p.loop = true;
  });
  useEventListener(player, "sourceLoad", (e) => {
    if (Number.isFinite(e.duration) && e.duration > 0)
      onDuration(Math.min(30, e.duration));
  });
  // The web player reports metadata at readyToPlay without a sourceLoad event.
  useEventListener(player, "statusChange", ({ status }) => {
    if (
      status === "readyToPlay" &&
      Number.isFinite(player.duration) &&
      player.duration > 0
    )
      onDuration(Math.min(30, player.duration));
  });
  useEventListener(player, "timeUpdate", ({ currentTime }) => {
    if (currentTime >= edit.end || currentTime < edit.start - 0.1)
      seek(player, edit.start, edit.mute);
  });
  useEffect(() => {
    seek(player, edit.start, edit.mute);
  }, [edit.mute, edit.start, player]);
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <View
        style={[
          {
            overflow: "hidden",
            height: "100%",
            width: "100%",
            maxHeight: "100%",
            maxWidth: "100%",
          },
          edit.square && { aspectRatio: 1, width: undefined },
        ]}
      >
        <VideoView
          player={player}
          style={{ flex: 1, transform: [{ rotate: edit.turn * 90 + "deg" }] }}
          contentFit={edit.square ? "cover" : "contain"}
          nativeControls
        />
        {!!edit.text && (
          <Text
            style={{
              position: "absolute",
              alignSelf: "center",
              top: "70%",
              color: "white",
              backgroundColor: "#0009",
              padding: 6,
            }}
          >
            {edit.text}
          </Text>
        )}
      </View>
    </View>
  );
}

function VideoTools({
  edit,
  change,
  duration,
}: {
  edit: Edits;
  change: (next: Edits) => void;
  duration: number;
}) {
  const end = Math.min(edit.end, duration);
  return (
    <View style={{ gap: 8 }}>
      <View style={[css.row, { flexWrap: "wrap" }]}>
        {[
          "Rotate",
          edit.square ? "Original" : "Square",
          edit.mute ? "Unmute" : "Mute",
          "Reset",
        ].map((v, i) => (
          <Pressable
            key={v}
            accessibilityRole="button"
            accessibilityLabel={v}
            style={[css.pill, { paddingHorizontal: 0, width: 44 }]}
            onPress={() =>
              change(
                i === 0
                  ? { ...edit, turn: (edit.turn + 1) % 4 }
                  : i === 1
                    ? { ...edit, square: !edit.square }
                    : i === 2
                      ? { ...edit, mute: !edit.mute }
                      : defaults,
              )
            }
          >
            <Icon
              color="white"
              name={
                i === 0
                  ? "refresh-outline"
                  : i === 1
                    ? edit.square
                      ? "expand-outline"
                      : "crop-outline"
                    : i === 2
                      ? edit.mute
                        ? "volume-high-outline"
                        : "volume-mute-outline"
                      : "reload-outline"
              }
              size={21}
            />
          </Pressable>
        ))}
      </View>
      <View style={{ gap: 6 }}>
        {(["start", "end"] as const).map((k) => (
          <View key={k} style={css.row}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={"Decrease " + k}
              onPress={() =>
                change(
                  k === "start"
                    ? { ...edit, start: Math.max(0, edit.start - 0.5) }
                    : {
                        ...edit,
                        end: Math.min(
                          duration,
                          Math.max(edit.start + 0.5, end - 0.5),
                        ),
                      },
                )
              }
              style={[css.pill, { minWidth: 44, minHeight: 44 }]}
            >
              <Text style={css.text}>−</Text>
            </Pressable>
            <Text style={css.text}>
              {k === "start" ? "In" : "Out"}{" "}
              {(k === "start" ? edit.start : end).toFixed(1)}s
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={"Increase " + k}
              onPress={() =>
                change(
                  k === "start"
                    ? {
                        ...edit,
                        start: Math.max(
                          0,
                          Math.min(end - 0.5, edit.start + 0.5),
                        ),
                      }
                    : { ...edit, end: Math.min(duration, end + 0.5) },
                )
              }
              style={[css.pill, { minWidth: 44, minHeight: 44 }]}
            >
              <Text style={css.text}>+</Text>
            </Pressable>
          </View>
        ))}
      </View>
      <TextInput
        style={css.input}
        placeholder="Text on video"
        placeholderTextColor="#c5bac0"
        value={edit.text}
        maxLength={48}
        onChangeText={(text) => change({ ...edit, text })}
      />
    </View>
  );
}
export function ChatMedia({
  target,
  name,
  initial,
  onCancel,
  onSent,
}: {
  target: string;
  name: string;
  initial: "camera" | ImagePickerAsset;
  onCancel: () => void;
  onSent: (id: string) => void;
}) {
  const st = useActions();
  const compact = useWindowDimensions().width < 365;
  const [asset, setAsset] = useState<ImagePickerAsset | null>(
    initial === "camera" ? null : initial,
  );
  const [mode, setMode] = useState(initial === "camera" ? 0 : 2);
  const [seconds, setSeconds] = useState(5),
    [editing, setEditing] = useState<PhotoTool | null>(null),
    [panel, setPanel] = useState<Panel>(null),
    [duration, setDuration] = useState(30),
    [edit, change] = useState(defaults);
  const [caption, setCaption] = useState(""),
    [error, setError] = useState(""),
    [progress, setProgress] = useState("");
  const controller = useRef<AbortController | null>(null),
    active = useRef(true),
    [key] = useState(
      () => "media-" + Date.now() + "-" + Math.random().toString(36).slice(2),
    );
  const saved = useRef<{ id: string; identity: string } | null>(null);
  const video = asset?.type === "video";
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      controller.current?.abort();
    };
  }, []);
  useEffect(
    () => () => {
      if (asset) releasePickedMedia(asset);
    },
    [asset],
  );
  const gallery = async () => {
    try {
      const r = await pickMedia(
        { mediaTypes: ["images", "videos"], quality: 1, videoMaxDuration: 30 },
        false,
      );
      if (!r.canceled) {
        if (active.current) setAsset(r.assets[0]);
        else releasePickedMedia(r.assets[0]);
      }
    } catch (e: any) {
      setError(e.message);
    }
  };
  const send = async () => {
    if (!asset || !st.token || controller.current) return;
    if (video && (asset.duration || 0) > 30000) {
      setError("Choose a video up to 30 seconds.");
      return;
    }
    const control = (controller.current = new AbortController());
    setError("");
    setProgress("Preparing…");
    try {
      const identity = JSON.stringify([asset.uri, edit, mode]);
      if (saved.current?.identity !== identity) {
        const upload = await uploadMedia(
          st.url,
          st.token,
          asset,
          (v) =>
            setProgress(
              v >= 1 ? "Processing…" : `Uploading ${Math.round(v * 100)}%`,
            ),
          control.signal,
          video ? JSON.stringify(edit) : undefined,
        );
        saved.current = { id: upload.id, identity };
      }
      if (control.signal.aborted) return;
      setProgress("Sending…");
      const base = { clientId: key, mediaId: saved.current.id };
      const sent =
        mode === 2
          ? await st.request(`/chat/${target}`, { ...base, body: caption })
          : await st.request(`/snaps/${target}`, {
              ...base,
              caption,
              seconds: video ? 30 : seconds,
              replay: mode === 1,
            });
      if (active.current) onSent(sent.id);
    } catch (e: any) {
      if (active.current) setError(e.message);
    } finally {
      controller.current = null;
      if (active.current) setProgress("");
    }
  };
  const back = () => {
    if (panel) {
      setPanel(null);
      return;
    }
    if (editing) {
      setEditing(null);
      return;
    }
    if (asset && initial === "camera" && !progress) {
      setAsset(null);
      setDuration(30);
      change(defaults);
      setError("");
      return;
    }
    onCancel();
  };
  const viewing = modes[mode];
  const openEditor = (tool: PhotoTool) => {
    setPanel(null);
    setEditing(tool);
  };
  return (
    <Modal visible animationType="slide" onRequestClose={back}>
      <SafeAreaView style={{ flex: 1, backgroundColor: "#141116" }}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={css.page}
        >
          {editing && asset ? (
            <PhotoEditor
              asset={asset}
              initialTool={editing}
              cancel={() => setEditing(null)}
              done={(photo) => {
                setAsset(photo);
                setEditing(null);
              }}
            />
          ) : (
            <>
              <View
                style={[css.stage, !asset && { backgroundColor: "#100e13" }]}
              >
                {asset && !video && (
                  <>
                    <Image
                      accessible={false}
                      blurRadius={32}
                      source={{ uri: asset.uri }}
                      style={[StyleSheet.absoluteFill, { opacity: 0.62 }]}
                    />
                    <Image
                      source={{ uri: asset.uri }}
                      resizeMode="contain"
                      accessibilityLabel="Photo preview"
                      style={StyleSheet.absoluteFill}
                    />
                    <LinearGradient
                      pointerEvents="none"
                      colors={[
                        "#120c16ab",
                        "#120c1600",
                        "#120c1600",
                        "#120c16c9",
                      ]}
                      locations={[0, 0.18, 0.73, 1]}
                      style={StyleSheet.absoluteFill}
                    />
                  </>
                )}
                <View
                  pointerEvents="box-none"
                  style={[
                    css.header,
                    !asset && {
                      position: "absolute",
                      top: 0,
                      left: 0,
                      right: 0,
                      zIndex: 5,
                    },
                  ]}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Close camera"
                    disabled={progress === "Sending…"}
                    style={css.close}
                    onPress={back}
                  >
                    <Icon
                      name={
                        asset && initial === "camera" ? "arrow-back" : "close"
                      }
                      color="white"
                      size={24}
                    />
                  </Pressable>
                  <View style={css.to}>
                    <Icon
                      name="lock-closed-outline"
                      size={14}
                      color="#ffe4ec"
                    />
                    <Text numberOfLines={1} style={css.name}>
                      To {name}
                    </Text>
                  </View>
                  <View style={{ width: 44 }} />
                </View>
                {!asset ? (
                  <>
                    {!!error && (
                      <Text accessibilityRole="alert" style={css.error}>
                        {error}
                      </Text>
                    )}
                    <ChatCamera
                      gallery={() => void gallery()}
                      onAsset={setAsset}
                    />
                  </>
                ) : (
                  <>
                    <View style={{ flex: 1, minHeight: 0 }}>
                      {video && (
                        <Clip
                          uri={asset.uri}
                          edit={edit}
                          onDuration={setDuration}
                        />
                      )}
                      {!progress && (
                        <SnapTools
                          {...{
                            video,
                            mode,
                            setMode,
                            seconds,
                            setSeconds,
                            panel,
                            setPanel,
                          }}
                          edit={openEditor}
                        >
                          <VideoTools
                            edit={edit}
                            change={change}
                            duration={duration}
                          />
                        </SnapTools>
                      )}
                    </View>
                    <View style={css.caption}>
                      <Icon
                        name="chatbubble-ellipses-outline"
                        size={19}
                        color="#ffe4ec"
                      />
                      <TextInput
                        style={css.captionInput}
                        editable={!progress}
                        accessibilityLabel="A little caption"
                        placeholderTextColor="#f5eaf0"
                        placeholder="Add a caption…"
                        value={caption}
                        maxLength={140}
                        onFocus={() => setPanel(null)}
                        onChangeText={setCaption}
                      />
                      {!!caption && !progress && (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Clear caption"
                          onPress={() => setCaption("")}
                          style={css.clear}
                        >
                          <Icon name="close-circle" size={20} color="#ddd1da" />
                        </Pressable>
                      )}
                    </View>
                  </>
                )}
              </View>
              {asset && (
                <View style={css.footer}>
                  {!!error && (
                    <Text accessibilityRole="alert" style={css.error}>
                      {error}
                    </Text>
                  )}
                  <View style={[css.row, { justifyContent: "space-between" }]}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={
                        panel === "mode"
                          ? "Close viewing options"
                          : viewing.title
                      }
                      accessibilityState={{ expanded: panel === "mode" }}
                      disabled={!!progress}
                      style={[css.row, { minHeight: 48, flexShrink: 1 }]}
                      onPress={() => setPanel(panel === "mode" ? null : "mode")}
                    >
                      <Icon name={viewing.icon} color="#ffbbcf" size={21} />
                      <Text style={[css.mode, compact && { fontSize: 14 }]}>
                        {viewing.title}
                        {mode !== 2 && !video ? ` · ${seconds}s` : ""}
                      </Text>
                      {!compact && (
                        <Icon name="chevron-down" size={14} color="#e0ced7" />
                      )}
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      disabled={!!progress}
                      onPress={() => {
                        setPanel(null);
                        void send();
                      }}
                      style={({ pressed }) => [
                        css.send,
                        compact && { paddingHorizontal: 14 },
                        pressed && { opacity: 0.78 },
                      ]}
                    >
                      <Text style={css.sendLabel}>
                        {progress ||
                          (mode === 2 ? "Send to chat" : "Send snap")}
                      </Text>
                      {!compact && !progress && (
                        <Icon name="arrow-forward" color="#3c1322" size={20} />
                      )}
                    </Pressable>
                  </View>
                  <Text style={css.notice}>
                    {mode === 2
                      ? "Stays in your conversation."
                      : "Expires unopened after 24h · Screenshots are possible."}
                  </Text>
                </View>
              )}
            </>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
const css = StyleSheet.create({
  page: {
    flex: 1,
    paddingVertical: 4,
    width: "100%",
    maxWidth: 600,
    alignSelf: "center",
  },
  stage: {
    flex: 1,
    borderRadius: 26,
    overflow: "hidden",
    backgroundColor: "#211b23",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 4,
    gap: 8,
  },
  close: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#19121caa",
    borderWidth: 1,
    borderColor: "#ffffff35",
  },
  to: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: "#19121ca8",
    flexShrink: 1,
  },
  name: {
    flexShrink: 1,
    fontFamily: "SangaiDM",
    color: "white",
    fontSize: 14,
    fontWeight: "600",
  },
  caption: {
    margin: 14,
    marginTop: 4,
    paddingLeft: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: "#ffffff40",
    backgroundColor: "#17101ab5",
  },
  captionInput: {
    fontFamily: "SangaiDM",
    fontSize: 16,
    color: "white",
    flex: 1,
    minWidth: 0,
    paddingVertical: 12,
    paddingRight: 10,
    minHeight: 48,
  },
  clear: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  footer: { paddingHorizontal: 14, paddingTop: 14, paddingBottom: 8, gap: 10 },
  mode: {
    fontFamily: "SangaiDM",
    fontSize: 15,
    fontWeight: "600",
    color: "#fff2f7",
    flexShrink: 1,
  },
  send: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 26,
    paddingHorizontal: 20,
    backgroundColor: "#ffb4ca",
  },
  sendLabel: {
    fontFamily: "SangaiDM",
    fontSize: 16,
    fontWeight: "700",
    color: "#3c1322",
  },
  notice: {
    fontFamily: "SangaiDM",
    fontSize: 12,
    lineHeight: 17,
    color: "#d0c2cc",
    textAlign: "center",
  },
  error: { color: "#ffb4ca", textAlign: "center", paddingVertical: 6 },
  row: {
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6,
  },
  text: { color: "white", fontSize: 13, textAlign: "center" },
  pill: {
    borderRadius: 28,
    paddingHorizontal: 13,
    minHeight: 42,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#342d36",
  },
  input: {
    padding: 12,
    borderRadius: 20,
    color: "white",
    backgroundColor: "#302931",
    fontSize: 16,
  },
});
