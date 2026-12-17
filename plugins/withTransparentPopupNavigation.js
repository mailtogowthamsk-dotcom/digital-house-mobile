const { withAndroidStyles } = require("expo/config-plugins");

const DIALOG_THEME = "Theme.FullScreenDialog";

module.exports = function withTransparentPopupNavigation(config) {
  return withAndroidStyles(config, (config) => {
    const styles = config.modResults.resources.style ??= [];
    let theme = styles.find((entry) => entry.$?.name === DIALOG_THEME);
    if (!theme) {
      // App resources override the React Native dialog resource. Preserve its
      // base properties so transparent modals keep their fullscreen layout.
      theme = {
        $: { name: DIALOG_THEME },
        item: [
          { $: { name: "android:windowNoTitle" }, _: "true" },
          { $: { name: "android:windowIsFloating" }, _: "false" },
          { $: { name: "android:windowBackground" }, _: "@android:color/transparent" },
          { $: { name: "android:windowDrawsSystemBarBackgrounds" }, _: "true" },
          { $: { name: "android:statusBarColor" }, _: "@android:color/transparent" }
        ]
      };
      styles.push(theme);
    }
    const contrast = "android:enforceNavigationBarContrast";
    theme.item = [
      ...(theme.item ?? []).filter((item) => item.$?.name !== contrast),
      { $: { name: contrast }, _: "false" }
    ];
    return config;
  });
};
