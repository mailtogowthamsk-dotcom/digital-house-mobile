/**
 * Floating glass bottom navigation — visual polish only.
 * Tab ids / handlers unchanged.
 */

import React, { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, Pressable, Platform } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useNotifications } from "../../context/NotificationContext";
import { BlurView } from "expo-blur";
import Ionicons from "@expo/vector-icons/Ionicons";
import Svg, { Ellipse } from "react-native-svg";
import Animated, {
  cancelAnimation, Easing, ReduceMotion, useAnimatedStyle,
  useReducedMotion, useSharedValue, withSequence, withSpring, withTiming
} from "react-native-reanimated";
import { selectionAsync } from "expo-haptics";
import { useTheme } from "../../theme/ThemeContext";
import { fonts } from "../../theme/fonts";
import { navShadow } from "../../theme/shadows";

export type TabId = "home" | "explore" | "create" | "messages" | "profile";

type TabItem = {
  id: TabId;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconActive?: keyof typeof Ionicons.glyphMap;
  badge?: number;
};

const TABS: TabItem[] = [
  { id: "home", label: "Home", icon: "home-outline", iconActive: "home" },
  { id: "explore", label: "Explore", icon: "compass-outline", iconActive: "compass" },
  { id: "create", label: "Create", icon: "add" },
  { id: "messages", label: "Messages", icon: "chatbubble-outline", iconActive: "chatbubble" },
  { id: "profile", label: "Profile", icon: "person-outline", iconActive: "person" }
];

const BAR_HEIGHT = 60;
const CREATE_SIZE = 32;
const DOCK_H_PAD = 12;
const TAB_HIGHLIGHT_WIDTH = 48;
const TAB_HIGHLIGHT_HEIGHT = 30;
const BAR_PADDING = 5;
const TAB_TIMING = { duration: 210, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System };
const ICON_SPRING = { damping: 20, stiffness: 270, mass: 0.65, overshootClamping: true, reduceMotion: ReduceMotion.System };

type BottomTabBarProps = {
  activeTab: TabId;
  onTabPress: (tab: TabId) => void;
  bottomInset?: number;
  hapticsEnabled?: boolean;
};

function TabIcon({ tab, active, activeColor, idleColor, reduced }: {
  tab: TabItem;
  active: boolean;
  activeColor: string;
  idleColor: string;
  reduced: boolean;
}) {
  const selection = useSharedValue(active ? 1 : 0);
  const scale = useSharedValue(1);
  const previous = useRef(active);

  useLayoutEffect(() => {
    const newlySelected = active && !previous.current;
    previous.current = active;
    selection.value = reduced ? Number(active) : withTiming(Number(active), TAB_TIMING);
    cancelAnimation(scale);
    if (newlySelected && !reduced) {
      scale.value = 1;
      scale.value = withSequence(withSpring(1.12, ICON_SPRING), withSpring(1, ICON_SPRING));
    } else {
      scale.value = reduced ? 1 : withTiming(1, TAB_TIMING);
    }
  }, [active, reduced, scale, selection]);

  const outline = useAnimatedStyle(() => ({ opacity: 1 - selection.value }));
  const solid = useAnimatedStyle(() => ({ opacity: selection.value }));
  const pulse = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Animated.View style={pulse} accessible={false} importantForAccessibility="no-hide-descendants">
      <Animated.View style={outline}>
        <Ionicons name={tab.icon} size={22} color={idleColor} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, solid]}>
        <Ionicons name={tab.iconActive ?? tab.icon} size={22} color={activeColor} />
      </Animated.View>
    </Animated.View>
  );
}

function TabHighlight({ color }: { color: string }) {
  return (
    <Svg width={TAB_HIGHLIGHT_WIDTH} height={TAB_HIGHLIGHT_HEIGHT} pointerEvents="none" accessible={false}>
      <Ellipse cx={TAB_HIGHLIGHT_WIDTH / 2} cy={TAB_HIGHLIGHT_HEIGHT / 2}
        rx={TAB_HIGHLIGHT_WIDTH / 2} ry={TAB_HIGHLIGHT_HEIGHT / 2} fill={color} />
    </Svg>
  );
}

function BottomTabBarInner({
  activeTab,
  onTabPress,
  bottomInset = 0,
  hapticsEnabled = true
}: BottomTabBarProps) {
  const { colors, mode } = useTheme();
  const reduced = useReducedMotion();
  const [barWidth, setBarWidth] = useState(0);
  const [iconTop, setIconTop] = useState<number | null>(null);
  const indicatorX = useSharedValue(0);
  const measuredWidth = useRef(0);
  const activeIndex = TABS.findIndex((tab) => tab.id === activeTab);
  const showIndicator = barWidth > BAR_PADDING * 2 && iconTop != null && activeIndex >= 0;
  const highlightColor = mode === "dark" ? "rgba(34,197,94,0.16)" : "rgba(22,128,60,0.10)";

  useLayoutEffect(() => {
    if (!showIndicator) return;
    const columnWidth = (barWidth - BAR_PADDING * 2) / TABS.length;
    const x = BAR_PADDING + (activeIndex + 0.5) * columnWidth - TAB_HIGHLIGHT_WIDTH / 2;
    indicatorX.value = reduced || measuredWidth.current !== barWidth ? x : withTiming(x, TAB_TIMING);
    measuredWidth.current = barWidth;
  }, [activeIndex, barWidth, indicatorX, reduced, showIndicator]);

  const indicatorStyle = useAnimatedStyle(() => ({ transform: [{ translateX: indicatorX.value }] }));
  const pressTab = (tab: TabId) => {
    onTabPress(tab);
    if (tab !== "create" && tab !== activeTab && hapticsEnabled && !reduced && Platform.OS !== "web") {
      void selectionAsync().catch(() => {});
    }
  };
  const { unreadMessages: messageCount, refreshUnreadMessages } = useNotifications();
  useFocusEffect(
    useCallback(() => {
      void refreshUnreadMessages();
    }, [refreshUnreadMessages])
  );
  const tabsWithBadge = useMemo(
    () =>
      TABS.map((tab) =>
        tab.id === "messages" && messageCount > 0 ? { ...tab, badge: messageCount } : tab
      ),
    [messageCount]
  );

  const s = useMemo(
    () =>
      StyleSheet.create({
        dock: {
          position: "absolute",
          left: DOCK_H_PAD,
          right: DOCK_H_PAD,
          bottom: Math.max(bottomInset, 10),
          zIndex: 50,
          height: BAR_HEIGHT,
          borderRadius: 22,
          backgroundColor: colors.surface,
          ...navShadow(mode)
        },
        shell: {
          flex: 1,
          borderRadius: 22,
          overflow: "hidden",
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border
        },
        blurFill: { ...StyleSheet.absoluteFill },
        tint: {
          ...StyleSheet.absoluteFill,
          backgroundColor:
            mode === "dark" ? "rgba(20,28,43,0.92)" : "rgba(255,255,255,0.94)"
        },
        bar: {
          flex: 1,
          flexDirection: "row",
          alignItems: "center",
          paddingHorizontal: BAR_PADDING
        },
        tab: {
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          minHeight: 44,
          height: "100%",
          gap: 3
        },
        pressed: { opacity: 0.65 },
        iconWrap: {
          width: TAB_HIGHLIGHT_WIDTH,
          height: TAB_HIGHLIGHT_HEIGHT,
          alignItems: "center",
          justifyContent: "center"
        },
        label: {
          fontFamily: fonts.medium,
          fontSize: 11,
          fontWeight: "500",
          color: colors.textSecondary,
          letterSpacing: 0
        },
        labelActive: {
          fontFamily: fonts.semiBold,
          color: colors.primary,
          fontWeight: "600"
        },
        createBtn: {
          width: CREATE_SIZE,
          height: CREATE_SIZE,
          borderRadius: CREATE_SIZE / 2,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: colors.primary,
          ...Platform.select({
            ios: {
              shadowColor: colors.primary,
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.28,
              shadowRadius: 4
            },
            android: { elevation: 3 },
            default: {}
          })
        },
        badge: {
          position: "absolute",
          top: -2,
          right: -4,
          minWidth: 16,
          height: 16,
          borderRadius: 8,
          backgroundColor: colors.error,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 3,
          borderWidth: 1.5,
          borderColor: mode === "dark" ? colors.surface : "#FFFFFF"
        },
        badgeText: {
          fontFamily: fonts.bold,
          fontSize: 9,
          fontWeight: "700",
          color: colors.white
        }
      }),
    [bottomInset, colors, mode]
  );

  return (
    <View style={s.dock} pointerEvents="box-none">
      <View style={s.shell}>
        <BlurView
          intensity={Platform.OS === "ios" ? 64 : 42}
          tint={mode === "dark" ? "dark" : "light"}
          style={s.blurFill}
          pointerEvents="none"
        />
        <View style={s.tint} pointerEvents="none" />
        <View style={s.bar} accessibilityRole="tablist"
          onLayout={({ nativeEvent }) => setBarWidth(nativeEvent.layout.width)}>
          {showIndicator && (
            <Animated.View pointerEvents="none" accessible={false}
              style={[{ position: "absolute", left: 0, top: iconTop }, indicatorStyle]}>
              <TabHighlight color={highlightColor} />
            </Animated.View>
          )}
          {tabsWithBadge.map((tab) => {
            const isActive = activeTab === tab.id;
            const isCreate = tab.id === "create";

            if (isCreate) {
              return (
                <Pressable
                  key={tab.id}
                  style={({ pressed }) => [s.tab, pressed && s.pressed]}
                  onPress={() => pressTab("create")}
                  accessibilityRole="button"
                  accessibilityLabel="Create post"
                >
                  <View style={s.createBtn}>
                    <Ionicons name="add" size={22} color={colors.white} />
                  </View>
                  <Text style={s.label} numberOfLines={1}>
                    {tab.label}
                  </Text>
                </Pressable>
              );
            }

            return (
              <Pressable
                key={tab.id}
                style={({ pressed }) => [s.tab, pressed && s.pressed]}
                onPress={() => pressTab(tab.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: isActive }}
                accessibilityLabel={tab.badge ? `${tab.label}, ${tab.badge} unread ${tab.badge === 1 ? "conversation" : "conversations"}` : tab.label}
              >
                <View style={s.iconWrap}
                  onLayout={tab.id === "home" ? ({ nativeEvent }) => setIconTop(nativeEvent.layout.y) : undefined}>
                  {isActive && !showIndicator && (
                    <View style={StyleSheet.absoluteFill} pointerEvents="none">
                      <TabHighlight color={highlightColor} />
                    </View>
                  )}
                  <TabIcon
                    tab={tab}
                    active={isActive}
                    activeColor={colors.primary}
                    idleColor={colors.textSecondary}
                    reduced={reduced}
                  />
                  {tab.badge != null && tab.badge > 0 ? (
                    <View style={s.badge}>
                      <Text style={s.badgeText}>{tab.badge > 99 ? "99+" : tab.badge}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={[s.label, isActive && s.labelActive]} numberOfLines={1}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

export const BottomTabBar = memo(BottomTabBarInner);
export const FLOATING_TAB_BAR_HEIGHT = BAR_HEIGHT + 12;

export { BAR_HEIGHT as BOTTOM_TAB_BAR_HEIGHT };
