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
import { Icon } from "./ui";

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
  useEffect(() => {
    alive.current = true;
    const listener = AppState.addEventListener("change", (v) => {
      setActive(v === "active");
      if (v !== "active") {
        held.current = false;
        if (webRecord.current?.state === "recording") webRecord.current.stop();
        else if (recording.current) ref.current?.stopRecording();
        setReady(false);
      }
    });
    return () => {
      alive.current = false;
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
    let cancelled = false,
      stream: MediaStream | undefined;
    const open = async () => {
      let media: MediaStream | undefined;
      // Some devices need a short interval to release a camera before reopening.
      for (let attempt = 0; attempt < 3; attempt++) {
        if (cancelled) return;
        try {
          media = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: front ? "user" : "environment" },
              width: { min: 320, ideal: 1280 },
              height: { min: 240, ideal: 720 },
            },
          });
          break;
        } catch (e: any) {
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
      if (!media) return;
      if (cancelled || !webVideo.current) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = media;
      webVideo.current.srcObject = media;
      await webVideo.current.play();
      if (!cancelled) {
        setReady(true);
        setError("");
      }
    };
    void open().catch(() => {
      if (!cancelled)
        setError(
          selfieOnly
            ? "Camera unavailable. Check access and try again."
            : "Camera unavailable. Try again or choose from your gallery.",
        );
    });
    return () => {
      cancelled = true;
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
        canvas.width = el.videoWidth;
        canvas.height = el.videoHeight;
        canvas.getContext("2d")!.drawImage(el, 0, 0);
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
    <View style={{ flex: 1, gap: 12 }}>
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
            <Text style={css.note}>
              {permission?.canAskAgain
                ? "Allow camera access"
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
              if (!b) return;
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
        {video ? (
          <Text style={css.note}>● 0:{String(seconds).padStart(2, "0")}</Text>
        ) : (
          <View style={{ position: "absolute", top: 8, right: 8 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={flash ? "Disable flash" : "Enable flash"}
              style={css.tool}
              onPress={() => setFlash((v) => !v)}
            >
              <Icon
                name={flash ? "flash" : "flash-off-outline"}
                color="white"
                size={24}
              />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Flip camera"
              style={css.tool}
              onPress={() => {
                setReady(false);
                setFront((v) => !v);
                setFlash(false);
              }}
            >
              <Icon name="camera-reverse-outline" size={25} color="white" />
            </Pressable>
          </View>
        )}
      </View>
      <Text style={css.note}>
        {error ||
          (selfieOnly
            ? "Look straight at the camera in good light."
            : video
              ? "Release to finish"
              : "Tap for photo  ·  Hold for video")}
      </Text>
      {!!error && permission?.granted && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Retry camera"
          onPress={() => {
            setError("");
            setReady(false);
            retryCamera((v) => v + 1);
          }}
          style={{ alignSelf: "center", padding: 12 }}
        >
          <Text style={css.note}>Retry camera</Text>
        </Pressable>
      )}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-evenly",
          paddingBottom: 18,
        }}
      >
        <Pressable
          accessibilityLabel="Open gallery"
          accessibilityRole="button"
          disabled={video || selfieOnly}
          onPress={gallery}
          style={[css.tool, selfieOnly && { opacity: 0 }]}
        >
          <Icon name="images-outline" color="white" size={26} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Take photo"
          disabled={!ready}
          accessibilityHint={
            selfieOnly ? "Capture your selfie" : "Hold to record video"
          }
          onPress={() => void take()}
          onLongPress={selfieOnly ? undefined : () => void record()}
          onPressOut={release}
          delayLongPress={300}
          style={{
            borderWidth: 3,
            padding: 5,
            borderColor: "#fff",
            borderRadius: 49,
          }}
        >
          <View
            style={{
              height: 58,
              width: 58,
              borderRadius: 32,
              backgroundColor: video ? "#dc5372" : "white",
            }}
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change zoom"
          style={css.tool}
          onPress={() => setZoom((z) => (z > 0.4 ? 0 : z + 0.25))}
        >
          <Text style={css.note}>
            {zoom ? Math.round(zoom * 100) + "%" : "1×"}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
const css = StyleSheet.create({
  note: { color: "white", textAlign: "center", fontSize: 14, lineHeight: 21 },
  tool: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "#342c36a0",
    alignItems: "center",
    justifyContent: "center",
    margin: 4,
  },
});
