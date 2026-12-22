import React, { useState, useRef, useEffect } from "react";
import { AppState, Platform, Text, View } from "react-native";
import {
  RecordingPresets,
  useAudioRecorder,
  useAudioRecorderState,
  useAudioPlayer,
  useAudioPlayerStatus,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from "expo-audio";
import { apiHeaders, apiCredentials } from "../lib/auth";
import { sendMedia, removeTemporaryMedia } from "../lib/media";
import { useActions } from "../lib/store";
import { BottomSheet, Button, IconButton } from "./ui";
import { useTheme } from "../theme";

export function VoicePlayer({
  mediaId,
  uri,
  peaks = [],
}: {
  mediaId?: string;
  uri?: string;
  peaks?: number[];
}) {
  const { url, token } = useActions(),
    { s, C } = useTheme();
  const [src, setSrc] = useState(
      Platform.OS !== "web" && mediaId ? `${url}/v1/media/${mediaId}` : uri,
    ),
    [failed, setFailed] = useState(false);
  const [speed, setSpeed] = useState(1);
  useEffect(() => {
    if (!mediaId) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    const path = `${url}/v1/media/${mediaId}`;
    if (Platform.OS === "web") {
      void fetch(path, {
        headers: apiHeaders(token),
        credentials: apiCredentials,
        signal: controller.signal,
      })
        .then(async (response) => {
          if (!response.ok) throw new Error();
          const blob = await response.blob();
          if (!controller.signal.aborted) {
            objectUrl = URL.createObjectURL(blob);
            setSrc(objectUrl);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) setFailed(true);
        });
    }
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [mediaId, url, token]);
  const source = React.useMemo(
    () =>
      src
        ? {
            uri: src,
            ...(mediaId && Platform.OS !== "web"
              ? { headers: apiHeaders(token) }
              : {}),
          }
        : null,
    [src, token, mediaId],
  );
  const player = useAudioPlayer(source);
  const status = useAudioPlayerStatus(player);
  useEffect(() => {
    const listener = AppState.addEventListener("change", (v) => {
      if (v !== "active") player.pause();
    });
    return () => listener.remove();
  }, [player]);
  if (failed) return <Text style={s.small}>Voice note unavailable</Text>;
  const seconds = Math.floor(
    (status.playing ? status.currentTime : status.duration) || 0,
  );
  return (
    <View style={[s.row, { gap: 4 }]}>
      <IconButton
        label={status.playing ? "Pause voice note" : "Play voice note"}
        name={status.playing ? "pause" : "play"}
        disabled={!src}
        onPress={async () => {
          try {
            if (status.playing) player.pause();
            else {
              if (status.currentTime >= status.duration - 0.05)
                await player.seekTo(0);
              player.play();
            }
          } catch {
            setFailed(true);
          }
        }}
      />
      <View
        style={{ flex: 1, flexDirection: "row", gap: 2, alignItems: "center" }}
      >
        {Array.from({ length: 28 }, (_, i) => (
          <View
            key={i}
            style={{
              flex: 1,
              borderRadius: 3,
              height: 4 + 22 * (peaks[i] ?? 0.18),
              backgroundColor:
                i / 28 < status.currentTime / status.duration
                  ? C.primary
                  : C.muted,
            }}
          />
        ))}
      </View>
      <Text style={s.meta}>
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
      </Text>
      <Text
        accessibilityRole="button"
        style={[s.small, { padding: 9 }]}
        onPress={() => {
          const v = speed === 2 ? 1 : speed + 0.5;
          player.setPlaybackRate(v);
          setSpeed(v);
        }}
      >
        {speed}×
      </Text>
    </View>
  );
}

export function VoiceNote({
  target,
  onCancel,
  onSent,
}: {
  target: string;
  onCancel: () => void;
  onSent: (id: string) => void;
}) {
  const st = useActions(),
    { s } = useTheme();
  const rec = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    isMeteringEnabled: true,
  });
  const state = useAudioRecorderState(rec, 150);
  const [uri, setUri] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [client] = useState(() => "voice-" + Date.now());
  const abort = useRef(new AbortController()),
    sent = useRef("");
  const stop = React.useCallback(async () => {
    try {
      await rec.stop();
      if (rec.uri) setUri(rec.uri);
      else setError("Try recording again.");
    } catch {
      setError("Couldn’t finish recording.");
    } finally {
      void setAudioModeAsync({ allowsRecording: false });
    }
  }, [rec]);
  useEffect(() => {
    let alive = true;
    const control = (abort.current = new AbortController());
    void (async () => {
      if (!(await requestRecordingPermissionsAsync()).granted)
        throw new Error("Allow microphone access to record a voice note.");
      if (!alive) return;
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await rec.prepareToRecordAsync();
      if (alive) rec.record();
      else await rec.stop();
    })().catch((e) => {
      if (alive) setError(e.message || "Microphone unavailable.");
    });
    const listener = AppState.addEventListener("change", (v) => {
      if (v !== "active" && rec.isRecording) void stop();
    });
    return () => {
      alive = false;
      listener.remove();
      control.abort();
      if (rec.isRecording) void rec.stop().catch(() => {});
      void setAudioModeAsync({ allowsRecording: false });
    };
  }, [rec, stop]);
  useEffect(() => {
    if (state.isRecording && state.durationMillis >= 59000) {
      const t = setTimeout(() => void stop(), 0);
      return () => clearTimeout(t);
    }
  }, [state.durationMillis, state.isRecording, stop]);
  useEffect(
    () => () => {
      if (uri) void removeTemporaryMedia(uri);
    },
    [uri],
  );
  const send = async () => {
    if (!uri || !st.token || busy) return;
    setBusy(true);
    setError("");
    try {
      if (!sent.current)
        sent.current = (
          await sendMedia(
            st.url,
            st.token,
            {
              uri,
              width: 0,
              height: 0,
              mimeType: Platform.OS === "web" ? "audio/webm" : "audio/mp4",
              fileName: Platform.OS === "web" ? "note.webm" : "note.m4a",
            },
            () => {},
            abort.current.signal,
          )
        ).id;
      if (abort.current.signal.aborted) return;
      const msg = await st.request(`/chat/${target}`, {
        clientId: client,
        body: "",
        mediaId: sent.current,
      });
      if (!abort.current.signal.aborted) onSent(msg.id);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <BottomSheet visible title="Voice note" onClose={onCancel}>
      <View style={{ gap: 12 }}>
        {!!error && <Text style={s.body}>{error}</Text>}
        {uri ? (
          <>
            <VoicePlayer uri={uri} />
            <Button
              title={busy ? "Sending…" : "Send voice note"}
              disabled={busy}
              onPress={() => void send()}
            />
          </>
        ) : (
          !error && (
            <>
              <Text style={s.body}>
                {state.isRecording
                  ? `Recording · ${Math.floor(state.durationMillis / 1000)}s / 60s`
                  : "Preparing microphone…"}
              </Text>
              <Button
                title="Stop and preview"
                disabled={!state.isRecording}
                onPress={() => void stop()}
              />
            </>
          )
        )}
        <Button title="Discard" secondary onPress={onCancel} />
      </View>
    </BottomSheet>
  );
}
