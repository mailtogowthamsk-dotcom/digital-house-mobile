import React, { useState, useEffect, useCallback, useRef, type ReactNode } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  Image,
  useWindowDimensions,
  StatusBar,
  ActivityIndicator,
  Keyboard,
  Platform,
  TextInput,
  type LayoutChangeEvent
} from "react-native";
import { AppKeyboardAvoidingView } from "../../components/ui/AppKeyboardAvoidingView";
import { DobDatePicker } from "../../components/ui/DobDatePicker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import {
  checkRegistrationContacts,
  checkRegistrationUsername,
  register as registerApi,
  setRegistrationPhoto,
  type RegisterPayload
} from "../../api/auth.api";
import { getAuthErrorMessage } from "../../api/client";
import { getKulams, getMasterItems, masterItemsToDropdown } from "../../api/options.api";
import { useRegistrationDistricts } from "../../hooks/useRegistrationDistricts";
import { uploadOptimizedImage } from "../../utils/mediaUpload";
import { setToken } from "../../storage/token.storage";
import { canResumeGoogleRegistration } from "../../auth/registrationStatusGuard";
import { RegistrationGoogleButton, type GoogleRegistrationSelection } from "./RegistrationGoogleButton";
import { useRegistrationEmailVerification } from "../../hooks/useRegistrationEmailVerification";
import { useAuth } from "../../context/AuthContext";
import { Input } from "../../components/ui/Input";
import { Dropdown } from "../../components/ui/Dropdown";
import { LinearGradient } from "expo-linear-gradient";
import { Image as ExpoImage } from "expo-image";
import { fonts } from "../../theme/fonts";
import Ionicons from "@expo/vector-icons/Ionicons";
import { spacing } from "../../theme/spacing";
import { GENDER_OPTIONS, KULAM_OPTIONS } from "./registrationOptions";
import { RegistrationGenderSelector } from "./RegistrationGenderSelector";
import { ensureMediaLibraryRead } from "../../permissions";
import { normalizeMobile } from "../../utils/registrationFields";
import {
  LEGAL_FALLBACK_LINKS,
  LEGAL_REGISTRATION_KEYS,
  listLegalCatalog,
  type LegalAcceptance,
  type LegalCatalogItem
} from "../../api/legal.api";

const LOGO = require("../../../assets/logo_digital_house.png");
const SCENERY = require("../../../assets/landing_scenery.jpg");
const BRAND_DEEP = "#163E31";
const BRAND_PRIMARY = "#14563F";
const LANDING_GRADIENT = [
  "rgba(255,248,233,0.48)",
  "rgba(252,248,239,0.84)",
  "rgba(228,240,229,0.62)"
] as const;
const ICON_COLOR = "#6B7280";
const ICON_SIZE = 20;
const REQUIRED_FIELDS = [
  ["photo", "fullName", "username", "gender", "fatherName"],
  ["email", "mobile"],
  ["address", "location", "taluk", "kulam"]
] as const;
type RequiredField = (typeof REQUIRED_FIELDS)[number][number];

const STEPS = ["Personal", "Contact", "Community", "Review"];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const REGISTRATION_LEGAL_LINKS: LegalCatalogItem[] = LEGAL_FALLBACK_LINKS
  .filter((doc) => (LEGAL_REGISTRATION_KEYS as readonly string[]).includes(doc.documentKey))
  .map((doc) => ({
    ...doc, description: null, version: "", publishedAt: null,
    requiredAtRegistration: true, requiresReacceptance: false, sortOrder: 0
  }));

function formatDate(d: Date | null): string {
  if (!d) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function RegistrationScreen({ navigation, route }: any) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const logoSize = Math.min(width * 0.22, height * 0.10, 76);
  const { signIn, signOut, user } = useAuth();
  const resumeGoogleRegistration = canResumeGoogleRegistration(user);
  const googleEmail: string = route.params?.googleEmail ?? "";
  const scrollRef = useRef<ScrollView>(null);
  const nextButtonRef = useRef<View>(null);
  const keepNextVisible = useRef(false);
  const closedViewportHeight = useRef(0);
  const scrollOffset = useRef(0);
  const scrollFrame = useRef<number | null>(null);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  const androidKeyboardOverlap =
    Platform.OS === "android" && keyboardHeight > 0 && viewportHeight > 0
      ? Math.max(0, keyboardHeight - Math.max(0, closedViewportHeight.current - viewportHeight))
      : 0;

  const scrollToFocusedField = useCallback(() => {
    if ((Platform.OS !== "android" && !keepNextVisible.current) || !Keyboard.isVisible()) return;
    if (scrollFrame.current !== null) cancelAnimationFrame(scrollFrame.current);

    scrollFrame.current = requestAnimationFrame(() => {
      scrollFrame.current = null;
      const scroll = scrollRef.current;
      const input = TextInput.State.currentlyFocusedInput();
      if (!scroll || !input || !navigation.isFocused() || !Keyboard.isVisible()) return;

      scroll.getNativeScrollRef()?.measureInWindow((_x, top, _width, height) => {
        input.measureInWindow((_inputX, inputTop, _inputWidth, inputHeight) => {
          if (!Keyboard.isVisible() || TextInput.State.currentlyFocusedInput() !== input) return;
          const visibleBottom = top + height - androidKeyboardOverlap - spacing.md;
          const inputHiddenHeight = inputTop + inputHeight - visibleBottom;
          const scrollBy = (distance: number) => {
            if (distance > 0) scroll.scrollTo({ y: scrollOffset.current + distance, animated: false });
          };
          const nextButton = keepNextVisible.current ? nextButtonRef.current : null;
          if (!nextButton) {
            scrollBy(inputHiddenHeight);
            return;
          }
          nextButton.measureInWindow((_buttonX, buttonTop, _buttonWidth, buttonHeight) => {
            if (!keepNextVisible.current || !Keyboard.isVisible() ||
                TextInput.State.currentlyFocusedInput() !== input) return;
            const buttonHiddenHeight = buttonTop + buttonHeight - visibleBottom;
            const roomAboveInput = inputTop - top - spacing.sm;
            scrollBy(Math.max(inputHiddenHeight, Math.min(buttonHiddenHeight, roomAboveInput)));
          });
        });
      });
    });
  }, [androidKeyboardOverlap, navigation]);

  const focusFieldAboveNext = () => {
    keepNextVisible.current = true;
    scrollToFocusedField();
  };

  const blurFieldAboveNext = () => {
    keepNextVisible.current = false;
  };

  const onRegistrationLayout = (event: LayoutChangeEvent) => {
    const height = event.nativeEvent.layout.height;
    // A resize can arrive before keyboardDidShow. Keep the closed height until
    // the next keyboard session so that resize is only counted once.
    if (!Keyboard.isVisible()) {
      closedViewportHeight.current = Math.max(closedViewportHeight.current, height);
    }
    setViewportHeight(height);
  };

  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (event) => {
      setKeyboardHeight(event.endCoordinates.height);
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboardHeight(0));
    return () => {
      show.remove();
      hide.remove();
      if (scrollFrame.current !== null) cancelAnimationFrame(scrollFrame.current);
    };
  }, []);

  useEffect(() => {
    if (keyboardHeight > 0) scrollToFocusedField();
  }, [keyboardHeight, viewportHeight, scrollToFocusedField]);

  const [step, setStep] = useState(0);
  const [attemptedSteps, setAttemptedSteps] = useState<Record<number, boolean>>({});
  const [errorTarget, setErrorTarget] = useState<{ field: RequiredField } | null>(null);
  const fieldRefs = useRef<Partial<Record<RequiredField, View | null>>>({});
  const innerViewRef = useRef<View>(null!);

  useEffect(() => {
    if (!errorTarget) return;
    const frame = requestAnimationFrame(() => {
      const content = innerViewRef.current;
      const field = fieldRefs.current[errorTarget.field];
      if (!content || !field) return;
      field.measureLayout(content, (_left, top) => {
        scrollRef.current?.scrollTo({ y: Math.max(0, top - spacing.md), animated: true });
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [errorTarget, step]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [checkingAvailability, setCheckingAvailability] = useState(false);
  const [unavailableUsername, setUnavailableUsername] = useState<string | null>(null);
  const [emailConflict, setEmailConflict] = useState(false);
  const [mobileConflict, setMobileConflict] = useState(false);
  const availabilityCheck = useRef<{ changed: boolean } | null>(null);
  const [gender, setGender] = useState<string>(() => route.params?.gender ?? "");
  const [dob, setDob] = useState<Date | null>(null);
  const [showDobPicker, setShowDobPicker] = useState(false);
  const [email, setEmail] = useState(
    resumeGoogleRegistration ? user?.email ?? "" : googleEmail
  );
  const [googleSelection, setGoogleSelection] = useState<GoogleRegistrationSelection | null>(null);
  const manualEmailBeforeGoogle = useRef("");
  const [mobile, setMobile] = useState("");
  const [occupation, setOccupation] = useState("");
  const [fatherName, setFatherName] = useState("");
  const [address, setAddress] = useState("");
  const [workStudyDetails, setWorkStudyDetails] = useState("");
  const {
    district: location, taluk, districtOptions, talukOptions, validTaluk,
    selectDistrict, setTaluk, error: districtLoadError, retry: retryDistricts
  } = useRegistrationDistricts();
  const [kulam, setKulam] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [photoLocalUri, setPhotoLocalUri] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const registrationRef = useRef<Awaited<ReturnType<typeof registerApi>> | null>(null);
  const uploadedPhotoRef = useRef<{ uri: string; storageKey: string } | null>(null);
  const [kulamOptions, setKulamOptions] = useState<{ label: string; value: string }[]>(KULAM_OPTIONS);
  const [occupationOptions, setOccupationOptions] = useState<{ label: string; value: string }[]>([]);
  const [legalDocs, setLegalDocs] = useState(REGISTRATION_LEGAL_LINKS);
  const [legalStatus, setLegalStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [legalRetry, setLegalRetry] = useState(0);
  const [acceptedLegal, setAcceptedLegal] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [kulams, occupations] = await Promise.all([
          getKulams(),
          getMasterItems("OCCUPATION")
        ]);
        if (!cancelled) {
          if (kulams.length > 0) {
            setKulamOptions(kulams.map((k) => ({ label: k.displayName || k.name, value: k.name })));
          }
          if (occupations.length > 0) {
            setOccupationOptions(masterItemsToDropdown(occupations));
          }
        }
      } catch {
        if (!cancelled) {
          setKulamOptions(KULAM_OPTIONS);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (step !== STEPS.length - 1) return;
    let cancelled = false;
    setAcceptedLegal(false);
    setLegalStatus("loading");
    void listLegalCatalog().then((catalog) => {
      if (cancelled) return;
      const documents = new Map(REGISTRATION_LEGAL_LINKS.map((doc) => [doc.documentKey, doc]));
      for (const doc of catalog) {
        if (doc.version && (doc.requiredAtRegistration || documents.has(doc.documentKey))) {
          documents.set(doc.documentKey, doc);
        }
      }
      setLegalDocs([...documents.values()]);
      setLegalStatus("ready");
    }).catch(() => {
      if (!cancelled) setLegalStatus("failed");
    });
    return () => {
      cancelled = true;
    };
  }, [step, legalRetry]);

  const reloadLegalAgreements = () => {
    setAcceptedLegal(false);
    setLegalStatus("loading");
    setMsg(null);
    setLegalRetry((retry) => retry + 1);
  };

  const pickPhoto = useCallback(async () => {
    const permission = await ensureMediaLibraryRead({
      rationaleTitle: "Add a profile photo",
      rationaleMessage:
        "Digital House needs access to your photos so you can choose a profile picture during registration."
    });
    if (!permission.ok) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85
    });
    if (result.canceled || !result.assets?.[0]?.uri) return;
    setPhotoLocalUri(result.assets[0].uri);
    setMsg(null);
  }, []);

  const normalizedMobile = normalizeMobile(mobile);
  const emailValue = email.trim().toLowerCase();
  const emailVerification = useRegistrationEmailVerification(emailValue);
  const needsGoogleEmailOtp = googleSelection?.requiresEmailOtp === true;
  const emailVerified = resumeGoogleRegistration ||
    (googleSelection != null && (!needsGoogleEmailOtp || emailVerification.verified));
  const emailIsValid = EMAIL_REGEX.test(emailValue) && emailValue.length <= 191;
  const selectGoogleAccount = (selection: GoogleRegistrationSelection) => {
    if (!googleSelection) manualEmailBeforeGoogle.current = email;
    if (availabilityCheck.current) availabilityCheck.current.changed = true;
    emailVerification.reset();
    setEmailConflict(false);
    setMsg(null);
    setGoogleSelection(selection);
    setEmail(selection.email);
  };

  const useManualEmail = () => {
    if (availabilityCheck.current) availabilityCheck.current.changed = true;
    emailVerification.reset();
    setEmailConflict(false);
    setMsg(null);
    setGoogleSelection(null);
    setEmail(manualEmailBeforeGoogle.current);
  };

  const usernameValue = username.trim().toLowerCase();
  const genderValue = GENDER_OPTIONS.find((option) => option.value.toLowerCase() === gender.trim().toLowerCase())?.value ?? "";
  const errors: Partial<Record<RequiredField, string>> = {
    photo: photoLocalUri ? undefined : "Add a profile photo.",
    fullName: fullName.trim() ? undefined : "Enter your full name.",
    username: usernameValue.length < 3 || usernameValue.length > 30
      ? "Choose a username with 3–30 characters."
      : /^[a-z][a-z0-9_]*$/.test(usernameValue)
        ? undefined
        : "Start with a letter and use only letters, numbers or underscores.",
    gender: genderValue ? undefined : "Select your gender.",
    fatherName: fatherName.trim() ? undefined : "Enter your father's name.",
    email: emailIsValid ? undefined : "Enter a valid email address.",
    mobile: normalizedMobile ? undefined : "Enter a valid 10-digit Indian mobile number.",
    address: address.trim() ? undefined : "Enter your address.",
    location: location.trim() ? undefined : "Select your district.",
    taluk: validTaluk ? undefined : "Select your taluk.",
    kulam: kulam.trim() ? undefined : "Select your Kulam."
  };

  const latestErrors = useRef(errors);
  latestErrors.current = errors;
  const fieldError = (field: RequiredField) => {
    if (field === "username" && unavailableUsername === usernameValue) {
      return "This username is already taken. Please choose another one.";
    }
    if (field === "email" && emailConflict) return "This email is already registered. Use a different email.";
    if (field === "mobile" && mobileConflict) return "This mobile number is already registered. Use a different number.";
    return attemptedSteps[step] ? errors[field] : undefined;
  };

  const anchoredField = (field: RequiredField, children: ReactNode) => (
    <View
      ref={(node) => {
        fieldRefs.current[field] = node;
      }}
      collapsable={false}
    >
      {children}
    </View>
  );

  const validateStep = (stepIndex: number) => {
    const firstError = REQUIRED_FIELDS[stepIndex]?.find((field) => latestErrors.current[field]);
    if (!firstError) return true;
    setAttemptedSteps((previous) => ({ ...previous, [stepIndex]: true }));
    setStep(stepIndex);
    setErrorTarget({ field: firstError });
    return false;
  };

  const showUnavailableUsername = (value: string) => {
    setUnavailableUsername(value);
    setStep(0);
    setErrorTarget({ field: "username" });
  };

  const onNext = async () => {
    if (availabilityCheck.current) return;
    Keyboard.dismiss();
    setMsg(null);
    if (!validateStep(step)) return;
    if (step === 1 && needsGoogleEmailOtp && !emailVerified && !registrationRef.current) {
      setMsg("Verify your email to continue.");
      setErrorTarget({ field: "email" });
      return;
    }

    if (step === 0 || step === 1) {
      const request = { changed: false };
      availabilityCheck.current = request;
      setCheckingAvailability(true);
      try {
        if (step === 0) {
          const available = await checkRegistrationUsername(usernameValue, resumeGoogleRegistration);
          if (request.changed || !navigation.isFocused()) return;
          if (!available) {
            showUnavailableUsername(usernameValue);
            return;
          }
          setUnavailableUsername(null);
        } else {
          if (!normalizedMobile) return;
          const contacts = await checkRegistrationContacts(emailValue, normalizedMobile, resumeGoogleRegistration);
          if (request.changed || !navigation.isFocused()) return;
          setEmailConflict(contacts.emailConflict);
          setMobileConflict(contacts.mobileConflict);
          if (contacts.emailConflict || contacts.mobileConflict) {
            setErrorTarget({ field: contacts.emailConflict ? "email" : "mobile" });
            return;
          }
        }
        if (!validateStep(step)) return;
      } catch (error) {
        if (!request.changed && navigation.isFocused()) {
          const status = (error as { response?: { status?: number } })?.response?.status;
          const subject = step === 0 ? "the username" : "your email and mobile number";
          setMsg(status === 429
            ? "Too many checks. Wait a moment and tap Next again."
            : `Couldn't check ${subject}. Tap Next to try again.`);
        }
        return;
      } finally {
        availabilityCheck.current = null;
        setCheckingAvailability(false);
      }
    }
    setErrorTarget(null);
    setStep(step + 1);
  };

  const onBack = () => {
    if (loading || availabilityCheck.current) return;
    Keyboard.dismiss();
    setMsg(null);
    setErrorTarget(null);
    if (step > 0) setStep(step - 1);
    else if (resumeGoogleRegistration) void signOut();
    else navigation.goBack();
  };

  const onSubmit = async () => {
    if (loading || uploadingPhoto) return;
    Keyboard.dismiss();
    setMsg(null);
    for (let index = 0; index < REQUIRED_FIELDS.length; index += 1) {
      if (!validateStep(index)) return;
    }
    if (!photoLocalUri) return;
    const emailVerificationProof = needsGoogleEmailOtp ? emailVerification.getProof() : undefined;
    if (needsGoogleEmailOtp && !registrationRef.current && !emailVerificationProof) {
      setStep(1);
      setErrorTarget({ field: "email" });
      setMsg("Verify your email before submitting your registration.");
      return;
    }

    if (legalStatus !== "ready" || !acceptedLegal) {
      setMsg("Please review and accept the legal agreements.");
      return;
    }

    setLoading(true);
    try {
      const legalAcceptances: LegalAcceptance[] = [];
      for (const doc of legalDocs.filter((item) => item.version)) {
        legalAcceptances.push({ documentKey: doc.documentKey, version: doc.version });
      }

      const payload: RegisterPayload = {
        fullName: fullName.trim(),
        username: username.trim().toLowerCase(),
        email: emailValue,
        ...(emailVerificationProof ? { emailVerificationProof } : {}),
        ...(googleSelection ? { googleIdToken: googleSelection.idToken } : {}),
        gender: genderValue,
        dob: dob ? formatDate(dob) : null,
        mobile: normalizedMobile,
        occupation: occupation.trim() || null,
        fatherName: fatherName.trim(),
        address: address.trim(),
        workStudyDetails: workStudyDetails.trim() || null,
        location: location.trim(),
        taluk,
        kulam: kulam.trim(),
        ...(referralCode.trim() ? { referralCode: referralCode.trim().toUpperCase() } : {}),
        ...(legalAcceptances.length ? { legalAcceptances } : {})
      };
      if (!resumeGoogleRegistration) {
        const registered = registrationRef.current ?? await registerApi(payload);
        registrationRef.current = registered;
        await setToken(registered.accessToken);
      }

      setUploadingPhoto(true);
      let uploadedPhoto = uploadedPhotoRef.current;
      if (uploadedPhoto?.uri !== photoLocalUri) {
        const uploaded = await uploadOptimizedImage(photoLocalUri, "profile");
        uploadedPhoto = { uri: photoLocalUri, storageKey: uploaded.storageKey || uploaded.publicUrl };
        uploadedPhotoRef.current = uploadedPhoto;
      }

      if (resumeGoogleRegistration) {
        const registered = await registerApi({ ...payload, profilePhoto: uploadedPhoto.storageKey }, true);
        await signIn(registered.accessToken, registered.user);
      } else if (registrationRef.current) {
        const sessionUser = await setRegistrationPhoto(uploadedPhoto.storageKey);
        await signIn(registrationRef.current.accessToken, sessionUser);
      }
      // Auth gate routes PENDING → PendingApproval
    } catch (e: any) {
      const code = e?.response?.data?.code;
      if (code === "LEGAL_ACCEPTANCE_REQUIRED" || code === "LEGAL_VERSION_STALE") {
        reloadLegalAgreements();
        setMsg("Please review the latest legal agreements and accept them again.");
        return;
      }
      if (googleSelection && (code === "INVALID_GOOGLE_TOKEN" || code === "GOOGLE_EMAIL_MISMATCH")) {
        emailVerification.reset();
        setGoogleSelection(null);
        setStep(1);
        setErrorTarget({ field: "email" });
        setMsg("Select your Google account again to verify your email.");
        return;
      }
      if (code === "REGISTRATION_EMAIL_VERIFICATION_REQUIRED") {
        emailVerification.reset();
        setStep(1);
        setErrorTarget({ field: "email" });
        setMsg("Your email verification has expired. Request a new code.");
        return;
      }
      if (code === "EMAIL_ALREADY_REGISTERED" || code === "MOBILE_ALREADY_REGISTERED") {
        const isEmail = code === "EMAIL_ALREADY_REGISTERED";
        setEmailConflict(isEmail);
        setMobileConflict(!isEmail);
        setStep(1);
        setErrorTarget({ field: isEmail ? "email" : "mobile" });
        return;
      }
      if (code === "USERNAME_TAKEN") {
        showUnavailableUsername(usernameValue);
        return;
      }
      setMsg(registrationRef.current
        ? "Could not finish saving your profile photo. Tap Submit registration to retry."
        : getAuthErrorMessage(e));
    } finally {
      setLoading(false);
      setUploadingPhoto(false);
    }
  };

  return (
    <View style={s.background}>
      <ExpoImage
        source={SCENERY}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        contentPosition="top center"
        accessible={false}
        pointerEvents="none"
      />
      <LinearGradient colors={LANDING_GRADIENT} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <StatusBar translucent backgroundColor="transparent" barStyle="dark-content" />
      <AppKeyboardAvoidingView
        style={s.keyboard}
        keyboardVerticalOffset={0}
        androidPad={false}
      >
        <ScrollView
          ref={scrollRef}
          innerViewRef={innerViewRef}
          onLayout={onRegistrationLayout}
          onScroll={(event) => {
            scrollOffset.current = event.nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
          contentContainerStyle={[
            s.scrollContent,
            {
              paddingTop: insets.top + spacing.sm,
              paddingBottom: insets.bottom + spacing.xl + androidKeyboardOverlap
            }
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          <Pressable style={({ pressed }) => [s.backWrap, pressed && { opacity: 0.7 }]} onPress={onBack} accessibilityRole="button">
            <Ionicons name="chevron-back-outline" size={22} color={BRAND_DEEP} />
            <Text style={s.backText}>
              {step > 0 ? "Previous" : resumeGoogleRegistration ? "Sign out" : "Back"}
            </Text>
          </Pressable>

          <View style={s.header}>
            <Image source={LOGO} style={{ width: logoSize, height: logoSize }} resizeMode="contain" />
            <Text style={s.brandTitle} accessibilityRole="header">Create your account</Text>
            <View style={s.progressRow}>
              {STEPS.map((_, i) => (
                <View
                  key={i}
                  style={[s.progressDot, i <= step && s.progressDotActive, i < step && s.progressDotDone]}
                />
              ))}
            </View>
            <Text style={s.stepTitle}>Step {step + 1} of {STEPS.length} · {STEPS[step]}</Text>
          </View>

          <View style={s.card}>
            {!!googleEmail && step === 0 && (
              <Text style={s.registrationNotice}>
                This Google email is new to the app. Complete registration to create your account.
              </Text>
            )}
            {step === 0 && (
              <>
                {anchoredField("photo", <>
                  <Text style={s.photoLabel}>Profile photo *</Text>
                  <View style={s.photoRow}>
                    <View style={[s.photoCircle, fieldError("photo") && s.photoErrorOutline]}>
                      {photoLocalUri ? (
                        <Image source={{ uri: photoLocalUri }} style={s.photoImage} />
                      ) : (
                        <Ionicons name="person-outline" size={36} color={ICON_COLOR} />
                      )}
                    </View>
                    <View style={s.photoActions}>
                      <Pressable
                        style={({ pressed }) => [s.photoBtn, pressed && { opacity: 0.85 }]}
                        onPress={pickPhoto}
                      >
                        <Text style={s.photoBtnText}>
                          {photoLocalUri ? "Change photo" : "Upload photo"}
                        </Text>
                      </Pressable>
                      {photoLocalUri ? (
                        <Pressable
                          style={({ pressed }) => [s.photoRemove, pressed && { opacity: 0.85 }]}
                          onPress={() => setPhotoLocalUri(null)}
                        >
                          <Text style={s.photoRemoveText}>Remove</Text>
                        </Pressable>
                      ) : !fieldError("photo") ? (
                        <Text style={s.photoHint}>Add a profile photo to continue.</Text>
                      ) : null}
                    </View>
                  </View>
                  {fieldError("photo") ? (
                    <Text style={s.fieldError} accessibilityLiveRegion="polite">{fieldError("photo")}</Text>
                  ) : null}
                </>)}
                {anchoredField("fullName",
                  <Input
                    compactSpacing
                    onFocus={scrollToFocusedField}
                    accessibilityLabel="Full name, required"
                    placeholder="Full name *"
                    error={fieldError("fullName")}
                    value={fullName}
                    onChangeText={setFullName}
                    variant="onWhite"
                    leftIcon={<Ionicons name="person-outline" size={ICON_SIZE} color={ICON_COLOR} />}
                  />
                )}
                {anchoredField("username",
                  <Input
                    compactSpacing
                    onFocus={scrollToFocusedField}
                    accessibilityLabel="Username, required"
                    placeholder="@username *"
                    error={fieldError("username")}
                    value={username}
                    onChangeText={(value) => {
                      if (availabilityCheck.current && value.trim().toLowerCase() !== usernameValue) {
                        availabilityCheck.current.changed = true;
                      }
                      setUnavailableUsername(null);
                      setUsername(value);
                    }}
                    variant="onWhite"
                    autoCapitalize="none"
                    autoCorrect={false}
                    leftIcon={<Ionicons name="at-outline" size={ICON_SIZE} color={ICON_COLOR} />}
                  />
                )}
                {anchoredField("gender",
                  <RegistrationGenderSelector
                    value={gender}
                    onSelect={setGender}
                    accent={BRAND_PRIMARY}
                    neutral={ICON_COLOR}
                    error={fieldError("gender")}
                  />
                )}
                <Pressable style={s.dateRow} onPress={() => setShowDobPicker((v) => !v)}>
                  <Text style={[s.dateText, !dob && s.datePlaceholder]}>
                    {dob ? formatDate(dob) : "Select date of birth"}
                  </Text>
                  <Ionicons name="calendar-outline" size={20} color={ICON_COLOR} />
                </Pressable>
                <DobDatePicker
                  visible={showDobPicker}
                  value={dob || new Date(2000, 0, 1)}
                  onChange={setDob}
                  onClose={() => setShowDobPicker(false)}
                  maximumDate={new Date()}
                />
                {anchoredField("fatherName",
                  <Input
                    compactSpacing
                    onFocus={focusFieldAboveNext}
                    onBlur={blurFieldAboveNext}
                    accessibilityLabel="Father's name, required"
                    placeholder="Father's name *"
                    error={fieldError("fatherName")}
                    value={fatherName}
                    onChangeText={setFatherName}
                    maxLength={120}
                    variant="onWhite"
                    leftIcon={<Ionicons name="people-outline" size={ICON_SIZE} color={ICON_COLOR} />}
                  />
                )}
              </>
            )}
            {step === 1 && (
              <>
                {anchoredField("email",
                  <>
                    <View style={s.verificationRow}>
                      <Input
                        compactSpacing
                        containerStyle={s.verificationInput}
                        onFocus={scrollToFocusedField}
                        accessibilityLabel="Email, required"
                        placeholder="Email *"
                        error={fieldError("email")}
                        value={email}
                        onChangeText={(value) => {
                          if (value.trim().toLowerCase() !== emailValue) {
                            if (availabilityCheck.current) availabilityCheck.current.changed = true;
                            setEmailConflict(false);
                            emailVerification.reset();
                          }
                          setEmail(value);
                        }}
                        editable={!resumeGoogleRegistration && !googleSelection && !registrationRef.current}
                        autoCapitalize="none"
                        autoComplete="email"
                        keyboardType="email-address"
                        variant="onWhite"
                        leftIcon={<Ionicons name="mail-outline" size={ICON_SIZE} color={ICON_COLOR} />}
                      />
                      {needsGoogleEmailOtp && !emailVerified && !registrationRef.current && !emailVerification.codeRequested ? (
                        <Pressable
                          style={[s.verificationButton, (!emailIsValid || emailVerification.busy) && s.verificationDisabled]}
                          accessibilityRole="button"
                          disabled={!emailIsValid || Boolean(emailVerification.busy)}
                          onPress={() => void emailVerification.send()}
                        >
                          <Text style={s.verificationButtonText}>
                            {emailVerification.busy === "send" ? "Sending…" : "Send OTP"}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                    {!resumeGoogleRegistration && !registrationRef.current ? (
                      <RegistrationGoogleButton
                        key={googleSelection ? "selected" : "manual"}
                        selected={googleSelection != null}
                        disabled={loading || checkingAvailability}
                        onSelect={selectGoogleAccount}
                        onUseEmail={useManualEmail}
                      />
                    ) : null}
                    {emailVerified ? (
                      <View style={s.verifiedEmail}>
                        <Ionicons name="checkmark-circle" size={16} color={BRAND_PRIMARY} />
                        <Text style={s.verificationButtonText} accessibilityLiveRegion="polite">Email verified</Text>
                      </View>
                    ) : needsGoogleEmailOtp && !registrationRef.current && emailVerification.codeRequested ? (
                      <View style={s.otpArea}>
                        <Text style={s.otpHint}>Enter the 6-digit code sent to your email.</Text>
                        <Text style={s.otpHint} accessibilityLiveRegion="polite">
                          Can’t find the email? Check your Spam or Junk folder.
                        </Text>
                        <View style={s.verificationRow}>
                          <Input
                            compactSpacing
                            containerStyle={s.verificationInput}
                            value={emailVerification.code}
                            onChangeText={emailVerification.setCode}
                            onFocus={scrollToFocusedField}
                            accessibilityLabel="Email verification code"
                            placeholder="6-digit code"
                            keyboardType="number-pad"
                            autoComplete="one-time-code"
                            maxLength={6}
                            variant="onWhite"
                          />
                          <Pressable
                            style={[s.verificationButton, (emailVerification.code.length !== 6 || emailVerification.busy) && s.verificationDisabled]}
                            accessibilityRole="button"
                            onPress={() => void emailVerification.verify()}
                            disabled={emailVerification.code.length !== 6 || Boolean(emailVerification.busy)}
                          >
                            <Text style={s.verificationButtonText}>
                              {emailVerification.busy === "verify" ? "Verifying…" : "Verify"}
                            </Text>
                          </Pressable>
                        </View>
                        <Pressable
                          style={s.resendCode}
                          accessibilityRole="button"
                          disabled={emailVerification.resendSeconds > 0 || Boolean(emailVerification.busy)}
                          onPress={() => void emailVerification.send()}
                        >
                          <Text style={s.otpHint}>
                            {emailVerification.busy === "send"
                              ? "Sending…"
                              : emailVerification.resendSeconds > 0
                                ? `Resend code in ${emailVerification.resendSeconds}s`
                                : "Resend code"}
                          </Text>
                        </Pressable>
                      </View>
                    ) : null}
                    {needsGoogleEmailOtp && emailVerification.error ? (
                      <Text style={s.messageError} accessibilityLiveRegion="polite">{emailVerification.error}</Text>
                    ) : null}
                  </>
                )}
                {anchoredField("mobile",
                  <Input
                    compactSpacing
                    onFocus={focusFieldAboveNext}
                    onBlur={blurFieldAboveNext}
                    accessibilityLabel="Mobile number, required"
                    placeholder="10-digit mobile number *"
                    error={fieldError("mobile")}
                    value={mobile}
                    onChangeText={(value) => {
                      if (normalizeMobile(value) !== normalizedMobile) {
                        if (availabilityCheck.current) availabilityCheck.current.changed = true;
                        setMobileConflict(false);
                      }
                      setMobile(value);
                    }}
                    keyboardType="phone-pad"
                    variant="onWhite"
                    leftIcon={<Ionicons name="call-outline" size={ICON_SIZE} color={ICON_COLOR} />}
                  />
                )}
              </>
            )}
            {step === 2 && (
              <>
                {anchoredField("address",
                  <Input
                    compactSpacing
                    onFocus={scrollToFocusedField}
                    accessibilityLabel="Address, required"
                    placeholder="Address *"
                    error={fieldError("address")}
                    value={address}
                    onChangeText={setAddress}
                    maxLength={1000}
                    variant="onWhite"
                    multiline
                    numberOfLines={3}
                    style={{ minHeight: 88 }}
                    leftIcon={<Ionicons name="home-outline" size={ICON_SIZE} color={ICON_COLOR} />}
                  />
                )}
                {occupationOptions.length > 0 ? (
                  <Dropdown
                    compactSpacing
                    placeholder="Occupation"
                    value={occupation}
                    options={occupationOptions}
                    onSelect={setOccupation}
                    variant="light"
                  />
                ) : (
                  <Input
                    compactSpacing
                    onFocus={scrollToFocusedField}
                    placeholder="Occupation"
                    value={occupation}
                    onChangeText={setOccupation}
                    variant="onWhite"
                  />
                )}
                <Input
                  compactSpacing
                  onFocus={scrollToFocusedField}
                  placeholder="Tell us what you do or what you are studying"
                  value={workStudyDetails}
                  onChangeText={setWorkStudyDetails}
                  variant="onWhite"
                  multiline
                  numberOfLines={4}
                  style={{ minHeight: 100 }}
                />
                {anchoredField("location",
                  districtLoadError ? (
                    <Pressable onPress={retryDistricts} accessibilityRole="button">
                      <Text style={s.fieldError}>Couldn’t load districts. Tap to retry.</Text>
                    </Pressable>
                  ) : districtOptions.length === 0 ? (
                    <Text style={s.reviewHint} accessibilityLiveRegion="polite">Loading districts…</Text>
                  ) : (
                    <Dropdown
                      compactSpacing
                      placeholder="Select district *"
                      error={fieldError("location")}
                      value={location}
                      options={districtOptions}
                      onSelect={selectDistrict}
                      variant="light"
                      required
                    />
                  )
                )}
                {location ? anchoredField("taluk",
                  <Dropdown
                    compactSpacing
                    placeholder="Select taluk *"
                    error={fieldError("taluk")}
                    value={taluk}
                    options={talukOptions}
                    onSelect={setTaluk}
                    variant="light"
                    required
                  />
                ) : null}
                {anchoredField("kulam",
                  <Dropdown
                    compactSpacing
                    placeholder="Select Kulam *"
                    error={fieldError("kulam")}
                    value={kulam}
                    options={kulamOptions}
                    onSelect={setKulam}
                    variant="light"
                    required
                  />
                )}
                <Input
                  compactSpacing
                  onFocus={scrollToFocusedField}
                  placeholder="Referral code"
                  value={referralCode}
                  onChangeText={setReferralCode}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  variant="onWhite"
                />
              </>
            )}
            {step === 3 && (
              <>
                <Text style={s.reviewLabel}>Profile photo</Text>
                <Text style={s.reviewValue}>{photoLocalUri ? "Selected" : "Required"}</Text>
                <Text style={s.reviewLabel}>Full name</Text>
                <Text style={s.reviewValue}>{fullName || "—"}</Text>
                <Text style={s.reviewLabel}>Email</Text>
                <Text style={s.reviewValue}>{email || "—"}</Text>
                <Text style={s.reviewLabel}>Mobile</Text>
                <Text style={s.reviewValue}>{mobile || "—"}</Text>
                <Text style={s.reviewLabel}>Father's name</Text>
                <Text style={s.reviewValue}>{fatherName.trim() || "—"}</Text>
                <Text style={s.reviewLabel}>Address</Text>
                <Text style={s.reviewValue}>{address.trim() || "—"}</Text>
                <Text style={s.reviewLabel}>Occupation</Text>
                <Text style={s.reviewValue}>{occupation.trim() || "—"}</Text>
                <Text style={s.reviewLabel}>Work / Study Details</Text>
                <Text style={s.reviewValue}>{workStudyDetails.trim() || "—"}</Text>
                <Text style={s.reviewLabel}>District</Text>
                <Text style={s.reviewValue}>{location || "—"}</Text>
                <Text style={s.reviewLabel}>Taluk</Text>
                <Text style={s.reviewValue}>{taluk || "—"}</Text>
                <Text style={s.reviewLabel}>Kulam</Text>
                <Text style={s.reviewValue}>{kulam || "—"}</Text>
                <Text style={s.reviewLabel}>Referral code</Text>
                <Text style={s.reviewValue}>{referralCode.trim() || "Not provided"}</Text>

                <Text style={[s.reviewLabel, { marginTop: spacing.md }]}>Legal agreements</Text>
                <View style={s.legalRow}>
                  <Pressable
                    onPress={() => {
                      setAcceptedLegal((previous) => !previous);
                      setMsg(null);
                    }}
                    hitSlop={8}
                    style={s.legalCheck}
                    disabled={legalStatus !== "ready" || loading}
                    accessibilityLabel={`I accept the ${legalDocs.map((doc) => doc.title).join(", ")}`}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: acceptedLegal, disabled: legalStatus !== "ready" || loading }}
                  >
                    <Ionicons
                      name={acceptedLegal ? "checkbox" : "square-outline"}
                      size={22}
                      color={acceptedLegal ? "#2563EB" : "#6B7280"}
                    />
                  </Pressable>
                  <Text style={s.legalText}>
                    I accept the{" "}
                    {legalDocs.map((doc, index) => (
                      <React.Fragment key={doc.documentKey}>
                        {index > 0 ? (index === legalDocs.length - 1 ? ", and " : ", ") : ""}
                        <Text
                          style={s.legalLink}
                          accessibilityRole="link"
                          onPress={() => navigation.navigate("LegalDocument", {
                            documentKey: doc.documentKey,
                            slug: doc.slug,
                            title: doc.title
                          })}
                        >
                          {doc.title}
                        </Text>
                      </React.Fragment>
                    ))}.
                  </Text>
                </View>
                {legalStatus === "loading" ? (
                  <Text style={s.reviewHint} accessibilityLiveRegion="polite">Loading agreements…</Text>
                ) : legalStatus === "failed" ? (
                  <Pressable onPress={reloadLegalAgreements} accessibilityRole="button">
                    <Text style={s.legalLink}>Couldn’t load agreements. Tap to retry.</Text>
                  </Pressable>
                ) : null}
              </>
            )}

            {msg ? <Text style={s.messageError} accessibilityLiveRegion="polite">{msg}</Text> : null}

            {step < STEPS.length - 1 ? (
              <Pressable
                ref={nextButtonRef}
                style={({ pressed }) => [s.btnWrap, pressed && s.btnPressed]}
                onPress={() => void onNext()}
                disabled={checkingAvailability}
                accessibilityState={{ busy: checkingAvailability, disabled: checkingAvailability }}
              >
                <LinearGradient
                  colors={["#1C6C50", BRAND_PRIMARY]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={s.btn}
                >
                  <Text style={s.btnText}>{checkingAvailability ? "Checking…" : "Next"}</Text>
                </LinearGradient>
              </Pressable>
            ) : (
              <Pressable
                style={({ pressed }) => [
                  s.btnWrap,
                  pressed && s.btnPressed,
                  (loading || uploadingPhoto || legalStatus !== "ready") && s.btnDisabled
                ]}
                onPress={onSubmit}
                disabled={loading || uploadingPhoto || legalStatus !== "ready"}
              >
                <LinearGradient
                  colors={["#1C6C50", BRAND_PRIMARY]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={s.btn}
                >
                  {loading || uploadingPhoto ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={s.btnText}>Submit registration</Text>
                  )}
                </LinearGradient>
              </Pressable>
            )}

            <Pressable
              style={({ pressed }) => [s.loginWrap, pressed && { opacity: 0.8 }]}
              disabled={loading}
              onPress={() => {
                if (resumeGoogleRegistration) {
                  void signOut();
                } else {
                  navigation.navigate("Login");
                }
              }}
            >
              {!resumeGoogleRegistration && (
                <Text style={s.loginText}>Already have an account? </Text>
              )}
              <Text style={s.loginLink}>{resumeGoogleRegistration ? "Sign out" : "Sign in"}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </AppKeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({
  background: { flex: 1, backgroundColor: "#FCF8EF" },
  verificationRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  verificationInput: { flex: 1, minWidth: 0 },
  verificationButton: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#DCE7DF",
    backgroundColor: "#F0F7F2"
  },
  verificationDisabled: { opacity: 0.5 },
  verificationButtonText: { color: BRAND_PRIMARY, fontSize: 13, fontFamily: fonts.semiBold },
  verifiedEmail: { flexDirection: "row", alignItems: "center", gap: 5, marginBottom: spacing.sm },
  otpArea: { marginBottom: spacing.sm },
  otpHint: { color: BRAND_DEEP, fontSize: 12, marginBottom: spacing.xs },
  resendCode: { minHeight: 40, alignSelf: "flex-start", justifyContent: "center" },
  keyboard: { flex: 1 },
  scrollContent: { flexGrow: 1, paddingHorizontal: spacing.xl },
  backWrap: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#DCE7DF",
    backgroundColor: "#FFFFFF"
  },
  backText: { fontSize: 13, color: BRAND_DEEP, marginRight: spacing.xs },
  header: { alignItems: "center", marginBottom: spacing.md },
  brandTitle: {
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
    fontFamily: fonts.bold,
    fontSize: 22,
    color: BRAND_DEEP,
    textAlign: "center"
  },
  progressRow: { flexDirection: "row", gap: 6, marginBottom: spacing.xs },
  progressDot: {
    width: 24,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#CBDCD2"
  },
  progressDotActive: { backgroundColor: BRAND_DEEP },
  progressDotDone: { backgroundColor: "#529477" },
  registrationNotice: {
    color: BRAND_DEEP,
    fontFamily: fonts.medium,
    fontSize: 12,
    marginBottom: spacing.md
  },
  stepTitle: { fontSize: 12, fontFamily: fonts.semiBold, color: BRAND_DEEP },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#DCE7DF",
    alignSelf: "center",
    width: "100%",
    maxWidth: 480,
    padding: spacing.lg,
    shadowColor: BRAND_DEEP,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 4
  },
  fieldError: { fontSize: 12, color: "#B91C1C", marginBottom: spacing.md },
  photoErrorOutline: { borderColor: "#B91C1C" },
  photoLabel: { fontSize: 12, fontWeight: "600", color: "#374151", marginBottom: 4 },
  photoRow: { flexDirection: "row", alignItems: "center", marginBottom: spacing.sm, gap: 12 },
  photoCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#F3F4F6",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden"
  },
  photoImage: { width: "100%", height: "100%" },
  photoActions: { flex: 1 },
  photoBtn: {
    alignSelf: "flex-start",
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: "#EDF6EF",
    borderWidth: 1,
    borderColor: "#DCE7DF"
  },
  photoBtnText: { fontSize: 13, fontWeight: "600", color: BRAND_PRIMARY },
  photoRemove: { marginTop: 8, alignSelf: "flex-start", paddingVertical: 4 },
  photoRemoveText: { fontSize: 12, color: "#EF4444", fontWeight: "500" },
  photoHint: { marginTop: 8, fontSize: 12, color: "#9CA3AF", lineHeight: 16 },
  dateRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#F3F4F6",
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 16,
    minHeight: 48,
    paddingHorizontal: 16,
    marginBottom: spacing.sm
  },
  dateText: { fontSize: 15, color: "#111827" },
  datePlaceholder: { color: "#9CA3AF" },
  reviewLabel: { fontSize: 12, color: "#6B7280", marginTop: spacing.sm },
  reviewValue: { fontSize: 15, color: "#111827", marginBottom: spacing.xs },
  reviewHint: {
    fontSize: 12,
    color: "#6B7280",
    lineHeight: 19,
    marginTop: spacing.lg,
    marginBottom: spacing.md
  },
  legalRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: spacing.sm
  },
  legalCheck: { paddingTop: 2 },
  legalText: { flex: 1, fontSize: 13, color: "#111827", lineHeight: 19 },
  legalLink: { color: BRAND_PRIMARY, fontWeight: "700", textDecorationLine: "underline" },
  messageError: { fontSize: 13, color: "#EF4444" },
  btnWrap: { width: "100%", marginTop: spacing.sm, marginBottom: spacing.lg },
  btnPressed: { opacity: 0.9 },
  btnDisabled: { opacity: 0.7 },
  btn: {
    minHeight: 48,
    paddingVertical: 10,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center"
  },
  btnText: { fontSize: 16, fontWeight: "600", color: "#FFFFFF" },
  loginWrap: { flexDirection: "row", flexWrap: "wrap", minHeight: 44, alignItems: "center", justifyContent: "center" },
  loginText: { fontSize: 14, color: "#6B7280" },
  loginLink: { fontSize: 14, fontWeight: "600", color: BRAND_PRIMARY }
});
