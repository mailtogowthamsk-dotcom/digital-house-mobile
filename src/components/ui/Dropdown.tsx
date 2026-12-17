import Animated from "react-native-reanimated";
import { AnimatedPopup, PopupAction, useAnimatedPopup } from "./AnimatedPopup";
import React, { useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  FlatList,
  Keyboard,
  TextInput,
  ViewStyle,
  useWindowDimensions
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { spacing, radius } from "../../theme/spacing";
import { TEXT_FIELD_MIN_HEIGHT, settingsField, textFieldCompact } from "../../theme/textField";
import { AppKeyboardAvoidingView } from "./AppKeyboardAvoidingView";
import { useKeyboardScreenHeight } from "../../hooks/useKeyboardHeight";
import { useTheme } from "../../theme/ThemeContext";

type DropdownProps = {
  label?: string;
  compactSpacing?: boolean;
  error?: string;
  placeholder: string;
  value: string;
  options: { label: string; value: string }[];
  onSelect: (value: string) => void;
  /** Force light field chrome (e.g. light form cards). Sheet still follows app theme. */
  variant?: "default" | "light" | "compact";
  containerStyle?: ViewStyle;
  required?: boolean;
  /** Force search box even when options list is short (e.g. username picker). */
  forceSearchable?: boolean;
  /** Show a clear/none row at the top. */
  allowClear?: boolean;
  clearLabel?: string;
};

export function Dropdown({
  label,
  compactSpacing = false,
  error,
  placeholder,
  value,
  options,
  onSelect,
  variant = "default",
  containerStyle,
  required,
  forceSearchable,
  allowClear,
  clearLabel = "None"
}: DropdownProps) {
  const { colors, mode } = useTheme();
  const [open, setOpen] = useState(false);
  const popup = useAnimatedPopup(open);
  const [query, setQuery] = useState("");
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const keyboardOpen = useKeyboardScreenHeight() > 0;

  const compact = variant === "compact";
  const forceLightField = variant === "light";
  const display = value ? options.find((o) => o.value === value)?.label ?? value : placeholder;
  const searchable = forceSearchable || options.length > 8;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^@/, "");
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        o.value.toLowerCase().includes(q) ||
        o.label.toLowerCase().replace(/^@/, "").includes(q)
    );
  }, [options, query]);

  const estimatedListH = Math.min(
    (options.length + (allowClear ? 1 : 0)) * (compact ? 50 : 56) + (searchable ? 64 : 0) + 88,
    Math.round(windowHeight * 0.72)
  );
  const sheetHeight = Math.max(240, Math.min(estimatedListH + Math.max(insets.bottom, 12), Math.round(windowHeight * 0.72)));
  const sheetBottomPad = keyboardOpen ? 0 : Math.max(insets.bottom, 16);

  const close = () => popup.dismiss(() => {
    if (searchable) Keyboard.dismiss();
    setOpen(false);
    setQuery("");
  });

  const fieldBg = forceLightField ? "#F3F4F6" : colors.surfaceElevated;
  const fieldBorder = forceLightField ? "#E5E7EB" : colors.border;
  const fieldText = forceLightField ? "#111827" : colors.text;
  const fieldPlaceholder = forceLightField ? "#9CA3AF" : colors.textMuted;
  const fieldIcon = forceLightField ? "#6B7280" : colors.textSecondary;
  const labelColor = forceLightField ? "#6B7280" : colors.textSecondary;

  const sheetBg = colors.surface;
  const sheetBorder = colors.border;
  const titleColor = colors.text;
  const muted = colors.textSecondary;
  const optionIdleBg = mode === "dark" ? colors.surfaceElevated : colors.background;
  const optionSelectedBg = compact
    ? colors.primary + "18"
    : mode === "dark" ? "rgba(37, 99, 235, 0.22)" : "rgba(37, 99, 235, 0.1)";

  return (
    <View style={[s.wrap, compactSpacing ? s.wrapTight : compact && s.wrapCompact, containerStyle]}>
      {label ? (
        <Text style={[s.label, (compact || compactSpacing) && s.labelCompact, { color: labelColor }]}>
          {label}
          {required ? " *" : ""}
        </Text>
      ) : null}
      <Pressable
        style={[
          s.inputRow,
          compact && s.inputRowCompact,
          { backgroundColor: fieldBg, borderColor: error ? colors.error : fieldBorder }
        ]}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={label ? `${label}, ${display}` : display}
        accessibilityState={{ expanded: open }}
      >
        <Text
          style={[s.inputText, compact && s.inputTextCompact, { color: value ? fieldText : fieldPlaceholder }]}
          numberOfLines={1}
        >
          {display}
        </Text>
        <Ionicons name="chevron-down" size={compact ? 16 : 20} color={fieldIcon} />
      </Pressable>

      {error ? <Text style={{ color: colors.error, fontSize: 12, marginTop: 4 }}>{error}</Text> : null}
      <AnimatedPopup
        popup={popup}
        backdropColor={colors.overlay}
        visible={open}
        onRequestClose={close}
        statusBarTranslucent
      >
        <AppKeyboardAvoidingView style={s.overlay}>
          <View style={[s.dock, { paddingTop: insets.top }]} pointerEvents="box-none">
            <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Dismiss" />
            <Animated.View
              style={[
                s.sheet,
                popup.surfaceStyle,
                {
                  height: keyboardOpen ? "100%" : sheetHeight,
                  paddingBottom: sheetBottomPad,
                  backgroundColor: sheetBg,
                  borderColor: sheetBorder
                }
              ]}
            >
              <View style={s.handleWrap}>
                <View style={[s.handle, { backgroundColor: colors.textMuted }]} />
              </View>

              <View style={[s.modalHeader, { borderBottomColor: sheetBorder }]}>
                <View style={{ flex: 1, paddingRight: 12 }}>
                  <Text style={[s.modalTitle, { color: titleColor }]} numberOfLines={1}>
                    {label?.replace(/\s*\*$/, "") || placeholder}
                  </Text>
                  <Text style={[s.modalSubtitle, { color: muted }]}>
                    {filtered.length} option{filtered.length === 1 ? "" : "s"}
                  </Text>
                </View>
                <PopupAction
                  onPress={close}
                  hitSlop={12}
                  accessibilityLabel="Close"
                  style={[s.closeBtn, { backgroundColor: optionIdleBg, borderColor: sheetBorder }]}
                >
                  <Ionicons name="close" size={20} color={titleColor} />
                </PopupAction>
              </View>

              {searchable ? (
                <View
                  style={[
                    s.searchRow,
                    compact && s.searchRowCompact,
                    { backgroundColor: optionIdleBg, borderColor: sheetBorder }
                  ]}
                >
                  <Ionicons name="search" size={18} color={muted} />
                  <TextInput
                    value={query}
                    onChangeText={setQuery}
                    placeholder={forceSearchable ? "Search username" : "Search Tamil or English"}
                    accessibilityLabel={forceSearchable ? "Search username" : "Search options"}
                    placeholderTextColor={colors.textMuted}
                    style={[s.searchInput, compact && s.searchInputCompact, { color: titleColor }]}
                    autoCorrect={false}
                    autoCapitalize="none"
                    returnKeyType="search"
                  />
                  {query ? (
                    <Pressable onPress={() => setQuery("")} hitSlop={8}>
                      <Ionicons name="close-circle" size={18} color={muted} />
                    </Pressable>
                  ) : null}
                </View>
              ) : null}

              <FlatList
                style={s.list}
                contentContainerStyle={s.listContent}
                data={filtered}
                keyExtractor={(item, index) => `${item.value}-${index}`}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="none"
                ItemSeparatorComponent={() => <View style={{ height: compact ? 4 : 8 }} />}
                ListHeaderComponent={
                  allowClear ? (
                    <Pressable
                      style={[
                        s.option,
                        compact && s.optionCompact,
                        {
                          marginBottom: compact ? 4 : 8,
                          backgroundColor: !value ? optionSelectedBg : optionIdleBg,
                          borderColor: !value ? colors.primary : sheetBorder
                        }
                      ]}
                      onPress={() => {
                        onSelect("");
                        close();
                      }}
                    >
                      <Text
                        style={[
                          s.optionText,
                          compact && s.inputTextCompact,
                          { color: titleColor, fontWeight: !value ? "700" : "500" }
                        ]}
                      >
                        {clearLabel}
                      </Text>
                    </Pressable>
                  ) : null
                }
                ListEmptyComponent={
                  <Text style={[s.empty, { color: muted }]}>
                    {forceSearchable
                      ? "No connected members match. Connect first, then add as family."
                      : "No matches. Try Tamil or English name."}
                  </Text>
                }
                renderItem={({ item }) => {
                  const selected = value === item.value;
                  return (
                    <Pressable
                      style={[
                        s.option,
                        compact && s.optionCompact,
                        {
                          backgroundColor: selected ? optionSelectedBg : optionIdleBg,
                          borderColor: selected ? colors.primary : sheetBorder
                        }
                      ]}
                      onPress={() => {
                        onSelect(item.value);
                        close();
                      }}
                    >
                      {!compact ? (
                        <View
                          style={[
                            s.radio,
                            {
                              borderColor: selected ? colors.primary : colors.textMuted,
                              backgroundColor: selected ? colors.primary : "transparent"
                            }
                          ]}
                        >
                          {selected ? <View style={s.radioDot} /> : null}
                        </View>
                      ) : null}
                      <Text
                        style={[
                          s.optionText,
                          compact && s.inputTextCompact,
                          { color: selected ? colors.primary : titleColor },
                          selected && s.optionTextSelected
                        ]}
                        numberOfLines={2}
                      >
                        {item.label}
                      </Text>
                      {selected ? (
                        <Ionicons name={compact ? "checkmark" : "checkmark-circle"} size={compact ? 18 : 22} color={colors.primary} />
                      ) : !compact ? (
                        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                      ) : null}
                    </Pressable>
                  );
                }}
              />
            </Animated.View>
          </View>
        </AppKeyboardAvoidingView>
      </AnimatedPopup>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { marginBottom: spacing.lg },
  label: { fontSize: 13, fontWeight: "600", marginBottom: 8 },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderRadius: 16,
    minHeight: TEXT_FIELD_MIN_HEIGHT,
    paddingHorizontal: 16
  },
  inputText: { fontSize: 15, flex: 1, paddingRight: 8 },
  wrapCompact: { marginBottom: spacing.md },
  wrapTight: { marginBottom: spacing.sm },
  labelCompact: { fontSize: 12, lineHeight: 16, marginBottom: 4 },
  inputRowCompact: { ...settingsField, borderWidth: StyleSheet.hairlineWidth },
  inputTextCompact: { fontSize: 14 },
  optionCompact: { minHeight: 44, paddingVertical: 8, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  searchRowCompact: { minHeight: 44, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  searchInputCompact: { minHeight: 42, paddingVertical: 6 },
  overlay: { flex: 1 },
  dock: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    flexShrink: 1,
    width: "100%",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
    overflow: "hidden"
  },
  handleWrap: { alignItems: "center", paddingTop: 10, paddingBottom: 4 },
  handle: { width: 40, height: 4, borderRadius: 2, opacity: 0.45 },
  list: { flex: 1 },
  listContent: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  modalTitle: { fontSize: 17, fontWeight: "700" },
  modalSubtitle: { fontSize: 12, marginTop: 2, fontWeight: "500" },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: radius.lg,
    borderWidth: 1
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center"
  },
  radioDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#FFFFFF"
  },
  optionText: { fontSize: 15, flex: 1 },
  optionTextSelected: { fontWeight: "700" },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 4,
    paddingHorizontal: 12,
    minHeight: TEXT_FIELD_MIN_HEIGHT,
    borderRadius: 14,
    borderWidth: 1
  },
  searchInput: { flex: 1, ...textFieldCompact },
  empty: {
    textAlign: "center",
    paddingVertical: 28,
    paddingHorizontal: 20,
    fontSize: 13
  }
});
