import { openMainTab } from "./mainTabs";
import type { NavigationProp } from "@react-navigation/native";
import type { NotificationItem } from "../api/notifications.api";
import { getStory } from "../api/stories.api";
import { appAlert } from "../utils/appAlert";

type Nav = NavigationProp<Record<string, object | undefined>>;

export function navigateFromNotification(navigation: Nav, item: NotificationItem) {
  if (!item.id || item.id <= 0) {
    navigation.navigate("Notifications");
    return;
  }

  const targetId = item.actionTargetId ? Number(item.actionTargetId) : null;
  const actorId = item.actorUserId ?? targetId;

  switch (item.actionType) {
    case "OPEN_OFFICIAL_STORY": {
      const storyId = Number(item.officialStoryId);
      if (!Number.isSafeInteger(storyId) || storyId <= 0) break;
      void getStory(storyId).then((story) => {
        navigation.navigate("StoryViewer", {
          groups: [{
            user: { id: 0, name: "VettuvaGounder", username: null, profile_image: null },
            has_unseen: !story.viewed_by_me, latest_at: story.created_at,
            is_own: false, is_official: true, stories: [story]
          }]
        });
      }).catch(() => appAlert("Story unavailable", "This story may have expired or been removed."));
      break;
    }
    case "OPEN_PROMINENT_PERSON": {
      const personId = Number(item.prominentPersonId ?? item.actionTargetId);
      if (Number.isSafeInteger(personId) && personId > 0) {
        navigation.navigate("ProminentPersonProfile", { id: personId });
      } else {
        navigation.navigate("ProminentPeopleHome");
      }
      break;
    }
    case "OPEN_POST":
    case "OPEN_POST_COMMENT":
      if (targetId) navigation.navigate("PostDetail", { postId: targetId });
      break;
    case "OPEN_CHAT":
      if (actorId) {
        navigation.navigate("Chat", {
          otherUserId: actorId,
          name: item.actorName ?? "Chat",
          profileImage: item.image
        });
      } else {
        openMainTab(navigation, { screen: "Messages", params: { folder: "inbox" } });
      }
      break;
    case "OPEN_MATRIMONY_HOME":
      navigation.navigate("MatrimonyHome");
      break;
    case "OPEN_MATRIMONY_INTERESTS":
      navigation.navigate("MatrimonyInterests");
      break;
    case "OPEN_MATRIMONY_MATCHES":
      navigation.navigate("MatrimonyMatches");
      break;
    case "OPEN_MATRIMONY_CANDIDATE":
      if (actorId) navigation.navigate("MatrimonyCandidate", { userId: actorId });
      else navigation.navigate("MatrimonyBrowse");
      break;
    case "OPEN_MATRIMONY_SETUP":
      navigation.navigate("MatrimonySetup");
      break;
    case "OPEN_MATRIMONY_PLANS":
      navigation.navigate("MatrimonyPlans");
      break;
    case "OPEN_MATRIMONY_MY_SUBSCRIPTION":
      navigation.navigate("MatrimonyMySubscription");
      break;
    case "OPEN_MATRIMONY_VIEWS":
      navigation.navigate("MatrimonyViews");
      break;
    case "OPEN_JOBS":
      navigation.navigate("JobsHome");
      break;
    case "OPEN_MY_JOB_APPLICATIONS":
      navigation.navigate("JobsHome", { initialMode: "applications" });
      break;
    case "OPEN_MARKETPLACE":
      navigation.navigate("MarketplaceHome");
      break;
    case "OPEN_HELPING_HANDS":
      navigation.navigate("HelpingHandsHome");
      break;
    case "OPEN_MESSAGES":
      openMainTab(navigation, { screen: "Messages", params: { folder: "inbox" } });
      break;
    case "OPEN_CONNECTION_REQUESTS":
      navigation.navigate("Connections");
      break;
    case "OPEN_MEMBER_PROFILE":
      if (actorId) {
        navigation.navigate("MemberProfile", { userId: actorId });
      } else {
        navigation.navigate("Connections");
      }
      break;
    case "OPEN_SUPPORT_TICKET":
      if (targetId) navigation.navigate("SupportTicketDetail", { ticketId: targetId });
      else navigation.navigate("SupportMyTickets");
      break;
    case "OPEN_HELP_SUPPORT":
      navigation.navigate("HelpSupport");
      break;
    case "OPEN_REGISTRATION_CORRECTION":
      navigation.navigate("RegistrationCorrection");
      break;
    case "OPEN_PENDING_APPROVAL":
      navigation.navigate("PendingApproval");
      break;
    case "OPEN_BUSINESS_BENEFIT":
      if (targetId) navigation.navigate("BusinessBenefitDetail", { benefitId: targetId });
      else navigation.navigate("MyBusinessBenefits");
      break;
    case "OPEN_BUSINESS_BENEFITS_MINE":
      if (item.type === "BUSINESS_BENEFIT_CLAIMED") {
        navigation.navigate("VerifyBenefitClaim");
      } else {
        navigation.navigate("MyBusinessBenefits");
      }
      break;
    case "OPEN_BENEFIT_CLAIM":
      if (targetId) navigation.navigate("BenefitClaimDetail", { claimId: targetId });
      else navigation.navigate("MyBenefitClaims");
      break;
    default:
      if (item.category === "MATRIMONY") navigation.navigate("MatrimonyHome");
      else if (item.category === "MESSAGES") openMainTab(navigation, { screen: "Messages", params: { folder: "inbox" } });
      else if (item.category === "SYSTEM") navigation.navigate("Notifications");
      else if (targetId) navigation.navigate("PostDetail", { postId: targetId });
      break;
  }
}
