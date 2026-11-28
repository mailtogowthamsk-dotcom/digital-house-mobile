import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";
import { fonts } from "../../theme/fonts";
import { spacing } from "../../theme/spacing";
import { GENDER_OPTIONS } from "./registrationOptions";

const AVATAR_SIZE = 44;
const UNDERLINE_WIDTH = 38;
const TIMING = { duration: 220, reduceMotion: ReduceMotion.System };

function GenderAvatar({ female, filled, accent, neutral }: {
  female: boolean;
  filled: boolean;
  accent: string;
  neutral: string;
}) {
  const ink = filled ? "#342927" : neutral;
  // The registration card is white. Opaque outline layers hide the neck and
  // hair strokes behind the face while keeping the artwork visually unfilled.
  const skin = filled ? "#D99C73" : "#FFFFFF";
  const hair = filled ? "#362C2B" : "#FFFFFF";
  const clothingDetail = filled ? "#DAEAE0" : ink;

  return (
    <Svg width={AVATAR_SIZE} height={AVATAR_SIZE} viewBox="0 0 48 48">
      <Path d="M3 45c1-8 6-11 15-14h12c9 3 14 6 15 14Z" fill={filled ? accent : "none"} stroke={filled ? accent : ink} strokeWidth={1.25} strokeLinejoin="round" />
      <Path d="M19 30v3l5 5 5-5v-3" fill={skin} stroke={ink} strokeWidth={1.25} />
      {female && <Path d="M33 22c8 1 8 10 3 14l-4-3c4-4 3-6 0-7" fill={hair} stroke={ink} strokeWidth={1.25} />}
      <Path d="M14 14c-4-2-4 7 0 8 1 6 5 10 10 10s9-4 10-10c4-1 4-10 0-8Z" fill={skin} stroke={ink} strokeWidth={1.25} />
      <Path
        d={female ? "M13 17C8 6 16 2 24 2c9 0 15 6 11 15-2-2-3-6-11-8-4 5-9 4-11 8Z" : "M13 17c-2-1-4-7-1-10 1-4 7-5 10-4 5-3 9 0 11 2 4 0 6 6 2 11l-3-6c-5 3-11 3-16 1Z"}
        fill={hair} stroke={ink} strokeWidth={1.25} strokeLinejoin="round"
      />
      {filled && <Path d="M17 16.8q2.5-1.3 4.6 0m4.8 0q2.1-1.3 4.6 0M24 20l-.8 2.7h1.4" fill="none" stroke={ink} strokeWidth={0.85} strokeLinecap="round" strokeLinejoin="round" />}
      <Circle cx={19.5} cy={19} r={1} fill={ink} />
      <Circle cx={28.5} cy={19} r={1} fill={ink} />
      <Path d="M21.5 26q2.5 1.8 5 0" fill="none" stroke={ink} strokeWidth={1.15} strokeLinecap="round" />
      {female ? (
        <>
          <Circle cx={24} cy={15} r={0.9} fill={filled ? accent : ink} />
          <Circle cx={14} cy={23.5} r={1.35} fill={filled ? "#F1D392" : "none"} stroke={ink} strokeWidth={0.75} />
          <Circle cx={34} cy={23.5} r={1.35} fill={filled ? "#F1D392" : "none"} stroke={ink} strokeWidth={0.75} />
          <Path d="M13 45l19-12m-10 12 16-10" stroke={clothingDetail} strokeWidth={1.25} />
        </>
      ) : (
        <>
          {filled && <Path d="M19.5 24.2q2-2 4.5-.9 2.5-1.1 4.5.9-2.2.8-4.5.1-2.3.7-4.5-.1Z" fill={hair} stroke={ink} strokeWidth={0.8} />}
          <Path d="M16 33l4 7 4-3 4 3 4-7m-8 5v7" fill="none" stroke={clothingDetail} strokeWidth={1.1} strokeLinecap="round" />
        </>
      )}
    </Svg>
  );
}

function GenderOption({ label, selected, female, onPress, accent, neutral }: {
  label: string;
  selected: boolean;
  female: boolean;
  onPress: () => void;
  accent: string;
  neutral: string;
}) {
  const fill = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    fill.value = withTiming(selected ? 1 : 0, TIMING);
  }, [fill, selected]);
  const outlineStyle = useAnimatedStyle(() => ({ opacity: 1 - fill.value }));
  const filledStyle = useAnimatedStyle(() => ({ opacity: fill.value }));

  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ selected, checked: selected }}
      style={({ pressed }) => [styles.option, pressed && styles.pressed]} onPress={onPress}>
      <View style={styles.avatar} importantForAccessibility="no-hide-descendants">
        <Animated.View style={[StyleSheet.absoluteFill, outlineStyle]}>
          <GenderAvatar female={female} filled={false} accent={accent} neutral={neutral} />
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, filledStyle]}>
          <GenderAvatar female={female} filled accent={accent} neutral={neutral} />
        </Animated.View>
      </View>
      <Text style={[styles.optionLabel, { color: selected ? accent : "#374151" }]}>{label}</Text>
    </Pressable>
  );
}

export function RegistrationGenderSelector({ value, onSelect, accent, neutral, error }: {
  value: string;
  onSelect: (value: string) => void;
  accent: string;
  neutral: string;
  error?: string;
}) {
  const [width, setWidth] = useState(0);
  const selected = GENDER_OPTIONS.findIndex((option) => option.value.toLowerCase() === value.trim().toLowerCase());
  const previous = useRef(selected);
  const position = useSharedValue(Math.max(0, selected));
  const visible = useSharedValue(selected >= 0 ? 1 : 0);
  useEffect(() => {
    if (selected >= 0) {
      position.value = previous.current < 0 ? selected : withTiming(selected, TIMING);
    }
    visible.value = withTiming(selected >= 0 ? 1 : 0, TIMING);
    previous.current = selected;
  }, [position, selected, visible]);

  const underline = useAnimatedStyle(() => ({
    opacity: visible.value,
    transform: [{ translateX: width * (0.25 + position.value * 0.5) - UNDERLINE_WIDTH / 2 }]
  }));

  return (
    <View style={styles.field}>
      <Text accessibilityLabel="Gender, required" style={styles.label}>Gender *</Text>
      <View accessibilityRole="radiogroup" style={styles.row} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
        {GENDER_OPTIONS.map((option, index) => (
          <GenderOption key={option.value} label={option.label} female={option.value === "Female"}
            selected={selected === index} onPress={() => onSelect(option.value)} accent={accent} neutral={neutral} />
        ))}
        {width > 0 && <Animated.View pointerEvents="none" style={[styles.underline, { backgroundColor: accent }, underline]} />}
      </View>
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { marginBottom: spacing.sm },
  label: { fontFamily: fonts.semiBold, color: "#111827", fontSize: 13, marginBottom: spacing.xs },
  row: { flexDirection: "row", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#D1D5DB" },
  option: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, paddingTop: spacing.xs, paddingBottom: spacing.sm },
  pressed: { opacity: 0.75 },
  avatar: { width: AVATAR_SIZE, height: AVATAR_SIZE },
  optionLabel: { fontFamily: fonts.semiBold, fontSize: 15, flexShrink: 1 },
  underline: { position: "absolute", bottom: -1, left: 0, width: UNDERLINE_WIDTH, height: 3, borderRadius: 2 },
  error: { color: "#B91C1C", fontSize: 12, marginTop: spacing.xs }
});
