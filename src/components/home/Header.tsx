/**
 * Premium floating glass header — presentation polish only.
 */

import React, { memo, useMemo } from "react";
import { View, Text, StyleSheet, Pressable, Platform, Animated, Image } from "react-native";
import { BlurView } from "expo-blur";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTheme } from "../../theme/ThemeContext";
import { spacing } from "../../theme/spacing";
import { useNotificationsOptional } from "../../context/NotificationContext";
import { HeaderBackButton } from "../ui/HeaderBackButton";

const LOGO = require("../../../assets/logo_digital_house.png");

export type HeaderActionId =
  | "create"
  | "posts"
  | "jobs"
  | "marketplace"
  | "matrimony"
  | "helping-hand"
  | "prominent-people"
  | "community"
  | "messages"
  | "search-members"
  | "connections"
  | "settings"
  | "help-support"
  | "advertisements";

type HeaderProps = {
  /** Community label from DB — shown only when present. */
  communityName?: string | null;
  /** Used when NotificationContext is unavailable (e.g. before bootstrap). */
  notificationCountFallback?: number;
  messageCount?: number;
  onNotificationPress?: () => void;
  onMessagePress?: () => void;
  onMenuPress?: () => void;
  onBackPress?: () => void;
  /** 0 = fully visible, 1 = hidden (translated up). */
  hideProgress?: Animated.Value;
  topInset?: number;
};

const BAR_HEIGHT = 56;
const SIDE_WIDTH = 96;

/** Android BlurView often paints near-black; that hides dark status-bar icons in light mode. */
const USE_BLUR = Platform.OS === "ios";

function HeaderInner({
  communityName,
  notificationCountFallback = 0,
  onNotificationPress,
  onMenuPress,
  onBackPress,
  hideProgress,
  topInset = 0
}: HeaderProps) {
  const { colors, mode } = useTheme();
  // Isolate badge updates here so Home FlatList does not re-render on every count tick.
  const notifCtx = useNotificationsOptional();
  const notificationCount = notifCtx?.counts.total ?? notificationCountFallback;
  const travel = BAR_HEIGHT + topInset + 10;
  const community =
    typeof communityName === "string" && communityName.trim()
      ? communityName.trim()
      : null;

  const animStyle = hideProgress
    ? {
        transform: [
          {
            translateY: hideProgress.interpolate({
              inputRange: [0, 1],
              outputRange: [0, -travel]
            })
          }
        ],
        opacity: hideProgress.interpolate({
          inputRange: [0, 1],
          outputRange: [1, 0.12]
        })
      }
    : undefined;

  const s = useMemo(
    () =>
      StyleSheet.create({
        wrap: {
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 40,
          paddingTop: topInset,
          overflow: "hidden",
          // Opaque fill under status icons on Android (esp. light mode).
          backgroundColor: USE_BLUR ? "transparent" : colors.surface
        },
        glass: {
          ...StyleSheet.absoluteFill
        },
        tint: {
          ...StyleSheet.absoluteFill,
          backgroundColor: USE_BLUR ? colors.glass : colors.surface,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: USE_BLUR ? colors.glassBorder : colors.border
        },
        bar: {
          height: BAR_HEIGHT,
          flexDirection: "row",
          alignItems: "center",
          paddingHorizontal: spacing.md
        },
        side: {
          width: SIDE_WIDTH,
          flexDirection: "row",
          alignItems: "center"
        },
        sideLeft: {
          justifyContent: "flex-start"
        },
        sideRight: {
          justifyContent: "flex-end",
          gap: 4
        },
        center: {
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: spacing.xs
        },
        brandLogo: {
          width: 40,
          height: 40
        },
        title: {
          fontSize: 15,
          fontWeight: "700",
          letterSpacing: -0.45,
          color: colors.text,
          textAlign: "center"
        },
        subtitle: {
          marginTop: 1,
          fontSize: 11,
          fontWeight: "500",
          color: colors.textMuted,
          letterSpacing: 0.2,
          textAlign: "center"
        },
        iconBtn: {
          width: 42,
          height: 42,
          borderRadius: 21,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: mode === "dark" ? "rgba(255,255,255,0.05)" : "rgba(15,23,42,0.03)"
        },
        iconBtnPressed: {
          backgroundColor: mode === "dark" ? "rgba(255,255,255,0.1)" : "rgba(15,23,42,0.07)",
          transform: [{ scale: 0.96 }]
        },
        badge: {
          position: "absolute",
          top: 6,
          right: 6,
          minWidth: 18,
          height: 18,
          borderRadius: 9,
          backgroundColor: colors.error,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 4,
          borderWidth: 2,
          borderColor: mode === "dark" ? colors.surface : "#F3F4F8"
        },
        badgeText: {
          fontSize: 10,
          fontWeight: "700",
          color: colors.white,
          letterSpacing: -0.2
        }
      }),
    [colors, mode, topInset]
  );

  return (
    <Animated.View style={[s.wrap, animStyle]} pointerEvents="box-none">
      {USE_BLUR ? (
        <BlurView intensity={64} tint={mode === "dark" ? "dark" : "light"} style={s.glass} />
      ) : null}
      <View style={s.tint} pointerEvents="none" />
      <View style={s.bar}>
        <View style={[s.side, s.sideLeft]}>
          {onBackPress ? (
            <HeaderBackButton onPress={onBackPress} />
          ) : (
            <Image
              source={LOGO}
              style={s.brandLogo}
              resizeMode="contain"
              accessibilityLabel="Vettuvagounder"
            />
          )}
        </View>

        <View style={s.center} pointerEvents="none">
          <Text style={s.title} numberOfLines={1}>
            Digital House
          </Text>
          {community ? (
            <Text style={s.subtitle} numberOfLines={1}>
              {community}
            </Text>
          ) : null}
        </View>

        <View style={[s.side, s.sideRight]}>
          <Pressable
            style={({ pressed }) => [s.iconBtn, pressed && s.iconBtnPressed]}
            onPress={onNotificationPress}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Notifications"
          >
            <Ionicons name="notifications-outline" size={22} color={colors.text} />
            {notificationCount > 0 ? (
              <View style={s.badge}>
                <Text style={s.badgeText}>
                  {notificationCount > 99 ? "99+" : notificationCount}
                </Text>
              </View>
            ) : null}
          </Pressable>
          <Pressable
            style={({ pressed }) => [s.iconBtn, pressed && s.iconBtnPressed]}
            onPress={onMenuPress}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Menu"
          >
            <Ionicons name="menu-outline" size={23} color={colors.text} />
          </Pressable>
        </View>
      </View>
    </Animated.View>
  );
}

export const Header = memo(HeaderInner);
export { BAR_HEIGHT as FLOATING_HEADER_HEIGHT };
