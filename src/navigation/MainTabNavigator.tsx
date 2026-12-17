import React, { useState } from "react";
import { Keyboard, StyleSheet, View } from "react-native";
import {
  createNavigatorFactory, TabActions, TabRouter, useNavigationBuilder
} from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BottomTabBar, type TabId } from "../components/home/BottomTabBar";
import { HomeScreen } from "../screens/home/HomeScreen";
import { ProfileScreen } from "../screens/home/ProfileScreen";
import { MessagesHubScreen } from "../screens/messages/MessagesHubScreen";
import { clearFeedMediaFocus } from "../media/feedMediaFocus";
import { pauseAllFeedVideos } from "../media/feedVideoPlayback";
import { useTheme } from "../theme/ThemeContext";
import { TabCrossfadePane, useTabCrossfade } from "./TabCrossfade";

type TabOptions = { hideDock?: boolean };

function activeMainTab(route: { name: string; params?: object }): Exclude<TabId, "create"> {
  if (route.name === "Messages") return "messages";
  if (route.name === "Profile") return "profile";
  return (route.params as { tab?: string } | undefined)?.tab === "explore" ? "explore" : "home";
}

function MainTabRouter(options: Parameters<typeof TabRouter>[0]): ReturnType<typeof TabRouter> {
  const router = TabRouter({ ...options, backBehavior: "none" });
  return {
    ...router,
    getStateForAction(state, action, config) {
      if (action.type === "GO_BACK" && activeMainTab(state.routes[state.index]) !== "home") {
        return router.getStateForAction(state, TabActions.jumpTo("MainFeed", { tab: "home" }), config);
      }
      return router.getStateForAction(state, action, config);
    }
  };
}

function TabLayout(props: Parameters<typeof useNavigationBuilder>[1]) {
  const { state, navigation, descriptors, NavigationContent } = useNavigationBuilder(MainTabRouter, props);
  const active = state.routes[state.index];
  const { colors } = useTheme();
  const transition = useTabCrossfade(active.key);
  const [visited, setVisited] = useState(() => new Set([active.key]));
  if (!visited.has(active.key)) setVisited(new Set([...visited, active.key]));
  const { bottom } = useSafeAreaInsets();
  const activeTab = activeMainTab(active);
  const options = descriptors[active.key].options as TabOptions;

  const onTabPress = (tab: TabId) => {
    if (tab === "create") {
      navigation.navigate("CreatePost");
      return;
    }
    if (tab === activeTab) {
      if (tab === "home") navigation.emit({ type: "homeTabReselect", target: active.key });
      return;
    }
    Keyboard.dismiss();
    if (active.name === "MainFeed" && (tab === "home" || tab === "explore")) {
      clearFeedMediaFocus();
      pauseAllFeedVideos();
    }
    const action = tab === "messages" ? TabActions.jumpTo("Messages")
      : tab === "profile" ? TabActions.jumpTo("Profile")
      : TabActions.jumpTo("MainFeed", { tab });
    navigation.dispatch({ ...action, target: state.key });
  };

  return (
    <NavigationContent>
      <View style={[styles.root, { backgroundColor: colors.background }]}>
        {state.routes.map((route) => {
          const focused = route.key === active.key;
          if (!focused && !visited.has(route.key)) return null;
          return (
            <TabCrossfadePane key={route.key} paneKey={route.key} transition={transition}
              backgroundColor={colors.background}>
              {descriptors[route.key].render()}
            </TabCrossfadePane>
          );
        })}
        {!options.hideDock && <BottomTabBar activeTab={activeTab} onTabPress={onTabPress} bottomInset={bottom} />}
      </View>
    </NavigationContent>
  );
}

const Tabs = createNavigatorFactory(TabLayout)();

export function MainTabNavigator() {
  return (
    <Tabs.Navigator initialRouteName="MainFeed">
      <Tabs.Screen name="MainFeed" component={HomeScreen} />
      <Tabs.Screen name="Messages" component={MessagesHubScreen} />
      <Tabs.Screen name="Profile" component={ProfileScreen} />
    </Tabs.Navigator>
  );
}

const styles = StyleSheet.create({ root: { flex: 1 } });
