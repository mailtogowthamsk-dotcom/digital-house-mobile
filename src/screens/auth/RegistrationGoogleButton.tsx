import React, { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { checkGoogleRegistration } from "../../api/auth.api";
import { getAuthErrorMessage } from "../../api/client";
import { useGoogleSignIn } from "../../hooks/useGoogleSignIn";
import { fonts } from "../../theme/fonts";

export type GoogleRegistrationSelection = {
  email: string;
  idToken: string;
  requiresEmailOtp: boolean;
};

type Props = {
  selected: boolean;
  disabled: boolean;
  onSelect: (selection: GoogleRegistrationSelection) => void;
  onUseEmail: () => void;
};

class GooglePickerBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed
      ? <Text style={styles.hint}>Google is unavailable. You can verify your email instead.</Text>
      : this.props.children;
  }
}

export function RegistrationGoogleButton(props: Props) {
  return (
    <View style={styles.wrap}>
      <View style={styles.divider}>
        <View style={styles.line} />
        <Text style={styles.hint}>or</Text>
        <View style={styles.line} />
      </View>
      <GooglePickerBoundary>
        <GooglePicker {...props} />
      </GooglePickerBoundary>
      {props.selected ? (
        <Pressable accessibilityRole="button" onPress={props.onUseEmail} disabled={props.disabled} style={styles.secondary}>
          <Text style={styles.label}>Use manual email instead</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function GooglePicker({ selected, disabled, onSelect }: Props) {
  const { signIn, available, ready } = useGoogleSignIn(true);
  const request = useRef<{ cancelled: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => () => {
    if (request.current) request.current.cancelled = true;
  }, []);

  const pick = async () => {
    if (request.current) return;
    const current = { cancelled: false };
    request.current = current;
    Keyboard.dismiss();
    setError(null);
    setBusy(true);
    try {
      const idToken = await signIn();
      if (!idToken || current.cancelled) return;
      const selection = await checkGoogleRegistration(idToken);
      if (!current.cancelled) onSelect({ ...selection, idToken });
    } catch (failure) {
      if (!current.cancelled) setError(getAuthErrorMessage(failure));
    } finally {
      if (!current.cancelled) {
        request.current = null;
        setBusy(false);
      }
    }
  };
  const unavailable = disabled || busy || !ready;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: unavailable, busy }}
        disabled={unavailable}
        onPress={() => void pick()}
        style={[styles.button, unavailable && styles.disabled]}
      >
        {busy ? <ActivityIndicator color="#14563F" /> : <Ionicons name="logo-google" size={18} color="#DB4437" />}
        <Text style={styles.label}>{selected ? "Change Google account" : "Continue with Google"}</Text>
      </Pressable>
      {error || !available ? (
        <Text style={styles.hint} accessibilityLiveRegion="polite">
          {error ?? "Google is unavailable in this build. You can verify your email instead."}
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 12, gap: 6 },
  divider: { flexDirection: "row", alignItems: "center", gap: 10 },
  line: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: "#DCE7DF" },
  hint: { color: "#52645B", fontSize: 12, textAlign: "center" },
  button: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: "#DCE7DF",
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 12
  },
  disabled: { opacity: 0.55 },
  secondary: { alignSelf: "center", minHeight: 44, justifyContent: "center" },
  label: { fontFamily: fonts.semiBold, color: "#14563F", fontSize: 13 }
});
