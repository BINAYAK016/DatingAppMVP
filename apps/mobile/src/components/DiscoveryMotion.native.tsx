import React, { useRef, useState } from "react";
import { useWindowDimensions } from "react-native";
import Animated, {
  cancelAnimation,
  interpolate,
  Extrapolation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import {
  GestureDetector,
  GestureStateManager,
  usePanGesture,
} from "react-native-gesture-handler";
import { scheduleOnRN } from "react-native-worklets";
import * as Haptics from "expo-haptics";
import { SwipeAction } from "../lib/discoveryQueue";

export const MotionView = Animated.View;
export function DiscoverySurface({
  motion,
  children,
}: {
  motion: ReturnType<typeof useDiscoveryMotion>;
  children: React.ReactNode;
}) {
  return (
    <GestureDetector gesture={motion.gesture}>
      <Animated.View>{children}</Animated.View>
    </GestureDetector>
  );
}
export function useDiscoveryMotion({
  personId,
  disabled,
  scrollable,
  reduced,
  onDecide,
}: {
  personId: string;
  disabled: boolean;
  scrollable: boolean;
  reduced: boolean;
  onDecide: (action: SwipeAction) => boolean;
}) {
  const { width, height } = useWindowDimensions();
  const x = useSharedValue(0),
    y = useSharedValue(0);
  const startX = useSharedValue(0),
    startY = useSharedValue(0);
  const locked = useSharedValue(false);
  React.useEffect(
    () => () => {
      cancelAnimation(x);
      cancelAnimation(y);
    },
    [x, y],
  );
  const [movingId, setMovingId] = useState("");
  const animating = movingId === personId;
  const setAnimating = (moving: boolean) => setMovingId(moving ? personId : "");
  if (movingId && !animating) setMovingId("");
  const dragged = useRef(false);
  const callbacks = useRef(onDecide);
  // Only interaction callbacks read this ref.
  React.useEffect(() => {
    callbacks.current = onDecide;
  }, [onDecide]);
  const reset = () => {
    "worklet";
    x.set(reduced ? 0 : withSpring(0, { damping: 19, stiffness: 230 }));
    y.set(reduced ? 0 : withSpring(0, { damping: 19, stiffness: 230 }));
    locked.set(false);
    scheduleOnRN(setAnimating, false);
  };
  const currentId = useRef(personId);
  React.useLayoutEffect(() => {
    currentId.current = personId;
    cancelAnimation(x);
    cancelAnimation(y);
    x.set(0);
    y.set(0);
    locked.set(false);
    dragged.current = false;
  }, [personId, x, y, locked]);
  const complete = (action: SwipeAction, expected: string) => {
    if (expected !== currentId.current) return;
    if (!callbacks.current(action)) reset();
  };
  const markDragged = () => {
    dragged.current = true;
  };
  const clearDragged = () => {
    dragged.current = false;
  };
  const haptic = () => {
    void Haptics.selectionAsync().catch(() => {});
  };
  const exit = (action: SwipeAction) => {
    "worklet";
    if (locked.value || disabled) return;
    locked.set(true);
    scheduleOnRN(setAnimating, true);
    scheduleOnRN(haptic);
    const config = { duration: reduced ? 0 : 210 };
    // Beyond the complete viewport, even on landscape/tablet. The next card
    // becomes interactive when this animation ends, without awaiting HTTP.
    if (action === "super") {
      y.set(
        withTiming(-height - 160, config, (finished) => {
          if (finished) scheduleOnRN(complete, action, personId);
        }),
      );
    } else {
      x.set(
        withTiming(
          (action === "like" ? 1 : -1) * (width + 160),
          config,
          (finished) => {
            if (finished) scheduleOnRN(complete, action, personId);
          },
        ),
      );
    }
  };
  const gesture = usePanGesture({
    enabled: !disabled,
    manualActivation: true,
    onTouchesDown: (e) => {
      "worklet";
      scheduleOnRN(clearDragged);
      if (!e.allTouches[0]) return;
      startX.value = e.allTouches[0].absoluteX;
      startY.value = e.allTouches[0].absoluteY;
    },
    onTouchesMove: (e) => {
      "worklet";
      if (!e.allTouches[0] || locked.value) return;
      const dx = e.allTouches[0].absoluteX - startX.value;
      const dy = e.allTouches[0].absoluteY - startY.value;
      if (Math.abs(dx) > 16 && Math.abs(dx) > Math.abs(dy))
        GestureStateManager.activate(e.handlerTag);
      else if (Math.abs(dy) > 22) {
        if (!scrollable && dy < 0) GestureStateManager.activate(e.handlerTag);
        else GestureStateManager.fail(e.handlerTag);
      }
    },
    onActivate: () => {
      "worklet";
      scheduleOnRN(markDragged);
    },
    onUpdate: (e) => {
      "worklet";
      if (locked.value) return;
      x.set(e.translationX);
      y.set(scrollable ? 0 : Math.min(e.translationY, 40));
    },
    onDeactivate: (e) => {
      "worklet";
      if (e.canceled) return reset();
      if (
        !scrollable &&
        e.translationY < -90 &&
        Math.abs(e.translationY) > Math.abs(e.translationX)
      )
        exit("super");
      else if (e.translationX > 80) exit("like");
      else if (e.translationX < -80) exit("pass");
      else reset();
    },
    onFinalize: (e) => {
      "worklet";
      if (e.canceled && !locked.value) reset();
    },
  });
  const cardStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: reduced ? (locked.value ? x.value : 0) : x.value },
      { translateY: reduced ? (locked.value ? y.value : 0) : y.value },
      {
        rotate: reduced
          ? "0deg"
          : interpolate(
              x.value,
              [-200, 0, 200],
              [-8, 0, 8],
              Extrapolation.CLAMP,
            ) + "deg",
      },
    ],
  }));
  const underStyle = useAnimatedStyle(() => {
    const progress = Math.min(
      1,
      Math.max(Math.abs(x.value) / 220, Math.abs(y.value) / 220),
    );
    return {
      opacity: reduced ? 0 : progress,
      transform: [{ scale: 0.965 + 0.035 * progress }],
    };
  });
  const likeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(x.value, [20, 90], [0, 1], Extrapolation.CLAMP),
  }));
  const passStyle = useAnimatedStyle(() => ({
    opacity: interpolate(x.value, [-90, -20], [1, 0], Extrapolation.CLAMP),
  }));
  const superStyle = useAnimatedStyle(() => ({
    opacity: interpolate(y.value, [-100, -30], [1, 0], Extrapolation.CLAMP),
  }));
  return {
    gesture,
    cardStyle,
    underStyle,
    likeStyle,
    passStyle,
    superStyle,
    animating,
    choose: exit,
    dragged,
  };
}
