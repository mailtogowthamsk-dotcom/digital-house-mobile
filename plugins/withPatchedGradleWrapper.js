const { readFile, writeFile } = require("node:fs/promises");
const path = require("node:path");
const { withDangerousMod } = require("expo/config-plugins");

const GRADLE_VERSION = "8.14.9";
const DISTRIBUTION_SHA256 = "a74b0d619ee5e00f660528209c00d653b176ff2bdd98f449573c5817c74cb8ff";

module.exports = function withPatchedGradleWrapper(config) {
  return withDangerousMod(config, ["android", async (config) => {
    const wrapper = path.join(config.modRequest.platformProjectRoot, "gradle", "wrapper", "gradle-wrapper.properties");
    const original = await readFile(wrapper, "utf8");
    if (!/^distributionUrl=/m.test(original)) {
      throw new Error("Gradle wrapper is missing distributionUrl");
    }
    // Expo regenerates android/ on EAS, so pin the patched distribution at prebuild.
    const patched = original
      .replace(/^distributionUrl=.*\r?$/m, () =>
        `distributionUrl=https\\://services.gradle.org/distributions/gradle-${GRADLE_VERSION}-bin.zip`)
      .replace(/^distributionSha256Sum=.*\r?\n?/gm, "")
      .replace(/^networkTimeout=.*\r?\n?/gm, "")
      .trimEnd();
    await writeFile(wrapper, `${patched}\nnetworkTimeout=60000\ndistributionSha256Sum=${DISTRIBUTION_SHA256}\n`);
    return config;
  }]);
};
