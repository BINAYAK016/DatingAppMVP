import { maxMomentPhotoHeight, momentPhotoRatio } from "../lib/momentPhoto";
import { useTheme, themedStyles } from "../theme";
import React, { useRef, useState } from "react";
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { IconButton, PrivateImage } from "./ui";
import { useReducedMotion } from "../lib/useReducedMotion";
type Props = {
  items: { id: string }[];
  onOpen: (id: string) => void;
  onDoubleTap?: () => void;
};
export function PhotoCarousel({ items, onOpen, onDoubleTap }: Props) {
  // A different ordered collection must never retain another photo's selection.
  return items.length ? (
    <CarouselFrames
      key={items.map((item) => item.id).join(":")}
      items={items}
      onOpen={onOpen}
      onDoubleTap={onDoubleTap}
    />
  ) : null;
}
function CarouselFrames({ items, onOpen, onDoubleTap }: Props) {
  const { C } = useTheme();
  const styles = useStyles();

  const reduced = useReducedMotion();
  const [width, setWidth] = useState(340),
    [index, setIndex] = useState(0);
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const height = Math.min(
    maxMomentPhotoHeight,
    width / (ratios[items[index].id] ?? ratios[items[0].id] ?? 1),
  );
  const tap = useRef<{
    id: string;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  React.useEffect(
    () => () => {
      if (tap.current) clearTimeout(tap.current.timer);
    },
    [],
  );
  const open = (id: string) => {
    if (!onDoubleTap) return onOpen(id);
    const previous = tap.current;
    if (previous) {
      clearTimeout(previous.timer);
      tap.current = null;
      if (previous.id === id) {
        onDoubleTap();
        return;
      }
    }
    tap.current = {
      id,
      timer: setTimeout(() => {
        tap.current = null;
        onOpen(id);
      }, 240),
    };
  };
  const scroll = useRef<ScrollView>(null);
  const measuredWidth = useRef(340),
    selection = useRef(0),
    target = useRef<number | null>(0);
  const laidOutWidth = useRef(0);
  const move = (next: number) => {
    const selected = Math.max(0, Math.min(items.length - 1, next));
    selection.current = selected;
    target.current = selected;
    setIndex(selected);
    scroll.current?.scrollTo({ x: selected * width, animated: !reduced });
  };
  const settle = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    // Ignore queued momentum from the ScrollView replaced by a width change.
    if (
      width !== measuredWidth.current ||
      Math.abs(event.nativeEvent.layoutMeasurement.width - width) > 1
    )
      return;
    const offset = event.nativeEvent.contentOffset.x;
    if (target.current !== null) {
      if (Math.abs(offset - target.current * width) > 1) return;
      target.current = null;
    }
    const selected = Math.max(
      0,
      Math.min(items.length - 1, Math.round(offset / width)),
    );
    selection.current = selected;
    setIndex(selected);
  };
  return (
    <View
      onLayout={(event) => {
        const next = event.nativeEvent.layout.width;
        if (next > 0 && next !== measuredWidth.current) {
          measuredWidth.current = next;
          laidOutWidth.current = 0;
          target.current = selection.current;
          setWidth(next);
        }
      }}
      style={styles.frame}
    >
      <ScrollView
        key={width}
        ref={scroll}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        style={{ height, flexGrow: 0 }}
        onContentSizeChange={(contentWidth) => {
          // Learning a photo's height must not interrupt a horizontal swipe.
          if (
            width !== measuredWidth.current ||
            laidOutWidth.current === contentWidth
          )
            return;
          laidOutWidth.current = contentWidth;
          target.current = selection.current;
          // Resnap after the resized photo frames have actually been laid out.
          scroll.current?.scrollTo({
            x: selection.current * width,
            animated: false,
          });
        }}
        onScrollBeginDrag={() => {
          target.current = null;
        }}
        onTouchStart={() => {
          target.current = null;
        }}
        onMomentumScrollEnd={settle}
        onScroll={Platform.OS === "web" ? settle : undefined}
        scrollEventThrottle={16}
      >
        {items.map((item, i) => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={`View full photo${items.length > 1 ? ` ${i + 1}` : ""}`}
            onPress={() => open(item.id)}
            style={{
              width,
              height,
              flexShrink: 0,
            }}
          >
            {Math.abs(i - index) <= 1 ? (
              <PrivateImage
                id={item.id}
                resizeMode="contain"
                onLoad={({ nativeEvent }) => {
                  // RN supplies decoded dimensions in source. RN Web forwards
                  // the browser's load event from its image element.
                  const browser =
                    Platform.OS === "web" &&
                    "target" in nativeEvent &&
                    nativeEvent.target instanceof HTMLImageElement
                      ? nativeEvent.target
                      : null;
                  const w = nativeEvent.source?.width ?? browser?.naturalWidth;
                  const h =
                    nativeEvent.source?.height ?? browser?.naturalHeight;
                  if (!w || !h) return;
                  const ratio = momentPhotoRatio(w, h);
                  setRatios((previous) =>
                    previous[item.id] === ratio
                      ? previous
                      : { ...previous, [item.id]: ratio },
                  );
                }}
                style={{ width: "100%", height: "100%" }}
              />
            ) : (
              <View style={{ flex: 1, backgroundColor: C.blush }} />
            )}
          </Pressable>
        ))}
      </ScrollView>
      {items.length > 1 && (
        <>
          <Text style={styles.count}>
            {index + 1} / {items.length}
          </Text>
          <View style={styles.navigation}>
            <IconButton
              name="chevron-back"
              label="Previous photo"
              variant="soft"
              disabled={index === 0}
              onPress={() => move(index - 1)}
            />
            <View style={styles.dots}>
              {items.map((item, i) => (
                <View
                  key={item.id}
                  style={[
                    styles.dot,
                    { backgroundColor: i === index ? C.primary : C.line },
                  ]}
                />
              ))}
            </View>
            <IconButton
              name="chevron-forward"
              label="Next photo"
              variant="soft"
              disabled={index === items.length - 1}
              onPress={() => move(index + 1)}
            />
          </View>
        </>
      )}
    </View>
  );
}
const useStyles = themedStyles(({ C }) =>
  StyleSheet.create({
    frame: { overflow: "hidden", backgroundColor: C.surfaceSubtle },
    count: {
      position: "absolute",
      top: 12,
      right: 12,
      backgroundColor: "#2C2529BF",
      color: C.white,
      paddingVertical: 4,
      paddingHorizontal: 10,
      borderRadius: 15,
      fontSize: 12,
    },
    navigation: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: C.bg,
      paddingHorizontal: 6,
    },
    dots: { flexDirection: "row", gap: 6 },
    dot: { width: 5, height: 5, borderRadius: 3 },
  }),
);
