import React, { useEffect, useRef, useState } from "react";
import {
  AppState,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  CameraView,
  useCameraPermissions,
  useMicrophonePermissions,
} from "expo-camera";
import type { ImagePickerAsset } from "expo-image-picker";
import { Icon, type IconName } from "./Icon";
import { LinearGradient } from "expo-linear-gradient";

function CameraTool({
  name,
  label,
  press,
  active = false,
  disabled = false,
  badge,
}: {
  name: IconName;
  label: string;
  press: () => void;
  active?: boolean;
  disabled?: boolean;
  badge?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      accessibilityState={{ disabled, selected: active }}
      onPress={press}
      style={({ pressed }) => [
        css.tool,
        (active || pressed) && css.active,
        disabled && { opacity: 0.4 },
      ]}
    >
      <Icon name={name} color={active ? "#421629" : "white"} size={24} />
      {badge && <Text style={css.badge}>{badge}</Text>}
    </Pressable>
  );
}

export function ChatCamera({
  onAsset,
  gallery,
  selfieOnly = false,
}: {
  onAsset: (asset: ImagePickerAsset) => void;
  gallery: () => void;
  selfieOnly?: boolean;
}) {
  const [permission, ask] = useCameraPermissions();
  const [mic, askMic] = useMicrophonePermissions();
  const [front, setFront] = useState(selfieOnly),
    [flash, setFlash] = useState(false),
    [zoom, setZoom] = useState(0);
  const [error, setError] = useState(""),
    [ready, setReady] = useState(false),
    [active, setActive] = useState(true),
    [video, setVideo] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [cameraAttempt, retryCamera] = useState(0);
  const webVideo = useRef<HTMLVideoElement>(null);
  const ref = useRef<CameraView>(null),
    recording = useRef(false),
    held = useRef(false),
    taking = useRef(false),
    alive = useRef(true);
  const webRecord = useRef<MediaRecorder | null>(null),
    pinch = useRef(0);
  const [focus, setFocus] = useState(false);
  const [grid, setGrid] = useState(false),
    [delay, setDelay] = useState(0),
    [count, setCount] = useState(0),
    [expanded, setExpanded] = useState(false);
  const [canFlash, setCanFlash] = useState(Platform.OS !== "web");
  const [canZoom, setCanZoom] = useState(Platform.OS !== "web");
  const countdown = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopCountdown = () => {
    if (countdown.current) clearInterval(countdown.current);
    countdown.current = null;
    setCount(0);
  };
  useEffect(() => {
    alive.current = true;
    const listener = AppState.addEventListener("change", (v) => {
      setActive(v === "active");
      if (v !== "active") {
        stopCountdown();
        held.current = false;
        if (webRecord.current?.state === "recording") webRecord.current.stop();
        else if (recording.current) ref.current?.stopRecording();
        setReady(false);
      }
    });
    return () => {
      alive.current = false;
      if (countdown.current) clearInterval(countdown.current);
      listener.remove();
      if (webRecord.current?.state === "recording") webRecord.current.stop();
    };
  }, []);
  const asked = useRef(false);
  useEffect(() => {
    if (
      permission &&
      !asked.current &&
      !permission.granted &&
      permission.canAskAgain
    ) {
      asked.current = true;
      void ask().catch(() =>
        setError(
          selfieOnly
            ? "Camera unavailable. Check camera permissions."
            : "Camera unavailable. Try the gallery.",
        ),
      );
    }
  }, [permission, ask, selfieOnly]);
  useEffect(() => {
    if (Platform.OS !== "web" || !active || !permission?.granted) return;
    const player = webVideo.current;
    if (!player) return;
    let cancelled = false,
      stream: MediaStream | undefined;
    const open = async () => {
      // Some devices need a short interval to release a camera before reopening.
      for (let attempt = 0; attempt < 3; attempt++) {
        if (cancelled) return;
        try {
          const media = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: front ? "user" : "environment" },
              width: { min: 320, ideal: 1280 },
              height: { min: 240, ideal: 720 },
            },
          });
          if (cancelled || !player.isConnected) {
            media.getTracks().forEach((track) => track.stop());
            return;
          }
          stream = media;
          player.srcObject = media;
          await player.play();
          if (!cancelled) {
            setReady(true);
            setError("");
          }
          return;
        } catch (e: any) {
          stream?.getTracks().forEach((track) => track.stop());
          if (cancelled) return;
          if (player.srcObject === stream) player.srcObject = null;
          if (
            attempt === 2 ||
            !["NotReadableError", "AbortError"].includes(e.name)
          )
            throw e;
          await new Promise((resolve) =>
            setTimeout(resolve, 250 * (attempt + 1)),
          );
        }
      }
    };
    // Skip transient mounts when someone backs out of the preview and
    // immediately closes the camera. Starting two streams can lock the lens.
    const start = setTimeout(
      () =>
        void open().catch(() => {
          if (!cancelled)
            setError(
              selfieOnly
                ? "Camera unavailable. Check access and try again."
                : "Camera unavailable. Try again or choose from your gallery.",
            );
        }),
      100,
    );
    return () => {
      clearTimeout(start);
      cancelled = true;
      if (player.srcObject === stream) {
        player.pause();
        player.srcObject = null;
      }
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [front, active, permission?.granted, cameraAttempt, selfieOnly]);
  useEffect(() => {
    const stream = webVideo.current?.srcObject;
    if (Platform.OS !== "web" || !(stream instanceof MediaStream)) return;
    const track = stream.getVideoTracks()[0];
    const caps = track?.getCapabilities?.() as MediaTrackCapabilities & {
      torch?: boolean;
      zoom?: { min: number; max: number };
    };
    setCanFlash(!!caps?.torch);
    setCanZoom(!!caps?.zoom);
    const advanced: Record<string, boolean | number> = {};
    if (caps?.torch) advanced.torch = flash;
    if (caps?.zoom)
      advanced.zoom = caps.zoom.min + zoom * (caps.zoom.max - caps.zoom.min);
    if (Object.keys(advanced).length)
      void track.applyConstraints({ advanced: [advanced] }).catch(() => {});
  }, [ready, front, zoom, flash]);
  const take = async () => {
    if (
      !ready ||
      taking.current ||
      video ||
      (!ref.current && !webVideo.current)
    )
      return;
    taking.current = true;
    try {
      const el = webVideo.current;
      if (Platform.OS === "web" && el) {
        const canvas = document.createElement("canvas");
        // Match the visible cover crop without saving anything outside the frame.
        const aspect = selfieOnly
          ? el.videoWidth / el.videoHeight
          : el.clientWidth / el.clientHeight;
        canvas.width = Math.round(
          Math.min(el.videoWidth, el.videoHeight * aspect),
        );
        canvas.height = Math.round(
          Math.min(el.videoHeight, el.videoWidth / aspect),
        );
        canvas
          .getContext("2d")!
          .drawImage(
            el,
            (el.videoWidth - canvas.width) / 2,
            (el.videoHeight - canvas.height) / 2,
            canvas.width,
            canvas.height,
            0,
            0,
            canvas.width,
            canvas.height,
          );
        onAsset({
          uri: canvas.toDataURL("image/jpeg", 0.92),
          width: canvas.width,
          height: canvas.height,
          type: "image",
          mimeType: "image/jpeg",
        });
        return;
      }
      const photo = await ref.current!.takePictureAsync({ quality: 0.9 });
      if (alive.current && photo)
        onAsset({ ...photo, type: "image", mimeType: "image/jpeg" });
    } catch {
      setError("Couldn’t capture. Try again.");
    } finally {
      taking.current = false;
    }
  };
  const capture = () => {
    if (countdown.current) return stopCountdown();
    if (!delay) return void take();
    let remaining = delay;
    setCount(remaining);
    countdown.current = setInterval(() => {
      if (--remaining > 0) return setCount(remaining);
      stopCountdown();
      if (alive.current) void take();
    }, 1000);
  };
  const release = () => {
    held.current = false;
    if (webRecord.current?.state === "recording") webRecord.current.stop();
    else if (recording.current) ref.current?.stopRecording();
  };
  const record = async () => {
    if (taking.current || !ready || video) return;
    held.current = true;
    setError("");
    try {
      if (!mic?.granted && !(await askMic()).granted) {
        setError("Allow microphone access for video.");
        return;
      }
      if (!held.current || !alive.current) {
        setError("Hold again to record.");
        return;
      }
      setSeconds(0);
      setVideo(true);
    } catch {
      setError("Microphone unavailable.");
    }
  };
  useEffect(() => {
    if (!video) return;
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000);
    const limit = setTimeout(release, 29500);
    const start = setTimeout(
      async () => {
        try {
          if (!held.current || (!ref.current && !webVideo.current)) return;
          let asset: ImagePickerAsset | undefined;
          if (Platform.OS === "web") {
            const el = webVideo.current;
            if (
              !el?.srcObject ||
              !(el.srcObject instanceof MediaStream) ||
              !window.MediaRecorder
            )
              throw new Error();
            const audio = await navigator.mediaDevices.getUserMedia({
              audio: true,
            });
            try {
              if (!held.current || !alive.current) return;
              const recorder = new MediaRecorder(
                new MediaStream([
                  ...el.srcObject.getVideoTracks(),
                  ...audio.getAudioTracks(),
                ]),
              );
              webRecord.current = recorder;
              const data: Blob[] = [];
              const result = await new Promise<Blob>((resolve, reject) => {
                recorder.ondataavailable = (e) => data.push(e.data);
                recorder.onerror = reject;
                recorder.onstop = () =>
                  resolve(
                    new Blob(data, { type: recorder.mimeType.split(";")[0] }),
                  );
                recorder.start();
              });
              if (!alive.current) return;
              asset = {
                uri: URL.createObjectURL(result),
                width: el.videoWidth,
                height: el.videoHeight,
                type: "video",
                mimeType: result.type,
                fileSize: result.size,
              };
            } finally {
              audio.getTracks().forEach((track) => track.stop());
            }
          } else {
            recording.current = true;
            const v = await ref.current!.recordAsync({
              maxDuration: 30,
              maxFileSize: 19000000,
            });
            if (v)
              asset = {
                uri: v.uri,
                width: 0,
                height: 0,
                type: "video",
                mimeType: "video/mp4",
              };
          }
          if (asset && alive.current) onAsset(asset);
        } catch {
          if (alive.current)
            setError("Recording unavailable. Try again or choose a video.");
        } finally {
          recording.current = false;
          webRecord.current = null;
          if (alive.current) setVideo(false);
        }
      },
      Platform.OS === "web" ? 0 : 250,
    );
    return () => {
      clearTimeout(start);
      clearTimeout(limit);
      clearInterval(timer);
    };
  }, [video, onAsset]);
  return (
    <View style={{ flex: 1 }}>
      <View
        nativeID="chat-viewfinder"
        style={{
          flex: 1,
          overflow: "hidden",
          borderRadius: 22,
          backgroundColor: "#221e25",
          justifyContent: "center",
        }}
      >
        {active && permission?.granted ? (
          Platform.OS === "web" ? (
            <video
              ref={webVideo}
              muted
              playsInline
              autoPlay
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                position: "absolute",
                inset: 0,
                transform: front ? "scaleX(-1)" : "none",
              }}
            />
          ) : (
            <CameraView
              key={cameraAttempt}
              ref={ref}
              style={StyleSheet.absoluteFill}
              mode={video ? "video" : "picture"}
              facing={front ? "front" : "back"}
              flash={flash ? "on" : "off"}
              enableTorch={flash && video && !front}
              autofocus={focus ? "on" : "off"}
              zoom={zoom}
              videoQuality="720p"
              onCameraReady={() => setReady(true)}
              onMountError={() =>
                setError("Camera unavailable. Choose from your gallery.")
              }
            />
          )
        ) : (
          <Pressable
            onPress={() =>
              void ask().catch(() => setError("Camera unavailable."))
            }
          >
            <Text style={[css.note, { marginHorizontal: 48 }]}>
              {permission?.canAskAgain
                ? "Allow camera access"
                : selfieOnly
                  ? "Enable camera access in Settings."
                  : "Enable the camera in Settings or choose from your gallery."}
            </Text>
          </Pressable>
        )}
        {permission?.granted && (
          <View
            style={StyleSheet.absoluteFill}
            onTouchStart={(e) => {
              const [a, b] = e.nativeEvent.touches;
              if (b)
                pinch.current = Math.hypot(
                  a.pageX - b.pageX,
                  a.pageY - b.pageY,
                );
              else {
                setFocus(true);
                setTimeout(() => setFocus(false), 700);
              }
            }}
            onTouchMove={(e) => {
              const [a, b] = e.nativeEvent.touches;
              if (!b || !canZoom) return;
              const distance = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
              if (pinch.current)
                setZoom((z) =>
                  Math.max(
                    0,
                    Math.min(0.8, z + (distance - pinch.current) / 500),
                  ),
                );
              pinch.current = distance;
            }}
          />
        )}
        <LinearGradient
          pointerEvents="none"
          colors={["#0a071065", "transparent", "transparent", "#0a0710cf"]}
          locations={[0, 0.21, 0.6, 1]}
          style={StyleSheet.absoluteFill}
        />
        {grid && (
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {(["33.33%", "66.67%"] as const).map((at) => (
              <React.Fragment key={at}>
                <View
                  style={{
                    position: "absolute",
                    top: at,
                    height: 1,
                    width: "100%",
                    backgroundColor: "#ffffff66",
                  }}
                />
                <View
                  style={{
                    position: "absolute",
                    left: at,
                    width: 1,
                    height: "100%",
                    backgroundColor: "#ffffff66",
                  }}
                />
              </React.Fragment>
            ))}
          </View>
        )}
        {!!count && (
          <Text accessibilityLiveRegion="polite" style={css.count}>
            {count}
          </Text>
        )}
        {video ? (
          <Text style={css.recording}>
            <Icon name="ellipse" size={12} color="#fff"/> 0:{String(seconds).padStart(2, "0")}
          </Text>
        ) : (
          ready &&
          !count &&
          !selfieOnly && (
            <View style={css.rail}>
              {canFlash && !front && (
                <CameraTool
                  label={flash ? "Disable flash" : "Enable flash"}
                  name={flash ? "flash" : "flash-off-outline"}
                  active={flash}
                  press={() => setFlash((v) => !v)}
                />
              )}
              <CameraTool
                label={"Shutter timer, " + (delay ? delay + " seconds" : "off")}
                name="timer-outline"
                badge={delay ? delay + "s" : undefined}
                active={!!delay}
                press={() => setDelay((n) => (n === 0 ? 3 : n === 3 ? 10 : 0))}
              />
              <CameraTool
                label={grid ? "Hide grid" : "Show grid"}
                name="grid-outline"
                active={grid}
                press={() => setGrid((v) => !v)}
              />
              {canZoom && (
                <CameraTool
                  name={expanded ? "chevron-up" : "chevron-down"}
                  label={expanded ? "Hide zoom" : "Show zoom"}
                  press={() => setExpanded((v) => !v)}
                />
              )}
              {canZoom && expanded && (
                <>
                  <CameraTool
                    name="add"
                    label="Zoom in"
                    disabled={zoom >= 0.8}
                    press={() => setZoom((z) => Math.min(0.8, z + 0.1))}
                  />
                  <CameraTool
                    name="remove"
                    label="Zoom out"
                    disabled={zoom <= 0}
                    press={() => setZoom((z) => Math.max(0, z - 0.1))}
                  />
                </>
              )}
            </View>
          )
        )}
        <View style={css.dock} pointerEvents="box-none">
          {!!error && (
            <View style={css.alert}>
              <Text style={css.note} accessibilityRole="alert">
                {error}
              </Text>
              {permission?.granted && (
                <CameraTool
                  name="refresh"
                  label="Retry camera"
                  press={() => {
                    setError("");
                    setReady(false);
                    retryCamera((v) => v + 1);
                  }}
                />
              )}
            </View>
          )}
          <View style={css.actions}>
            <View style={{ opacity: selfieOnly || video || count ? 0 : 1 }}>
              <CameraTool
                name="images-outline"
                label="Open gallery"
                disabled={video || selfieOnly || !!count}
                press={gallery}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={count ? "Cancel timer" : "Take photo"}
              disabled={!ready}
              accessibilityHint={
                selfieOnly ? "Capture your selfie" : "Hold to record video"
              }
              onPress={capture}
              onLongPress={
                selfieOnly || count ? undefined : () => void record()
              }
              onPressOut={release}
              delayLongPress={300}
              style={({ pressed }) => [
                css.shutter,
                !ready && { opacity: 0.5 },
                (video || pressed) && { borderColor: "#ff99b1" },
              ]}
            >
              <View style={[css.core, (video || !!count) && css.stop]} />
            </Pressable>
            <View style={{ opacity: selfieOnly || video || count ? 0 : 1 }}>
              <CameraTool
                name="camera-reverse-outline"
                label="Flip camera"
                disabled={selfieOnly || video || !!count}
                press={() => {
                  setReady(false);
                  setFront((v) => !v);
                  setFlash(false);
                  setZoom(0);
                }}
              />
            </View>
          </View>
          <Text style={css.note}>
            {selfieOnly
              ? "Look straight at the camera in good light."
              : video
                ? "Release to finish"
                : count
                  ? "Tap to cancel"
                  : "Tap for photo  ·  Hold for video"}
          </Text>
        </View>
      </View>
    </View>
  );
}
const css = StyleSheet.create({
  note: {
    color: "white",
    textAlign: "center",
    fontSize: 14,
    lineHeight: 19,
    textShadowColor: "#000",
    textShadowRadius: 4,
  },
  count: {
    fontSize: 82,
    fontWeight: "600",
    color: "white",
    textAlign: "center",
    textShadowColor: "#0008",
    textShadowRadius: 12,
  },
  recording: {
    position: "absolute",
    top: 74,
    alignSelf: "center",
    backgroundColor: "#be3150",
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 7,
    color: "white",
    fontWeight: "600",
    overflow: "hidden",
  },
  rail: { position: "absolute", top: 72, right: 12, gap: 6 },
  tool: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "#16121cb5",
    borderColor: "#ffffff38",
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    fontWeight: "700",
    fontSize: 12,
    backgroundColor: "#ffb4ca",
    color: "#431325",
    borderRadius: 9,
    paddingHorizontal: 4,
    overflow: "hidden",
  },
  active: { backgroundColor: "#ffccdd" },
  dock: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingBottom: 20,
    paddingHorizontal: 24,
    gap: 14,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    width: "100%",
    maxWidth: 360,
    alignSelf: "center",
  },
  shutter: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderColor: "white",
    borderWidth: 4,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0c08152b",
  },
  core: { width: 66, height: 66, borderRadius: 33, backgroundColor: "white" },
  stop: { width: 35, height: 35, borderRadius: 10, backgroundColor: "#ff526c" },
  alert: {
    backgroundColor: "#17131ded",
    padding: 12,
    gap: 8,
    borderRadius: 22,
    alignItems: "center",
  },
});
