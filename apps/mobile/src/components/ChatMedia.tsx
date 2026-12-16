import React, { useEffect, useRef, useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { ImagePickerAsset } from "expo-image-picker";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEventListener } from "expo";
import { useStore } from "../lib/store";
import { pickMedia, releasePickedMedia } from "../lib/media";
import { uploadMedia } from "../lib/uploadMedia";
import { ChatCamera } from "./ChatCamera";
import { PhotoEditor } from "./PhotoEditor";
import { Icon } from "./ui";
const options = ["View once", "One replay", "Keep in chat"] as const;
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
  change,
}: {
  uri: string;
  edit: Edits;
  change: (next: Edits) => void;
}) {
  const player = useVideoPlayer(uri, (p) => {
    p.timeUpdateEventInterval = 0.1;
    p.loop = true;
  });
  const [duration, setDuration] = useState(30);
  useEventListener(player, "sourceLoad", (e) => {
    if (Number.isFinite(e.duration) && e.duration > 0)
      setDuration(Math.min(30, e.duration));
  });
  useEventListener(player, "timeUpdate", ({ currentTime }) => {
    if (currentTime >= edit.end || currentTime < edit.start - 0.1)
      seek(player, edit.start, edit.mute);
  });
  useEffect(() => {
    seek(player, edit.start, edit.mute);
  }, [edit.mute, edit.start, player]);
  const end = Math.min(edit.end, duration);
  return (
    <>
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
      <ScrollView
        horizontal
        style={{ flexGrow: 0 }}
        contentContainerStyle={css.row}
      >
        {[
          "Rotate",
          edit.square ? "Original" : "Square",
          edit.mute ? "Unmute" : "Mute",
          "Reset",
        ].map((v, i) => (
          <Pressable
            key={v}
            accessibilityRole="button"
            style={css.pill}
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
            <Text style={css.text}>{v}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={css.row}>
        {(["start", "end"] as const).map((k) => (
          <View key={k} style={css.row}>
            <Pressable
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
              style={css.pill}
            >
              <Text style={css.text}>−</Text>
            </Pressable>
            <Text style={css.text}>
              {k === "start" ? "In" : "Out"}{" "}
              {(k === "start" ? edit.start : end).toFixed(1)}s
            </Text>
            <Pressable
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
              style={css.pill}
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
    </>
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
  const st = useStore();
  const [asset, setAsset] = useState<ImagePickerAsset | null>(
    initial === "camera" ? null : initial,
  );
  const [mode, setMode] = useState(initial === "camera" ? 0 : 2);
  const [seconds, setSeconds] = useState(5),
    [editing, setEditing] = useState(false),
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
    if (editing) {
      setEditing(false);
      return;
    }
    if (asset && initial === "camera" && !progress) {
      setAsset(null);
      change(defaults);
      setError("");
      return;
    }
    onCancel();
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
              cancel={() => setEditing(false)}
              done={(photo) => {
                setAsset(photo);
                setEditing(false);
              }}
            />
          ) : (
            <>
              <View style={[css.row, { justifyContent: "space-between" }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close camera"
                  style={css.pill}
                  onPress={back}
                >
                  <Icon
                    name={
                      asset && initial === "camera" ? "arrow-back" : "close"
                    }
                    color="white"
                    size={22}
                  />
                </Pressable>
                <Text
                  style={[
                    css.text,
                    { fontSize: 17, fontWeight: "600", flex: 1 },
                  ]}
                  numberOfLines={1}
                >
                  To {name}
                </Text>
                {asset && !video && !progress && (
                  <Pressable
                    accessibilityRole="button"
                    style={css.pill}
                    onPress={() => setEditing(true)}
                  >
                    <Text style={css.text}>Edit photo</Text>
                  </Pressable>
                )}
              </View>
              {!!error && (
                <Text style={[css.text, { color: "#ffb2be" }]}>{error}</Text>
              )}
              {!asset ? (
                <ChatCamera gallery={() => void gallery()} onAsset={setAsset} />
              ) : (
                <>
                  {video ? (
                    <Clip uri={asset.uri} edit={edit} change={change} />
                  ) : (
                    <Image
                      source={{ uri: asset.uri }}
                      resizeMode="contain"
                      accessibilityLabel="Photo preview"
                      style={{ flex: 1, borderRadius: 20 }}
                    />
                  )}
                  <TextInput
                    style={css.input}
                    editable={!progress}
                    accessibilityLabel="A little caption"
                    placeholderTextColor="#c5bac0"
                    placeholder="Add a caption…"
                    value={caption}
                    maxLength={140}
                    onChangeText={setCaption}
                  />
                  <View style={css.row}>
                    {options.map((title, index) => (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ selected: mode === index }}
                        key={title}
                        disabled={!!progress}
                        onPress={() => setMode(index)}
                        style={[
                          css.pill,
                          { flex: 1, paddingHorizontal: 3 },
                          mode === index && { backgroundColor: "#fce1e6" },
                        ]}
                      >
                        <Text
                          style={[
                            css.text,
                            mode === index && {
                              color: "#60243a",
                              fontWeight: "600",
                            },
                          ]}
                        >
                          {title}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  {mode !== 2 && !video && (
                    <View style={css.row}>
                      <Text style={css.text}>Photo timer</Text>
                      {[3, 5, 10, 30].map((n) => (
                        <Pressable
                          key={n}
                          accessibilityRole="button"
                          accessibilityState={{ selected: n === seconds }}
                          onPress={() => setSeconds(n)}
                          style={[
                            css.pill,
                            n === seconds && { backgroundColor: "#a0405f" },
                          ]}
                        >
                          <Text style={css.text}>{n}s</Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                  <Text style={[css.text, { fontSize: 12, color: "#e2d2da" }]}>
                    {mode === 2
                      ? "Stays in your conversation."
                      : mode === 1
                        ? "One immediate replay · Screenshots are possible."
                        : "View once · Expires unopened after 24h · Screenshots are possible."}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    disabled={!!progress}
                    onPress={() => void send()}
                    style={[
                      css.pill,
                      { backgroundColor: "#a63858", minHeight: 52 },
                    ]}
                  >
                    <Text
                      style={[css.text, { fontSize: 16, fontWeight: "700" }]}
                    >
                      {progress || (mode === 2 ? "Send to chat" : "Send snap")}
                    </Text>
                  </Pressable>
                </>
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
    padding: 12,
    gap: 10,
    width: "100%",
    maxWidth: 600,
    alignSelf: "center",
  },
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
