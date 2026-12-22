import React, { useRef, useState } from "react";
import { Animated, PanResponder, useWindowDimensions } from "react-native";
import type { SwipeAction } from "../lib/discoveryQueue";
export const MotionView = Animated.View;
export function DiscoverySurface({
  motion,
  children,
}: {
  motion: ReturnType<typeof useDiscoveryMotion>;
  children: React.ReactNode;
}) {
  return (
    <Animated.View testID="discovery-surface" {...motion.handlers}>
      {children}
    </Animated.View>
  );
}
// Browser responder preserves vertical page scrolling. Native uses the separate
// .native module, where both dragging and exit animations run on the UI thread.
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
  const [position] = useState(() => new Animated.ValueXY());
  const [movingId, setMovingId] = useState("");
  const animating = movingId === personId;
  const setAnimating = (moving: boolean) => setMovingId(moving ? personId : "");
  if (movingId && !animating) setMovingId("");
  const locked = useRef(false),
    dragged = useRef(false);
  React.useEffect(
    () => () => {
      position.stopAnimation();
    },
    [position],
  );
  React.useLayoutEffect(() => {
    position.stopAnimation();
    position.setValue({ x: 0, y: 0 });
    locked.current = false;
    dragged.current = false;
  }, [position, personId]);
  const reset = () => {
    locked.current = false;
    if (reduced) {
      position.setValue({ x: 0, y: 0 });
      setAnimating(false);
      return;
    }
    Animated.spring(position, {
      toValue: { x: 0, y: 0 },
      useNativeDriver: false,
      friction: 7,
    }).start(() => setAnimating(false));
  };
  const choose = (action: SwipeAction) => {
    if (disabled || locked.current) return;
    locked.current = true;
    setAnimating(true);
    Animated.timing(position, {
      toValue:
        action === "super"
          ? { x: 0, y: -height - 160 }
          : { x: (action === "like" ? 1 : -1) * (width + 160), y: 0 },
      duration: reduced ? 0 : 210,
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (finished && !onDecide(action)) reset();
    });
  };
  // eslint-disable-next-line react-hooks/refs
  const responder = PanResponder.create({
    onStartShouldSetPanResponderCapture: () => {
      dragged.current = false;
      return false;
    },
    onMoveShouldSetPanResponderCapture: (_, g) =>
      !disabled &&
      !animating &&
      ((Math.abs(g.dx) > 16 && Math.abs(g.dx) > Math.abs(g.dy)) ||
        (!scrollable && g.dy < -22 && Math.abs(g.dy) > Math.abs(g.dx))),
    onMoveShouldSetPanResponder: (_, g) =>
      !disabled &&
      !animating &&
      ((Math.abs(g.dx) > 16 && Math.abs(g.dx) > Math.abs(g.dy)) ||
        (!scrollable && g.dy < -22 && Math.abs(g.dy) > Math.abs(g.dx))),
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, g) => {
      dragged.current = true;
      if (!disabled && !locked.current)
        position.setValue({ x: g.dx, y: scrollable ? 0 : Math.min(g.dy, 40) });
    },
    onPanResponderRelease: (_, g) => {
      if (disabled) return reset();
      if (!scrollable && g.dy < -90 && Math.abs(g.dy) > Math.abs(g.dx))
        choose("super");
      else if (g.dx > 80) choose("like");
      else if (g.dx < -80) choose("pass");
      else reset();
    },
    onPanResponderTerminate: reset,
  });
  const horizontal = position.x.interpolate({
    inputRange: [-220, 0, 220],
    outputRange: [1, 0, 1],
    extrapolate: "clamp",
  });
  const vertical = position.y.interpolate({
    inputRange: [-220, 0],
    outputRange: [1, 0],
    extrapolate: "clamp",
  });
  const progress = Animated.add(horizontal, vertical).interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });
  return {
    handlers: responder.panHandlers,
    animating,
    choose,
    dragged,
    cardStyle: {
      transform: [
        ...position.getTranslateTransform(),
        {
          rotate: reduced
            ? "0deg"
            : position.x.interpolate({
                inputRange: [-200, 0, 200],
                outputRange: ["-8deg", "0deg", "8deg"],
                extrapolate: "clamp",
              }),
        },
      ],
    },
    underStyle: {
      opacity: reduced ? 0 : progress,
      transform: [
        {
          scale: progress.interpolate({
            inputRange: [0, 1],
            outputRange: [0.965, 1],
          }),
        },
      ],
    },
    likeStyle: {
      opacity: position.x.interpolate({
        inputRange: [20, 90],
        outputRange: [0, 1],
        extrapolate: "clamp",
      }),
    },
    passStyle: {
      opacity: position.x.interpolate({
        inputRange: [-90, -20],
        outputRange: [1, 0],
        extrapolate: "clamp",
      }),
    },
    superStyle: {
      opacity: position.y.interpolate({
        inputRange: [-100, -30],
        outputRange: [1, 0],
        extrapolate: "clamp",
      }),
    },
  };
}
