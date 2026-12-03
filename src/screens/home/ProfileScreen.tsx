import React, { useEffect, useCallback, useState, useMemo, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  RefreshControl
} from "react-native";
import { useNavigation, useFocusEffect, useRoute } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useProfile } from "../../hooks/useProfile";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../theme/ThemeContext";
import { typography } from "../../theme/typography";
import { spacing, radius } from "../../theme/spacing";
import { messages } from "../../theme/messages";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog";
import { HeaderBackButton } from "../../components/ui/HeaderBackButton";
import {
  ProfileHeader,
  PersonalInfoSection,
  CommunityInfoSection,
  ProfessionalInfoSection,
  BusinessProfileSection,
  ProfileContentLinks,
  ActionButtons,
  ProfileSkeleton
} from "../../components/profile";
import { MemberBenefitsProfileSection } from "../../components/profile/MemberBenefitsProfileSection";
import { FLOATING_TAB_BAR_HEIGHT } from "../../components/home";

/** Profile Screen – overview + links to My Posts / My Activity screens. */
export function ProfileScreen() {
  const { refreshSession, signOut, user } = useAuth();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const isMainTab = useRoute().name === "Profile";
  const { colors } = useTheme();
  const { profile, loading, error, refetch } = useProfile();
  const [refreshing, setRefreshing] = useState(false);
  const [logoutDialogVisible, setLogoutDialogVisible] = useState(false);

  const tabBottomPad = Math.max(insets.bottom, 8) + (isMainTab ? FLOATING_TAB_BAR_HEIGHT : 0) + 16;

  const s = useMemo(
    () =>
      StyleSheet.create({
        container: { flex: 1, backgroundColor: colors.background },
        tabHeader: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: 16, backgroundColor: colors.surface },
        tabTitle: { color: colors.text, fontSize: 16, fontWeight: "600" },
        centered: {
          justifyContent: "center",
          alignItems: "center",
          paddingHorizontal: spacing.xxl
        },
        listContent: {
          flexGrow: 1,
          width: "100%",
          maxWidth: 640,
          alignSelf: "center",
          paddingHorizontal: spacing.md,
          paddingTop: spacing.sm,
          paddingBottom: tabBottomPad
        },
        errorIconWrap: {
          width: 88,
          height: 88,
          borderRadius: 44,
          backgroundColor: colors.error + "12",
          alignItems: "center",
          justifyContent: "center",
          marginBottom: spacing.lg
        },
        errorTitle: { ...typography.h3, color: colors.text, marginBottom: spacing.xs },
        errorText: {
          ...typography.bodySmall,
          color: colors.textSecondary,
          textAlign: "center"
        },
        retryBtn: {
          marginTop: spacing.xl,
          minHeight: 52,
          paddingVertical: spacing.md,
          paddingHorizontal: spacing.xxl,
          backgroundColor: colors.primary,
          borderRadius: radius.button,
          alignItems: "center",
          justifyContent: "center"
        },
        pressed: { opacity: 0.9 },
        retryBtnText: { ...typography.buttonSmall, color: colors.white }
      }),
    [colors, tabBottomPad]
  );

  const profileFocusOnceRef = useRef(false);
  const profileLastFetchRef = useRef(0);

  useEffect(() => {
    if (profile) profileLastFetchRef.current = Date.now();
  }, [profile]);

  useFocusEffect(
    useCallback(() => {
      // useProfile already fetches on mount — skip first focus entirely.
      // Do not stamp lastFetch until we have profile data, or a failed first
      // load can block refetch for 60s.
      if (!profileFocusOnceRef.current) {
        profileFocusOnceRef.current = true;
        return;
      }
      if (profile && Date.now() - profileLastFetchRef.current < 60_000) return;
      profileLastFetchRef.current = Date.now();
      void refetch();
    }, [refetch, profile])
  );

  useEffect(() => {
    if (error?.status !== 401 && error?.status !== 403) return;
    // The shared auth gate uses the current account status to choose a route.
    void refreshSession().catch(() => {});
  }, [error, refreshSession]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    profileLastFetchRef.current = Date.now();
    await refetch();
    setRefreshing(false);
  }, [refetch]);

  const onLogoutPress = useCallback(() => setLogoutDialogVisible(true), []);
  const onLogoutConfirm = useCallback(async () => {
    setLogoutDialogVisible(false);
    await signOut();
    navigation.reset({ index: 0, routes: [{ name: "Landing" }] });
  }, [navigation, signOut]);
  const onLogoutCancel = useCallback(() => setLogoutDialogVisible(false), []);
  const onEditPress = useCallback(() => navigation.navigate("EditProfile"), [navigation]);

  const listHeader = useMemo(() => {
    if (!profile) return null;
    const username = profile.username?.trim() || user?.username?.trim() || null;
    const personalSection = (profile.sections?.personal ?? null) as Record<string, unknown> | null;
    const communitySection = (profile.sections?.community ?? null) as Record<string, unknown> | null;
    const textValue = (value: unknown) => (typeof value === "string" ? value : null);
    const currentLocation = textValue(personalSection?.currentLocation)?.trim() || null;
    const headerLocation =
      currentLocation ||
      [profile.personal_info?.city, profile.personal_info?.district].filter(Boolean).join(", ") ||
      null;
    return (
      <>
        <ProfileHeader
          name={profile.name}
          username={username}
          profile_image={profile.profile_image}
          verified={profile.verified}
          member_since={profile.member_since}
          location={headerLocation}
          completion_percentage={profile.completion_percentage}
          stats={{
            posts: profile.stats?.total_posts ?? 0,
            jobs: profile.stats?.jobs_posted ?? 0,
            marketplace: profile.stats?.marketplace_items ?? 0,
            connections: profile.stats?.connections_count ?? 0
          }}
          onEditPress={onEditPress}
          onConnectionsPress={() => navigation.navigate("Connections")}
        />
        <ProfileContentLinks
          totalPosts={profile.stats?.total_posts ?? 0}
          onMyPostsPress={() => navigation.navigate("MyPosts")}
          onMyActivityPress={() => navigation.navigate("MyActivity")}
          onMemberBenefitsPress={() => navigation.navigate("MemberBenefitsBrowse")}
          onMyClaimsPress={() => navigation.navigate("MyBenefitClaims")}
        />
        <PersonalInfoSection
          fullName={profile.name}
          personal={profile.personal_info}
          currentLocation={currentLocation}
          maritalStatus={textValue(personalSection?.maritalStatus)}
          fatherName={textValue(personalSection?.fatherName)}
          address={textValue(personalSection?.address)}
          hobbies={textValue(personalSection?.hobbies)}
          instagram={textValue(personalSection?.instagram)}
          facebook={textValue(personalSection?.facebook)}
          linkedin={textValue(personalSection?.linkedin)}
        />
        <CommunityInfoSection
          community={{
            kulam: textValue(communitySection?.kulam),
            kulaDeivam: textValue(communitySection?.kulaDeivam),
            nativeVillage: textValue(communitySection?.nativeVillage),
            nativeTaluk: textValue(communitySection?.nativeTaluk),
            nativeDistrict: profile.sections?.basic?.native_district ?? profile.personal_info?.district
          }}
        />
        <ProfessionalInfoSection
          professional={profile.professional_info}
          occupation={textValue(personalSection?.occupation)}
          workStudyDetails={textValue(personalSection?.workStudyDetails)}
        />
        <BusinessProfileSection
          visible={profile.show_business === true}
          business={
            profile.sections?.business
              ? {
                  businessName: (profile.sections.business as any).businessName ?? null,
                  businessType: (profile.sections.business as any).businessType ?? null,
                  businessDescription: (profile.sections.business as any).businessDescription ?? null,
                  businessAddress: (profile.sections.business as any).businessAddress ?? null,
                  businessPhone: (profile.sections.business as any).businessPhone ?? null,
                  businessWebsite: (profile.sections.business as any).businessWebsite ?? null
                }
              : null
          }
        />
        {profile.show_business === true && user?.id ? (
          <MemberBenefitsProfileSection businessOwnerId={user.id} isOwner />
        ) : null}
      </>
    );
  }, [profile, navigation, user?.username, user?.id, onEditPress]);

  const listFooter = useMemo(
    () => (
      <>
        <ActionButtons onLogoutPress={onLogoutPress} />
        <ConfirmDialog
          visible={logoutDialogVisible}
          title={messages.confirm.logoutTitle}
          message={messages.confirm.logoutMessage}
          confirmLabel={messages.confirm.logoutConfirm}
          cancelLabel={messages.confirm.logoutCancel}
          onConfirm={onLogoutConfirm}
          onCancel={onLogoutCancel}
          variant="destructive"
        />
      </>
    ),
    [onLogoutPress, logoutDialogVisible, onLogoutConfirm, onLogoutCancel]
  );

  const header = (
    <View style={[s.tabHeader, { minHeight: 52 + insets.top, paddingTop: insets.top }]}>
      <HeaderBackButton onPress={navigation.goBack} />
      <Text accessibilityRole="header" style={s.tabTitle}>Profile</Text>
    </View>
  );

  if (loading && !profile) {
    return (
      <View style={s.container}>
        {header}
        <ProfileSkeleton />
      </View>
    );
  }

  if (error && !profile) {
    return (
      <View style={s.container}>
        {header}
        <View style={[s.container, s.centered]}>
          <View style={s.errorIconWrap}>
            <Ionicons name="cloud-offline-outline" size={48} color={colors.error} />
          </View>
          <Text style={s.errorTitle}>Couldn't load profile</Text>
          <Text style={s.errorText}>{error.message || messages.error.loadProfile}</Text>
          <Pressable style={({ pressed }) => [s.retryBtn, pressed && s.pressed]} onPress={refetch}>
            <Text style={s.retryBtnText}>Try again</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (!profile) return null;

  return (
    <View style={s.container}>
      {header}
      <FlatList
        style={s.container}
        data={[]}
        renderItem={() => null}
        ListHeaderComponent={<View>{listHeader}</View>}
        ListFooterComponent={<View>{listFooter}</View>}
        contentContainerStyle={s.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />
        }
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}
