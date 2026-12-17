import { MainTabNavigator } from "./src/navigation/MainTabNavigator";
import { ProfileScreen } from "./src/screens/home/ProfileScreen";
import { MessagesHubScreen } from "./src/screens/messages/MessagesHubScreen";
import React, { useEffect, useMemo } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import {
  useFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold
} from "@expo-google-fonts/inter";
import { configurePushNotifications } from "./src/services/pushNotifications";
import * as ScreenOrientation from "expo-screen-orientation";
import { initFeedVideoDiskCache } from "./src/media/initVideoCache";
import { SafeAreaProvider, initialWindowMetrics } from "react-native-safe-area-context";
import { NavigationContainer } from "@react-navigation/native";
import { rootLinking } from "./src/navigation/linking";
import { usePostShareLinks } from "./src/navigation/usePostShareLinks";
import { HeaderBackButton } from "./src/components/ui/HeaderBackButton";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { AppErrorBoundary } from "./src/components/AppErrorBoundary";
import { ThemeSystemBars } from "./src/components/ThemeSystemBars";
import { ThemeProvider, useTheme } from "./src/theme/ThemeContext";
import { AppAlertProvider } from "./src/context/AppAlertContext";
import { AuthProvider, useAuth, type RootAuthRoute } from "./src/context/AuthContext";
import { PlatformProvider } from "./src/context/PlatformContext";
import { PlatformGateOverlay } from "./src/components/platform/PlatformGateOverlay";
import { AuthSplash } from "./src/components/auth/AuthSplash";
import { LandingScreen } from "./src/screens/landing/LandingScreen";
import { RegistrationScreen } from "./src/screens/auth/RegistrationScreen";
import { PendingApprovalScreen } from "./src/screens/auth/PendingApprovalScreen";
import { RegistrationCorrectionScreen } from "./src/screens/auth/RegistrationCorrectionScreen";
import { RejectedScreen } from "./src/screens/auth/RejectedScreen";
import { LoginScreen } from "./src/screens/auth/LoginScreen";
import { OtpVerifyScreen } from "./src/screens/auth/OtpVerifyScreen";
import { GoogleCompleteProfileScreen } from "./src/screens/auth/GoogleCompleteProfileScreen";
import { SetUsernameScreen } from "./src/screens/auth/SetUsernameScreen";
import { SearchMembersScreen } from "./src/screens/members/SearchMembersScreen";
import { MemberProfileScreen } from "./src/screens/members/MemberProfileScreen";
import { MemberPostsScreen } from "./src/screens/members/MemberPostsScreen";
import { ConnectionsScreen } from "./src/screens/members/ConnectionsScreen";
import { EditProfileScreen } from "./src/screens/home/EditProfileScreen";
import { MyPostsScreen } from "./src/screens/home/MyPostsScreen";
import { MyActivityScreen } from "./src/screens/home/MyActivityScreen";
import { PostDetailScreen } from "./src/screens/home/PostDetailScreen";
import { CreatePostScreen } from "./src/screens/home/CreatePostScreen";
import { CreateStoryScreen } from "./src/screens/stories/CreateStoryScreen";
import { StoryViewerScreen } from "./src/screens/stories/StoryViewerScreen";
import { MediaPreviewScreen } from "./src/screens/media/MediaPreviewScreen";
import { VideoTrimScreen } from "./src/screens/media/VideoTrimScreen";
import { MenuScreen } from "./src/screens/home/MenuScreen";
import { SettingsScreen } from "./src/screens/home/SettingsScreen";
import { LegalIndexScreen } from "./src/screens/legal/LegalIndexScreen";
import { LegalDocumentScreen } from "./src/screens/legal/LegalDocumentScreen";
import { ChatScreen } from "./src/screens/messages/ChatScreen";
import { MatrimonyHomeScreen } from "./src/screens/matrimony/MatrimonyHomeScreen";
import { AdvertisementsHomeScreen } from "./src/screens/advertisement/AdvertisementsHomeScreen";
import { AdvertisementCreateScreen } from "./src/screens/advertisement/AdvertisementCreateScreen";
import { AdvertisementDetailScreen } from "./src/screens/advertisement/AdvertisementDetailScreen";
import { MyBusinessBenefitsScreen } from "./src/screens/business/MyBusinessBenefitsScreen";
import { CreateBusinessBenefitScreen } from "./src/screens/business/CreateBusinessBenefitScreen";
import { BusinessBenefitDetailScreen } from "./src/screens/business/BusinessBenefitDetailScreen";
import { MemberBenefitsBrowseScreen } from "./src/screens/business/MemberBenefitsBrowseScreen";
import { MyBenefitClaimsScreen } from "./src/screens/business/MyBenefitClaimsScreen";
import { BenefitClaimDetailScreen } from "./src/screens/business/BenefitClaimDetailScreen";
import { VerifyBenefitClaimScreen } from "./src/screens/business/VerifyBenefitClaimScreen";
import { JobsHomeScreen } from "./src/screens/jobs/JobsHomeScreen";
import { JobApplicantsScreen } from "./src/screens/jobs/JobApplicantsScreen";
import { MarketplaceHomeScreen } from "./src/screens/marketplace/MarketplaceHomeScreen";
import { HelpingHandsHomeScreen } from "./src/screens/helpingHands/HelpingHandsHomeScreen";
import { CreateHelpRequestScreen } from "./src/screens/helpingHands/CreateHelpRequestScreen";
import { ProminentPeopleHomeScreen } from "./src/screens/prominentPeople/ProminentPeopleHomeScreen";
import { ProminentPersonProfileScreen } from "./src/screens/prominentPeople/ProminentPersonProfileScreen";
import { MatrimonySetupScreen } from "./src/screens/matrimony/MatrimonySetupScreen";
import { MatrimonyBrowseScreen } from "./src/screens/matrimony/MatrimonyBrowseScreen";
import { MatrimonyCandidateScreen } from "./src/screens/matrimony/MatrimonyCandidateScreen";
import { MatrimonyInterestsScreen } from "./src/screens/matrimony/MatrimonyInterestsScreen";
import { MatrimonyMatchesScreen } from "./src/screens/matrimony/MatrimonyMatchesScreen";
import { MatrimonySavedScreen } from "./src/screens/matrimony/MatrimonySavedScreen";
import { MatrimonyPlansScreen } from "./src/screens/matrimony/MatrimonyPlansScreen";
import { MatrimonyMySubscriptionScreen } from "./src/screens/matrimony/MatrimonyMySubscriptionScreen";
import { MatrimonyViewsScreen } from "./src/screens/matrimony/MatrimonyViewsScreen";
import { NotificationCenterScreen } from "./src/screens/notifications/NotificationCenterScreen";
import { HelpSupportHomeScreen } from "./src/screens/support/HelpSupportHomeScreen";
import { SupportFaqsScreen } from "./src/screens/support/SupportFaqsScreen";
import {
  SupportGuideDetailScreen,
  SupportGuidesScreen
} from "./src/screens/support/SupportGuidesScreen";
import { SupportContactScreen } from "./src/screens/support/SupportContactScreen";
import { SupportCreateTicketScreen } from "./src/screens/support/SupportCreateTicketScreen";
import {
  SupportMyTicketsScreen,
  SupportTicketDetailScreen
} from "./src/screens/support/SupportTicketsScreen";
import { NotificationProvider } from "./src/context/NotificationContext";
import { PushNotificationBootstrap } from "./src/components/notifications/PushNotificationBootstrap";
import { RazorpayWebCheckoutHost } from "./src/components/payments/RazorpayWebCheckoutHost";
import { LegalAcceptanceGateHost } from "./src/components/legal/LegalAcceptanceGateHost";
import { navigationRef } from "./src/navigation/rootNavigation";
import type { RootStackParamList } from "./src/navigation/types";

// Configure expo-video LRU disk cache before any player mounts.
initFeedVideoDiskCache();

export type { RootStackParamList };

const Stack = createNativeStackNavigator<RootStackParamList>();

function StackNavigator({ initialRoute }: { initialRoute: RootAuthRoute }) {
  const { mode, colors } = useTheme();
  const isDark = mode === "dark";

  const screenOptions = useMemo(
    () =>
      ({ navigation }: { navigation: { goBack: () => void; canGoBack: () => boolean } }) => ({
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.text,
        headerTitleStyle: { fontSize: 16 },
        headerShadowVisible: true,
        contentStyle: { backgroundColor: colors.background },
        headerBackVisible: false,
        headerLeftContainerStyle: { paddingLeft: Platform.OS === "ios" ? 8 : 4 },
        headerLeft: ({ canGoBack }: { canGoBack?: boolean }) =>
          canGoBack ? <HeaderBackButton onPress={() => navigation.goBack()} /> : null,
        // Native-stack statusBar* hits RNSScreenWindowTraits. On Expo Go iOS that
        // requires UIViewControllerBasedStatusBarAppearance=YES (Expo Go plist).
        // iOS appearance is handled by ThemeSystemBars (expo-status-bar) instead.
        ...(Platform.OS === "android"
          ? {
              statusBarStyle: (isDark ? "light" : "dark") as "light" | "dark",
              statusBarTranslucent: true,
              // Light canvas under status icons (Menu / stack headers). Transparent
              // + dark icons on a black window gap made light-mode icons disappear.
              statusBarBackgroundColor: isDark ? colors.background : colors.surface
            }
          : {})
      }),
    [colors.surface, colors.text, colors.background, isDark]
  );

  return (
    <>
      <ThemeSystemBars />
      <Stack.Navigator initialRouteName={initialRoute} screenOptions={screenOptions}>

        <Stack.Screen
          name="Landing"
          component={LandingScreen}
          options={{ headerShown: false, contentStyle: { backgroundColor: "transparent" } }}
        />
        <Stack.Screen
          name="Registration"
          component={RegistrationScreen}
          options={{ headerShown: false, contentStyle: { backgroundColor: "transparent" } }}
        />
        <Stack.Screen
          name="PendingApproval"
          component={PendingApprovalScreen}
          options={{ headerShown: false, contentStyle: { backgroundColor: "transparent" } }}
        />
        <Stack.Screen
          name="RegistrationCorrection"
          component={RegistrationCorrectionScreen}
          options={{ headerShown: false, contentStyle: { backgroundColor: "transparent" } }}
        />
        <Stack.Screen
          name="Rejected"
          component={RejectedScreen}
          options={{ headerShown: false, contentStyle: { backgroundColor: "transparent" } }}
        />
        <Stack.Screen
          name="Login"
          component={LoginScreen}
          options={{ headerShown: false, contentStyle: { backgroundColor: "transparent" } }}
        />
        <Stack.Screen
          name="OtpVerify"
          component={OtpVerifyScreen}
          options={{ headerShown: false, animation: "none", contentStyle: { backgroundColor: "#FCF8EF" } }}
        />
        <Stack.Screen
          name="GoogleCompleteProfile"
          component={GoogleCompleteProfileScreen}
          options={{ headerShown: false, contentStyle: { backgroundColor: "transparent" } }}
        />
        <Stack.Screen
          name="SetUsername"
          component={SetUsernameScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen name="Home" component={MainTabNavigator} options={{ headerShown: false }} />
        <Stack.Screen name="SearchMembers" component={SearchMembersScreen} options={{ title: "Find Members" }} />
        <Stack.Screen name="Connections" component={ConnectionsScreen} options={{ title: "Connections" }} />
        <Stack.Screen name="MemberProfile" component={MemberProfileScreen} options={{ title: "Member Profile" }} />
        <Stack.Screen name="MemberPosts" component={MemberPostsScreen} options={{ headerShown: false }} />
        <Stack.Screen name="EditProfile" component={EditProfileScreen} options={{ title: "Edit Profile" }} />
        <Stack.Screen name="MyPosts" component={MyPostsScreen} options={{ headerShown: false }} />
        <Stack.Screen name="MyActivity" component={MyActivityScreen} options={{ headerShown: false }} />
        <Stack.Screen name="PostDetail" component={PostDetailScreen} options={{ title: "Post" }} />
        <Stack.Screen name="CreatePost" component={CreatePostScreen} options={{ title: "Create Post" }} />
        <Stack.Screen name="CreateStory" component={CreateStoryScreen} options={{ headerShown: false }} />
        <Stack.Screen
          name="StoryViewer"
          component={StoryViewerScreen}
          options={{
            headerShown: false,
            animation: "fade",
            gestureEnabled: true
          }}
        />
        <Stack.Screen
          name="MediaPreview"
          component={MediaPreviewScreen}
          options={{ headerShown: false, animation: "fade" }}
        />
        <Stack.Screen
          name="VideoTrim"
          component={VideoTrimScreen}
          options={{ headerShown: false, animation: "slide_from_bottom" }}
        />
        <Stack.Screen name="Menu" component={MenuScreen} options={{ headerShown: false }} />
        <Stack.Screen name="MenuProfile" component={ProfileScreen} options={{ headerShown: false }} />
        <Stack.Screen name="MenuMessages" component={MessagesHubScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: "Settings" }} />
        <Stack.Screen name="LegalIndex" component={LegalIndexScreen} options={{ title: "Legal" }} />
        <Stack.Screen name="LegalDocument" component={LegalDocumentScreen} options={{ title: "Legal" }} />
        <Stack.Screen
          name="Notifications"
          component={NotificationCenterScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen name="Chat" component={ChatScreen} options={{ headerShown: false }} />
        <Stack.Screen name="JobsHome" component={JobsHomeScreen} options={{ headerShown: false }} />
        <Stack.Screen name="JobApplicants" component={JobApplicantsScreen} options={{ headerShown: false }} />
        <Stack.Screen name="MarketplaceHome" component={MarketplaceHomeScreen} options={{ headerShown: false }} />
        <Stack.Screen name="HelpingHandsHome" component={HelpingHandsHomeScreen} options={{ headerShown: false }} />
        <Stack.Screen name="CreateHelpRequest" component={CreateHelpRequestScreen} options={{ headerShown: false }} />
        <Stack.Screen
          name="ProminentPeopleHome"
          component={ProminentPeopleHomeScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="ProminentPersonProfile"
          component={ProminentPersonProfileScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen name="MatrimonyHome" component={MatrimonyHomeScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AdvertisementsHome" component={AdvertisementsHomeScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AdvertisementCreate" component={AdvertisementCreateScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AdvertisementDetail" component={AdvertisementDetailScreen} options={{ headerShown: false }} />
        <Stack.Screen
          name="MyBusinessBenefits"
          component={MyBusinessBenefitsScreen}
          options={{ title: "Member Benefits" }}
        />
        <Stack.Screen
          name="CreateBusinessBenefit"
          component={CreateBusinessBenefitScreen}
          options={{ title: "Create Benefit" }}
        />
        <Stack.Screen
          name="BusinessBenefitDetail"
          component={BusinessBenefitDetailScreen}
          options={{ title: "Benefit" }}
        />
        <Stack.Screen
          name="MemberBenefitsBrowse"
          component={MemberBenefitsBrowseScreen}
          options={{ title: "Member Benefits" }}
        />
        <Stack.Screen
          name="MyBenefitClaims"
          component={MyBenefitClaimsScreen}
          options={{ title: "My Claims" }}
        />
        <Stack.Screen
          name="BenefitClaimDetail"
          component={BenefitClaimDetailScreen}
          options={{ title: "Claim Code" }}
        />
        <Stack.Screen
          name="VerifyBenefitClaim"
          component={VerifyBenefitClaimScreen}
          options={{ title: "Verify Claim" }}
        />
        <Stack.Screen name="MatrimonySetup" component={MatrimonySetupScreen} options={{ title: "Matrimony Profile" }} />
        <Stack.Screen name="MatrimonyBrowse" component={MatrimonyBrowseScreen} options={{ headerShown: false }} />
        <Stack.Screen name="MatrimonyCandidate" component={MatrimonyCandidateScreen} options={{ headerShown: false }} />
        <Stack.Screen name="MatrimonyInterests" component={MatrimonyInterestsScreen} options={{ headerShown: false }} />
        <Stack.Screen name="MatrimonyMatches" component={MatrimonyMatchesScreen} options={{ headerShown: false }} />
        <Stack.Screen name="MatrimonySaved" component={MatrimonySavedScreen} options={{ headerShown: false }} />
        <Stack.Screen name="MatrimonyPlans" component={MatrimonyPlansScreen} options={{ headerShown: false }} />
        <Stack.Screen
          name="MatrimonyMySubscription"
          component={MatrimonyMySubscriptionScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen name="MatrimonyViews" component={MatrimonyViewsScreen} options={{ headerShown: false }} />
        <Stack.Screen name="HelpSupport" component={HelpSupportHomeScreen} options={{ title: "Help & Support" }} />
        <Stack.Screen name="SupportFaqs" component={SupportFaqsScreen} options={{ title: "FAQs" }} />
        <Stack.Screen name="SupportGuides" component={SupportGuidesScreen} options={{ title: "How-to Guides" }} />
        <Stack.Screen
          name="SupportGuideDetail"
          component={SupportGuideDetailScreen}
          options={{ title: "Guide" }}
        />
        <Stack.Screen name="SupportContact" component={SupportContactScreen} options={{ title: "Contact Support" }} />
        <Stack.Screen
          name="SupportCreateTicket"
          component={SupportCreateTicketScreen}
          options={{ title: "New Request" }}
        />
        <Stack.Screen name="SupportMyTickets" component={SupportMyTicketsScreen} options={{ title: "My Requests" }} />
        <Stack.Screen
          name="SupportTicketDetail"
          component={SupportTicketDetailScreen}
          options={{ title: "Ticket" }}
        />
      </Stack.Navigator>
    </>
  );
}

function AppNavigation() {
  const { status, initialRoute, sessionEpoch } = useAuth();

  /**
   * Remount the ENTIRE NavigationContainer when the auth gate flips
   * (signed-out ↔ signed-in). Remounting only StackNavigator inside a sticky
   * container left users stuck on OtpVerify after a successful OTP verify,
   * even though the token was already saved (cold start then looked "logged in").
   */
  const navKey =
    status === "signedOut"
      ? `auth:${sessionEpoch}`
      : `app:${sessionEpoch}:${initialRoute}`;
  const onNavigationReady = usePostShareLinks(status === "home", navKey);

  if (status === "loading") {
    return <AuthSplash />;
  }

  return (
    <NavigationContainer key={navKey} ref={navigationRef} linking={rootLinking as any} onReady={onNavigationReady}>
      <StackNavigator initialRoute={initialRoute} />
      <PushNotificationBootstrap />
      <PlatformGateOverlay />
      <LegalAcceptanceGateHost />
    </NavigationContainer>
  );
}

export default function App() {
  useEffect(() => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { startupMark } = require("./src/utils/startupTiming") as {
        startupMark: (n: string) => void;
      };
      startupMark("app_mount");
    } catch {
      /* metrics */
    }
  }, []);
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold
  });

  useEffect(() => {
    void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => undefined);
    void configurePushNotifications();
  }, []);

  if (!fontsLoaded) {
    return null;
  }

  return (
    <GestureHandlerRootView style={styles.root}>
      <AppErrorBoundary>
        <SafeAreaProvider initialMetrics={initialWindowMetrics}>
          <ThemeProvider>
            <ThemedAppShell>
              <AppAlertProvider>
                <AuthProvider>
                  <PlatformProvider>
                    <NotificationProvider>
                      <AppNavigation />
                      <RazorpayWebCheckoutHost />
                    </NotificationProvider>
                  </PlatformProvider>
                </AuthProvider>
              </AppAlertProvider>
            </ThemedAppShell>
          </ThemeProvider>
        </SafeAreaProvider>
      </AppErrorBoundary>
    </GestureHandlerRootView>
  );
}

/** Root fill color follows theme so status-bar icons always sit on a contrasting canvas. */
function ThemedAppShell({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <View style={[styles.shell, { backgroundColor: colors.background }]}>{children}</View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F5F6F8" },
  shell: { flex: 1 }
});
