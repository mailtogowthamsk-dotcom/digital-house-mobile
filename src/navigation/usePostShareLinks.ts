import { useEffect, useState } from "react";
import { Linking } from "react-native";
import { getAuthErrorMessage } from "../api/client";
import { resolvePostShareLink } from "../api/postShare.api";
import { appAlert } from "../utils/appAlert";
import { navigationRef } from "./rootNavigation";

const shareLinkPattern = /^(?:https:\/\/konguvettuvagounder\.com\/|digitalhouse:\/\/\/?)(?:p\/)([A-Za-z0-9_-]{16})(?:[?#].*)?$/;

export function usePostShareLinks(canOpenPost: boolean, navigationKey: string) {
  const [pendingCode, setPendingCode] = useState<string | null>(null);
  const [readyKey, setReadyKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let hasIncomingLink = false;
    function capture(url: string | null) {
      if (!active || !url) return false;
      const match = shareLinkPattern.exec(url);
      if (!match) return false;
      setPendingCode(match[1]);
      return true;
    }

    const subscription = Linking.addEventListener("url", ({ url }) => {
      if (capture(url)) hasIncomingLink = true;
    });
    void Linking.getInitialURL().then((url) => {
      if (!hasIncomingLink) capture(url);
    }).catch(() => {});
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!pendingCode || !canOpenPost || readyKey !== navigationKey) return;
    const controller = new AbortController();
    void resolvePostShareLink(pendingCode, controller.signal).then((postId) => {
      if (controller.signal.aborted || !navigationRef.isReady()) return;
      setPendingCode(null);
      navigationRef.navigate("PostDetail", { postId });
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      setPendingCode(null);
      appAlert("Could not open post", getAuthErrorMessage(error) || "This post may be unavailable.");
    });

    return () => controller.abort();
  }, [pendingCode, canOpenPost, navigationKey, readyKey]);

  return () => setReadyKey(navigationKey);
}
