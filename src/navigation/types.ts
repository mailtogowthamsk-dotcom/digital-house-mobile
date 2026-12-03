import type { NavigatorScreenParams } from "@react-navigation/native";

export type MainTabParamList = {
  MainFeed: { tab?: "home" | "explore" } | undefined;
  Messages: { folder?: "inbox" | "archived" | "blocked" } | undefined;
  Profile: undefined;
};

export type RootStackParamList = {
  Landing: undefined;
  Registration: { googleEmail?: string; gender?: "Male" | "Female" } | undefined;
  PendingApproval: undefined;
  RegistrationCorrection: undefined;
  Rejected: { message?: string };
  Login: undefined;
  GoogleCompleteProfile: undefined;
  SetUsername: undefined;
  SearchMembers: { context?: "messages" } | undefined;
  Connections: undefined;
  MemberProfile: { userId?: number; username?: string };
  MemberPosts: {
    userId: number;
    username?: string;
    name?: string;
    profileImage?: string | null;
  };
  OtpVerify: { email: string };
  Home: NavigatorScreenParams<MainTabParamList> | undefined;
  EditProfile: undefined;
  MyPosts: undefined;
  MyActivity: undefined;
  PostDetail: { postId: number };
  CreatePost: { initialPostType?: string; editPostId?: number } | undefined;
  CreateStory: undefined;
  StoryViewer: {
    groups: import("../api/stories.api").StoryGroup[];
    initialGroupIndex?: number;
    initialStoryIndex?: number;
  };
  /** In-app photo/video review before Create Post upload. */
  MediaPreview: {
    mode?: "create" | "replace";
    /** When false, picker replacement is images-only (marketplace / stories). */
    allowVideo?: boolean;
    /** Review this attachment without opening a second media picker. */
    cropOnly?: boolean;
    /** Stories use 9:16 crop frame by default. */
    defaultCropRatio?: import("../media/cropTypes").CropRatioId;
  } | undefined;
  /** Trim long videos to ≤ 60s + pick cover frame. */
  VideoTrim: undefined;
  Menu: { messageCount?: number };
  MenuProfile: undefined;
  MenuMessages: MainTabParamList["Messages"];
  Settings: undefined;
  /** Catalog of published legal documents (Settings). */
  LegalIndex: undefined;
  /** Single published legal document (HTML body from API). */
  LegalDocument: {
    title?: string;
    documentKey?: string;
    slug?: string;
  };
  Chat: {
    otherUserId: number;
    name: string;
    profileImage?: string | null;
    online?: boolean;
    /** Prefer passing from MessagesHub to avoid a full inbox fetch. */
    muted?: boolean;
    archived?: boolean;
    left?: boolean;
    /** One-shot composer attachment — applied only when shareForUserId matches. */
    sharePostId?: number;
    shareForUserId?: number;
    shareNonce?: number;
    sharePreview?: import("./chatShare").ChatSharePreview;
    initialMessage?: string;
  };
  JobsHome: { initialMode?: "browse" | "mine" | "applications" } | undefined;
  JobApplicants: { postId: number; jobTitle?: string };
  MarketplaceHome: undefined;
  HelpingHandsHome: undefined;
  CreateHelpRequest: { editPostId?: number } | undefined;
  ProminentPeopleHome: undefined;
  ProminentPersonProfile: { id: number };
  MatrimonyHome: undefined;
  MatrimonySetup: undefined;
  MatrimonyBrowse: undefined;
  MatrimonyCandidate: { userId: number; interestId?: number; fromWhoViewedMe?: boolean };
  MatrimonyInterests: undefined;
  MatrimonyMatches: undefined;
  MatrimonySaved: undefined;
  MatrimonyPlans: undefined;
  MatrimonyMySubscription: undefined;
  MatrimonyViews: undefined;
  Notifications: undefined;
  HelpSupport: undefined;
  SupportFaqs: undefined;
  SupportGuides: undefined;
  SupportGuideDetail: { guideId: number };
  SupportContact: undefined;
  SupportCreateTicket: { type?: "BUG" | "FEATURE" | "QUESTION" | "CONTACT" | "GENERAL" } | undefined;
  SupportMyTickets: undefined;
  SupportTicketDetail: { ticketId: number };
  AdvertisementsHome: undefined;
  AdvertisementCreate: { id?: number } | undefined;
  AdvertisementDetail: { id: number };
  MyBusinessBenefits: undefined;
  CreateBusinessBenefit: { benefitId?: number; mode?: "edit" } | undefined;
  BusinessBenefitDetail: { benefitId: number };
  MemberBenefitsBrowse: undefined;
  MyBenefitClaims: undefined;
  BenefitClaimDetail: { claimId: number; justClaimed?: boolean };
  VerifyBenefitClaim: undefined;
};
