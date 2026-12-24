import { useImperativeHandle, useRef, useState, type Ref } from "react";
import {
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
} from "react-native";
import type { ImagePickerAsset } from "expo-image-picker";
import {
  avatarRect,
  centered,
  framePhoto,
  maxZoom,
  type CropRect,
  type Framing,
} from "../lib/profileCrop";
import { useTheme } from "../theme";
import { Icon, IconButton } from "./ui";

const formats = ["Square", "Portrait", "Original"] as const;
type Format = (typeof formats)[number];

function FramedImage({
  photo,
  rect,
  width,
}: {
  photo: ImagePickerAsset;
  rect: CropRect;
  width: number;
}) {
  const scale = width / rect.width;
  return (
    <Image
      source={{ uri: photo.uri }}
      fadeDuration={0}
      resizeMode="contain"
      accessible={false}
      style={{
        position: "absolute",
        width: photo.width * scale,
        height: photo.height * scale,
        left: -rect.originX * scale,
        top: -rect.originY * scale,
      }}
    />
  );
}

function contact({ nativeEvent: e }: GestureResponderEvent) {
  const [a, b] = e.touches;
  if (!a || !b)
    return { x: a?.pageX ?? e.pageX, y: a?.pageY ?? e.pageY, distance: 0 };
  return {
    x: (a.pageX + b.pageX) / 2,
    y: (a.pageY + b.pageY) / 2,
    localX: (a.locationX + b.locationX) / 2,
    localY: (a.locationY + b.locationY) / 2,
    distance: Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY),
  };
}

export function ProfilePhotoCropper({
  photo,
  avatar,
  disabled,
  remove,
  cropRef,
  onGesture,
}: {
  photo: ImagePickerAsset;
  avatar: boolean;
  disabled: boolean;
  remove: () => void;
  cropRef: Ref<CropRect>;
  onGesture: (active: boolean) => void;
}) {
  const { C, s } = useTheme();
  const { height } = useWindowDimensions();
  const [available, setAvailable] = useState(0);
  const [format, setFormat] = useState<Format>(avatar ? "Square" : "Original");
  const [position, setPosition] = useState(() => centered(photo));
  const [dragging, setDragging] = useState(false);
  const [track, setTrack] = useState(0);
  const start = useRef<ReturnType<typeof contact> | null>(null);
  const ratio =
    format === "Square"
      ? 1
      : format === "Portrait"
        ? 0.8
        : photo.width / photo.height;
  const width = Math.min(available, 460, Math.max(220, height - 396) * ratio);
  const { rect, framing } = framePhoto(photo, ratio, position);
  useImperativeHandle(cropRef, () => rect, [rect]);

  // Gesture changes stay local. Only the final crop goes to the upload encoder.
  function adjust(change: Partial<Framing>) {
    setPosition(
      (prev) => framePhoto(photo, ratio, { ...prev, ...change }).framing,
    );
  }
  function move(event: GestureResponderEvent) {
    const last = start.current;
    const next = contact(event);
    start.current = next;
    if (!last || !width || !!next.distance !== !!last.distance) return;
    setPosition((prev) => {
      const scale = framePhoto(photo, ratio, prev).rect.width / width;
      const zoom = last.distance
        ? (prev.zoom * next.distance) / last.distance
        : prev.zoom;
      // Keep the image point between the fingers under the moving midpoint.
      const change = last.distance
        ? scale - framePhoto(photo, ratio, { ...prev, zoom }).rect.width / width
        : 0;
      return framePhoto(photo, ratio, {
        x:
          prev.x -
          (next.x - last.x) * scale +
          ((next.localX ?? width / 2) - width / 2) * change,
        y:
          prev.y -
          (next.y - last.y) * scale +
          ((next.localY ?? width / ratio / 2) - width / ratio / 2) * change,
        zoom,
      }).framing;
    });
  }
  function end() {
    start.current = null;
    setDragging(false);
    onGesture(false);
  }
  function slide(e: GestureResponderEvent) {
    if (track)
      adjust({ zoom: 1 + ((maxZoom - 1) * e.nativeEvent.locationX) / track });
  }
  const percent = ((framing.zoom - 1) / (maxZoom - 1)) * 100;
  const bind = {
    onStartShouldSetResponder: () => !disabled,
    onResponderTerminationRequest: () => false,
    onResponderRelease: end,
    onResponderTerminate: end,
  };
  return (
    <View
      style={styles.root}
      onLayout={(e) => setAvailable(e.nativeEvent.layout.width)}
    >
      <View style={[s.row, { width: "100%" }]}>
        {avatar && (
          <View style={[styles.avatar, { backgroundColor: C.blush }]}>
            <FramedImage photo={photo} rect={avatarRect(rect)} width={50} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={s.label}>
            {avatar ? "Your avatar" : "Frame your photo"}
          </Text>
          <Text style={s.small}>Drag to move · Pinch to zoom</Text>
        </View>
        <IconButton
          name="close"
          variant="soft"
          label="Remove photo"
          disabled={disabled}
          onPress={remove}
        />
      </View>
      <View
        testID="profile-crop-frame"
        style={[
          styles.frame,
          { width, height: width / ratio, backgroundColor: C.surfaceSubtle },
        ]}
        {...bind}
        onResponderGrant={(e) => {
          start.current = contact(e);
          setDragging(true);
          onGesture(true);
        }}
        onResponderMove={move}
        onTouchStart={(e) => {
          if (e.nativeEvent.touches.length === 2) start.current = contact(e);
        }}
      >
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {!!width && <FramedImage photo={photo} rect={rect} width={width} />}
          {dragging && (
            <>
              <View style={styles.vertical} />
              <View style={styles.horizontal} />
            </>
          )}
        </View>
      </View>
      <View style={[s.row, { width: "100%" }]}>
        <IconButton
          name="remove"
          label="Zoom out"
          disabled={disabled || framing.zoom <= 1}
          onPress={() => adjust({ zoom: framing.zoom - 0.25 })}
        />
        <View
          accessibilityRole="adjustable"
          accessibilityLabel="Photo zoom"
          accessibilityValue={{
            min: 100,
            max: maxZoom * 100,
            now: Math.round(framing.zoom * 100),
          }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) => {
            if (!disabled)
              adjust({
                zoom:
                  framing.zoom +
                  (e.nativeEvent.actionName === "increment" ? 0.25 : -0.25),
              });
          }}
          style={styles.slider}
          onLayout={(e) => setTrack(e.nativeEvent.layout.width)}
          {...bind}
          onResponderGrant={(e) => {
            onGesture(true);
            slide(e);
          }}
          onResponderMove={slide}
        >
          <View
            pointerEvents="none"
            style={[styles.rail, { backgroundColor: C.line }]}
          >
            <View
              style={[
                styles.fill,
                { width: `${percent}%`, backgroundColor: C.primary },
              ]}
            />
            <View
              style={[
                styles.knob,
                {
                  left: `${percent}%`,
                  backgroundColor: C.primary,
                  borderColor: C.surface,
                },
              ]}
            />
          </View>
        </View>
        <IconButton
          name="add"
          label="Zoom in"
          disabled={disabled || framing.zoom >= maxZoom}
          onPress={() => adjust({ zoom: framing.zoom + 0.25 })}
        />
        <Pressable
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Reset crop"
          style={styles.reset}
          onPress={() => setPosition(centered(photo))}
        >
          <Icon name="refresh-outline" size={17} color={C.brandTextOnTint} />
          <Text style={s.link}>Reset</Text>
        </Pressable>
      </View>
      <View style={[styles.choices, { backgroundColor: C.surfaceSubtle }]}>
        {formats.map((option) => (
          <Pressable
            key={option}
            accessibilityRole="button"
            accessibilityState={{ selected: format === option }}
            disabled={disabled}
            onPress={() => {
              if (option === format) return;
              setFormat(option);
              setPosition(centered(photo));
            }}
            style={[
              styles.choice,
              format === option && { backgroundColor: C.primary },
            ]}
          >
            <Text
              style={[
                s.label,
                { fontSize: 14, color: format === option ? C.white : C.ink },
              ]}
            >
              {option}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

// Keep browser scrolling outside the gesture surfaces, including on touch screens.
const dragSurface = Platform.OS === "web" ? { touchAction: "none" } : {};
const styles = StyleSheet.create({
  root: {
    width: "100%",
    maxWidth: 460,
    alignSelf: "center",
    alignItems: "center",
    gap: 12,
  },
  avatar: { width: 50, height: 50, borderRadius: 25, overflow: "hidden" },
  frame: {
    borderRadius: 18,
    overflow: "hidden",
    ...dragSurface,
    cursor: "pointer",
  },
  vertical: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: "33.33%",
    right: "33.33%",
    borderColor: "#FFFFFFAA",
    borderLeftWidth: 1,
    borderRightWidth: 1,
  },
  horizontal: {
    position: "absolute",
    left: 0,
    right: 0,
    top: "33.33%",
    bottom: "33.33%",
    borderColor: "#FFFFFFAA",
    borderTopWidth: 1,
    borderBottomWidth: 1,
  },
  slider: {
    flex: 1,
    height: 46,
    justifyContent: "center",
    ...dragSurface,
    cursor: "pointer",
  },
  rail: { height: 5, borderRadius: 3 },
  fill: { height: 5, borderRadius: 3 },
  knob: {
    position: "absolute",
    width: 22,
    height: 22,
    marginLeft: -11,
    top: -8.5,
    borderRadius: 11,
    borderWidth: 2,
  },
  reset: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4 },
  choices: {
    width: "100%",
    flexDirection: "row",
    borderRadius: 24,
    padding: 3,
  },
  choice: {
    flex: 1,
    minHeight: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
});
