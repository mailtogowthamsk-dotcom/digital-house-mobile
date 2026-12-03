type MainTabDestination =
  | { screen: "MainFeed"; params?: { tab?: "home" | "explore" } }
  | { screen: "Messages"; params?: { folder?: "inbox" | "archived" | "blocked" } }
  | { screen: "Profile" };

type MainTabNavigation = {
  navigate: (name: string, params?: object, options?: { pop?: boolean }) => void;
};

export function openMainTab(navigation: MainTabNavigation, destination: MainTabDestination) {
  navigation.navigate("Home", destination, { pop: true });
}
