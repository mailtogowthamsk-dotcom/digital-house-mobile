import { openMainTab } from "./mainTabs";

/** Return to the shared shell and show the inbox. */
export function openMessagesInbox(navigation: Parameters<typeof openMainTab>[0]): void {
  openMainTab(navigation, { screen: "Messages", params: { folder: "inbox" } });
}
