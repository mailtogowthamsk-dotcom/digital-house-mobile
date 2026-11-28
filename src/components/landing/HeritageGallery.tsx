import React, { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { Image } from "expo-image";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  useAnimatedReaction,
  useAnimatedStyle,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue
} from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";

const STATUES = [
  { name: "கடிய நெடுவேட்டுவன்", image: require("../../../assets/heritage/kadiya-nedu-vettuvan.png") },
  { name: "வீர வெஞ்சமன்", image: require("../../../assets/heritage/veera-venjaman.png") },
  { name: "தலையூர் காளி மன்னன்", image: require("../../../assets/heritage/thalaiyur-kaali-mannan.png") },
  { name: "அல்லாள இளைய நாயகர்", image: require("../../../assets/heritage/allalai-ilaiya-nayagar.png") },
  { name: "செயங்கொண்ட சோழ கொங்காள்வான்", image: require("../../../assets/heritage/horse-warrior.png") },
  { name: "வல்வில் ஓரி", image: require("../../../assets/heritage/valvil-ori.png") }
] as const;

const TURN = Math.PI * 2;
const STATUE_COUNT = STATUES.length;
const STEP = TURN / STATUE_COUNT;
// Preserve the original five-figure spacing anywhere a figure can be seen.
const FRONT_STEP = Math.max(STEP, TURN / 5);
const FRONT_SLOTS = 1.5;
const AUTO_SPEED = 0.29 * STEP / FRONT_STEP;
const RESUME_DELAY = 2300;
const CAPTION_LINE_HEIGHT = 20;

function frontIndex(angle: number) {
  "worklet";
  const index = Math.round(-angle / STEP);
  return ((index % STATUE_COUNT) + STATUE_COUNT) % STATUE_COUNT;
}

function projectStatue(angle: number, index: number, width: number) {
  "worklet";
  const phase = angle + index * STEP;
  const signedPhase = Math.atan2(Math.sin(phase), Math.cos(phase));
  const slotsFromFront = Math.abs(signedPhase) / STEP;
  const frontLimit = FRONT_SLOTS * FRONT_STEP;

  // Only the hidden back arc absorbs extra figures as the collection grows.
  const projectedDistance = slotsFromFront <= FRONT_SLOTS
    ? slotsFromFront * FRONT_STEP
    : frontLimit + (Math.PI - frontLimit) *
      (slotsFromFront - FRONT_SLOTS) / (STATUE_COUNT / 2 - FRONT_SLOTS);
  const projectedPhase = Math.sign(signedPhase) * projectedDistance;
  const depth = Math.cos(projectedPhase);
  return {
    depth,
    x: Math.sin(projectedPhase) * width * 0.32,
    scale: 0.52 + 0.48 * Math.max(0, depth),
    opacity: Math.max(0, Math.min(1, (depth + 0.22) / 0.92))
  };
}

function OrbitStatue({
  index, angle, width, height
}: {
  index: number;
  angle: SharedValue<number>;
  width: number;
  height: number;
}) {
  const imageWidth = height * 2 / 3;
  const position = useAnimatedStyle(() => {
    const { depth, x, scale, opacity } = projectStatue(angle.value, index, width);
    return {
      opacity,
      zIndex: Math.round((depth + 1) * 1000),
      transform: [
        { translateX: x },
        { translateY: (depth - 1) * height * 0.13 },
        { scale }
      ]
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.figure, { width: imageWidth, height, left: (width - imageWidth) / 2 }, position]}
    >
      <Image
        source={STATUES[index].image}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        cachePolicy="memory"
        accessible={false}
      />
    </Animated.View>
  );
}

export function HeritageGallery({ availableHeight }: { availableHeight: number }) {
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const focused = useIsFocused();
  const reducedMotion = useReducedMotion();
  const width = Math.min(440, windowWidth - 32);
  const height = Math.round(Math.max(124, Math.min(216, availableHeight * 0.25, width * 0.58)));
  const radiansPerPoint = STEP / Math.max(64, width * 0.28);
  const angle = useSharedValue(0);
  const velocity = useSharedValue(0);
  const idleTime = useSharedValue(1200);
  const dragStart = useSharedValue(0);
  const dragging = useSharedValue(false);
  const [selected, setSelected] = useState(0);

  const animateOrbit = useCallback(({ timeSincePreviousFrame }: { timeSincePreviousFrame: number | null }) => {
    "worklet";
    if (dragging.value || timeSincePreviousFrame === null) return;
    const elapsed = Math.min(timeSincePreviousFrame, 48);
    if (idleTime.value > 0) idleTime.value = Math.max(0, idleTime.value - elapsed);
    if (Math.abs(velocity.value) > 0.025) {
      angle.value += velocity.value * elapsed / 1000;
      velocity.value *= Math.exp(-elapsed / 240);
    } else if (idleTime.value === 0) {
      angle.value += AUTO_SPEED * elapsed / 1000;
    }
  }, [angle, dragging, idleTime, velocity]);
  const orbitFrame = useFrameCallback(animateOrbit, false);

  useEffect(() => {
    orbitFrame.setActive(focused && !reducedMotion);
    return () => orbitFrame.setActive(false);
  }, [focused, orbitFrame, reducedMotion]);

  useAnimatedReaction(
    () => frontIndex(angle.value),
    (index, previous) => {
      if (index !== previous) scheduleOnRN(setSelected, index);
    }
  );

  const moveTo = (target: number) => {
    "worklet";
    cancelAnimation(angle);
    velocity.value = 0;
    idleTime.value = RESUME_DELAY;
    angle.value = reducedMotion ? target : withTiming(target, { duration: 380 });
  };

  const pan = Gesture.Pan()
    .activeOffsetX([-9, 9])
    .failOffsetY([-10, 10])
    .onStart(() => {
      cancelAnimation(angle);
      dragging.value = true;
      velocity.value = 0;
      dragStart.value = angle.value;
    })
    .onUpdate(({ translationX }) => {
      angle.value = dragStart.value + translationX * radiansPerPoint;
    })
    .onEnd(({ velocityX }) => {
      if (reducedMotion) {
        moveTo(Math.round(angle.value / STEP) * STEP);
      } else {
        velocity.value = Math.max(-4.2, Math.min(4.2, velocityX * radiansPerPoint));
      }
    })
    .onFinalize(() => {
      if (dragging.value) idleTime.value = RESUME_DELAY;
      dragging.value = false;
    });

  const tap = Gesture.Tap().maxDistance(8).onEnd(({ x }, success) => {
    if (!success) return;
    let closest = -1;
    let nearestDepth = -1;
    for (let index = 0; index < STATUE_COUNT; index += 1) {
      const { depth, x: offset, scale, opacity } = projectStatue(angle.value, index, width);
      if (opacity > 0.2 && depth > nearestDepth &&
          Math.abs(x - width / 2 - offset) <= height / 3 * scale) {
        closest = index;
        nearestDepth = depth;
      }
    }
    if (closest < 0) return;
    const phase = angle.value + closest * STEP;
    moveTo(Math.round(phase / TURN) * TURN - closest * STEP);
  });

  const stepBy = (direction: number) => {
    "worklet";
    moveTo((Math.round(angle.value / STEP) - direction) * STEP);
  };

  return (
    <View style={[styles.gallery, { width }]}>
      <GestureDetector gesture={Gesture.Race(pan, tap)} touchAction="pan-y">
        <View
          collapsable={false}
          style={[styles.stage, { width, height: height + 12 }]}
        >
          {STATUES.map((statue, index) => (
            <OrbitStatue key={statue.name} index={index} angle={angle} width={width} height={height} />
          ))}
        </View>
      </GestureDetector>
      <View style={[styles.caption, { minHeight: Math.ceil(CAPTION_LINE_HEIGHT * fontScale) * 2 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="முந்தைய உருவம்"
          onPress={() => scheduleOnUI(stepBy, -1)}
          style={({ pressed }) => [styles.arrow, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-back" size={17} color="#265044" />
        </Pressable>
        <Text style={styles.name} numberOfLines={2}>{STATUES[selected].name}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="அடுத்த உருவம்"
          onPress={() => scheduleOnUI(stepBy, 1)}
          style={({ pressed }) => [styles.arrow, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-forward" size={17} color="#265044" />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  gallery: { marginTop: 8 },
  stage: { overflow: "hidden" },
  figure: { position: "absolute", bottom: 6 },
  caption: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  arrow: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22 },
  pressed: { backgroundColor: "rgba(38,80,68,0.13)" },
  name: { flex: 1, color: "#163E31", textAlign: "center", fontSize: 14, lineHeight: CAPTION_LINE_HEIGHT, fontWeight: "700" }
});
