// Temporary opt-in diagnostics for development builds. Log geometry and counts only.
export const chatLayoutDebugEnabled = __DEV__ && process.env.EXPO_PUBLIC_CHAT_LAYOUT_DEBUG === "1";
export const isolateChatListAnchor = __DEV__ && process.env.EXPO_PUBLIC_CHAT_DISABLE_LIST_ANCHOR === "1";

export function logChatLayout(event: string, values: Record<string, number | boolean | string> = {}) {
  if (chatLayoutDebugEnabled) console.info("[chat-layout]", Date.now(), event, values);
}
