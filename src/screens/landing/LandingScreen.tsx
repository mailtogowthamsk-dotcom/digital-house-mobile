import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  Image,
  useWindowDimensions,
  Platform,
  StatusBar,
  BackHandler
} from "react-native";
import { useSafeAreaFrame, useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Image as ExpoImage } from "expo-image";
import Ionicons from "@expo/vector-icons/Ionicons";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { getLandingContact, getLandingContent, type LandingContact } from "../../api/landing.api";
import { HeritageGallery } from "../../components/landing/HeritageGallery";
import { LandingContactPopup } from "../../components/landing/LandingContactPopup";
import { fonts } from "../../theme/fonts";
import { appAlert } from "../../utils/appAlert";
import { consumeApprovalReauthNotice } from "../../auth/approvalReauth";

const H_PAD = 16;
const CARD_GAP = 6;
const BODY_MAX_WIDTH = 560;

const LOGO = require("../../../assets/logo_digital_house.png");
const SCENERY = require("../../../assets/landing_scenery.jpg");

const GREEN = "#14563F";
const GREEN_BRIGHT = "#1C6C50";
const GREEN_DEEP = "#163E31";
const CARD_SHADOW = "#0B3D1E";

const FALLBACK_HEADLINE =
  "கல்வெட்டுகளில் நின்ற வீரம்... இனி கணிப்பொறி உலகிலும் வெல்லும்!";

function headlineLines(text: string): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  const ellipsis = normalized.includes("...") ? "..." : normalized.includes("…") ? "…" : null;
  if (ellipsis) {
    const split = normalized.indexOf(ellipsis) + ellipsis.length;
    const first = normalized.slice(0, split).trim();
    const second = normalized.slice(split).trim();
    if (first && second) return [first, second];
  }
  const midpoint = normalized.length / 2;
  const spaces = [...normalized.matchAll(/ /g)].map((match) => match.index);
  const split = spaces.reduce(
    (closest, space) => Math.abs(space - midpoint) < Math.abs(closest - midpoint) ? space : closest,
    0
  );
  return split ? [normalized.slice(0, split), normalized.slice(split + 1)] : [normalized];
}

const FEATURES: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  color: string;
  tint: string;
  title: string;
  subtitle: string;
}[] = [
  { icon: "account-group", color: "#0E6B32", tint: "#DDF3E6", title: "Matrimony", subtitle: "Find your life partner" },
  { icon: "briefcase", color: "#0A4FA0", tint: "#DCEBFA", title: "Job Portal", subtitle: "Explore career opportunities" },
  { icon: "storefront", color: "#C44700", tint: "#FFE6D4", title: "Marketplace", subtitle: "Buy & Sell locally" },
  { icon: "handshake", color: "#5B2FB0", tint: "#EBE1FF", title: "Helping Hand", subtitle: "Get help, Offer help" },
  { icon: "bullhorn", color: "#D62828", tint: "#FCDDDA", title: "Community Updates", subtitle: "Stay informed" },
  { icon: "store", color: "#145C32", tint: "#DDF3E6", title: "Business Directory", subtitle: "Discover local business" }
];

export function LandingScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const { height: screenHeight } = useSafeAreaFrame();
  const [logoError, setLogoError] = useState(false);
  const [headline, setHeadline] = useState(FALLBACK_HEADLINE);
  const [contactOpen, setContactOpen] = useState(false);
  const [contactLoading, setContactLoading] = useState(false);
  const [contact, setContact] = useState<LandingContact | null>(null);
  const availableHeight = screenHeight - insets.top - insets.bottom;
  const tight = availableHeight < 720;
  const roomy = availableHeight >= 800;
  const headlineLineHeight = tight ? 16 : 18;
  const logoSize = Math.round(Math.min(width * 0.33, availableHeight * 0.154, tight ? 90 : 130));
  const cardWidth = Math.min(140, Math.floor((Math.min(width, BODY_MAX_WIDTH) - H_PAD * 2 - CARD_GAP * 2) / 3));
  const topPad = insets.top + 4;
  const contactBtnTop = topPad;
  const popupTop = contactBtnTop + 52;
  const popupRight = H_PAD;
  const popupMaxWidth = Math.min(300, width - H_PAD * 2);

  const closeContact = useCallback(() => setContactOpen(false), []);

  const toggleContact = useCallback(() => {
    setContactOpen((open) => !open);
  }, []);

  useEffect(() => {
    const notice = consumeApprovalReauthNotice();
    if (notice) appAlert(notice.title, notice.message);
  }, []);

  useEffect(() => {
    let cancelled = false;
    getLandingContent()
      .then((res) => {
        if (cancelled) return;
        const next = res.headline?.trim();
        if (next) setHeadline(next);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Prefetch once on mount — cached; failures leave landing intact.
  useEffect(() => {
    let cancelled = false;
    setContactLoading(true);
    getLandingContact()
      .then((data) => {
        if (!cancelled) setContact(data);
      })
      .finally(() => {
        if (!cancelled) setContactLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!contactOpen) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      closeContact();
      return true;
    });
    const onKey =
      Platform.OS === "web"
        ? (e: KeyboardEvent) => {
            if (e.key === "Escape") closeContact();
          }
        : null;
    if (onKey && typeof window !== "undefined") {
      window.addEventListener("keydown", onKey);
    }
    return () => {
      sub.remove();
      if (onKey && typeof window !== "undefined") {
        window.removeEventListener("keydown", onKey);
      }
    };
  }, [contactOpen, closeContact]);

  return (
    <View style={s.root}>
      <StatusBar barStyle="dark-content" translucent backgroundColor="transparent" />
      <ExpoImage
        source={SCENERY}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        contentPosition="top center"
        accessible={false}
        pointerEvents="none"
      />
      <LinearGradient
        colors={[
          "rgba(255,248,233,0.04)",
          "rgba(255,252,245,0.70)",
          "rgba(255,252,245,0.70)",
          "rgba(228,240,229,0.28)"
        ]}
        locations={[0, 0.34, 0.54, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      {contactOpen ? (
        <Pressable
          style={s.dismissOverlay}
          onPress={closeContact}
          accessibilityLabel="Dismiss contact popup"
        />
      ) : null}

      <Pressable
        style={[
          s.contactBtn,
          contactOpen && s.contactBtnActive,
          { top: contactBtnTop, right: H_PAD }
        ]}
        onPress={toggleContact}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Contact us"
        accessibilityState={{ expanded: contactOpen }}
      >
        <Ionicons
          name={contactOpen ? "headset" : "headset-outline"}
          size={20}
          color={contactOpen ? "#FFFFFF" : GREEN_DEEP}
        />
      </Pressable>

      <LandingContactPopup
        visible={contactOpen}
        contact={contact}
        loading={contactLoading}
        top={popupTop}
        right={popupRight}
        maxWidth={popupMaxWidth}
        onClose={closeContact}
      />

      <ScrollView
        style={s.scroll}
        contentContainerStyle={[
          s.body,
          {
            paddingTop: topPad,
            paddingBottom: Math.max(insets.bottom, 8) + (tight ? 4 : 28)
          }
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={s.section}>
          <View style={[s.logoSlot, { height: logoSize }]}>
            {!logoError ? (
              <Image
                source={LOGO}
                style={{ width: logoSize, height: logoSize }}
                resizeMode="contain"
                onError={() => setLogoError(true)}
              />
            ) : (
              <Text style={s.logoFallback}>Digital House</Text>
            )}
          </View>

          <View style={s.intro}>
            <View style={[s.headlineBlock, { minHeight: Math.ceil(headlineLineHeight * fontScale) * 2 }]}>
              {headlineLines(headline).map((line, index) => (
                <Text
                  key={index}
                  style={[s.headline, tight && s.headlineTight, { lineHeight: headlineLineHeight }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.65}
                >
                  {line}
                </Text>
              ))}
            </View>
          </View>
        </View>

        <View style={s.section}>
          <HeritageGallery availableHeight={availableHeight} />

          <View style={[s.grid, !tight && s.gridSpacing]}>
            {FEATURES.map((item) => (
              <View key={item.title} style={[s.card, { width: cardWidth }, tight && s.cardTight, roomy && s.cardRoomy]}>
                <View style={[s.iconBubble, tight && s.iconTight, { backgroundColor: item.tint }]}>
                  <MaterialCommunityIcons name={item.icon} size={tight ? 15 : 17} color={item.color} />
                </View>
                <Text style={s.cardTitle} numberOfLines={2} allowFontScaling={false}>
                  {item.title}
                </Text>
                <Text style={s.cardSub} numberOfLines={2} allowFontScaling={false}>
                  {item.subtitle}
                </Text>
              </View>
            ))}
          </View>
        </View>

        <View style={s.actions}>
          <Pressable
            style={({ pressed }) => [s.primaryBtnWrap, pressed && s.pressed]}
            onPress={() => navigation.navigate("Registration")}
            accessibilityRole="button"
            accessibilityLabel="Create Account"
          >
            <LinearGradient
              colors={[GREEN_BRIGHT, GREEN]}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={s.primaryBtn}
            >
              <Text style={s.primaryBtnText} allowFontScaling={false}>
                Create Account
              </Text>
              <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
            </LinearGradient>
          </Pressable>

          <Pressable
            style={({ pressed }) => [s.secondaryBtn, pressed && s.pressed]}
            onPress={() => navigation.navigate("Login")}
            accessibilityRole="button"
            accessibilityLabel="Sign in to your account"
          >
            <Ionicons name="person" size={16} color={GREEN_DEEP} />
            <Text style={s.secondaryBtnText} allowFontScaling={false}>
              Sign in to your account
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FCF8EF" },
  dismissOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 30
  },
  contactBtn: {
    position: "absolute",
    zIndex: 35,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.95)",
    borderWidth: 1,
    borderColor: "rgba(0,77,44,0.14)",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: CARD_SHADOW,
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3
  },
  contactBtnActive: {
    backgroundColor: GREEN_DEEP,
    borderColor: GREEN_DEEP,
    shadowOpacity: 0.28
  },
  scroll: { flex: 1 },
  body: {
    flexGrow: 1,
    alignSelf: "center",
    width: "100%",
    maxWidth: BODY_MAX_WIDTH,
    paddingHorizontal: H_PAD,
    alignItems: "center",
    justifyContent: "space-between"
  },
  section: { width: "100%", alignItems: "center" },
  logoSlot: { justifyContent: "center", alignItems: "center" },
  logoFallback: {
    fontFamily: fonts.bold,
    fontSize: 20,
    color: GREEN_DEEP,
    fontWeight: "700"
  },
  intro: {
    width: "100%",
    maxWidth: 420,
    paddingHorizontal: 12,
    paddingTop: 2
  },
  headlineBlock: { width: "100%", marginTop: 8, paddingHorizontal: 4 },
  headline: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: GREEN_DEEP,
    textAlign: "center",
    fontWeight: "600"
  },
  headlineTight: { fontSize: 11 },
  grid: {
    marginTop: 4,
    marginBottom: 8,
    width: "100%",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: CARD_GAP,
    justifyContent: "center"
  },
  gridSpacing: { marginTop: 16 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    paddingVertical: 5,
    paddingHorizontal: 4,
    alignItems: "center",
    shadowColor: CARD_SHADOW,
    shadowOpacity: 0.08,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
    borderWidth: 1,
    borderColor: "rgba(0,77,44,0.1)"
  },
  cardTight: { paddingVertical: 4 },
  cardRoomy: { paddingVertical: 11 },
  iconBubble: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2
  },
  iconTight: { width: 22, height: 22 },
  cardTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    lineHeight: 14,
    color: "#0F172A",
    textAlign: "center",
    fontWeight: "700"
  },
  cardSub: {
    marginTop: 1,
    fontFamily: fonts.medium,
    fontSize: 10,
    lineHeight: 12,
    color: "#4B5563",
    textAlign: "center",
    fontWeight: "500"
  },
  actions: { width: "100%", marginTop: 4, bottom: 12 },
  primaryBtnWrap: {
    width: "100%",
    borderRadius: 28,
    overflow: "hidden",
    shadowColor: GREEN_DEEP,
    shadowOpacity: 0.32,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4
  },
  primaryBtn: {
    minHeight: 48,
    borderRadius: 28,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 18
  },
  primaryBtnText: {
    fontFamily: fonts.semiBold,
    fontSize: 16,
    color: "#FFFFFF",
    fontWeight: "700"
  },
  secondaryBtn: {
    width: "100%",
    minHeight: 44,
    marginTop: 3,
    borderRadius: 28,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "rgba(0,77,44,0.25)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8
  },
  secondaryBtnText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: GREEN_DEEP,
    fontWeight: "700"
  },
  pressed: { opacity: 0.85 }
});
