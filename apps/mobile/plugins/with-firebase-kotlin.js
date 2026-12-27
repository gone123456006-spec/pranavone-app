const { withGradleProperties } = require('expo/config-plugins');

/**
 * Configures Android Gradle properties for release APK/AAB builds:
 * - Kotlin 2.4.0 so @react-native-firebase/auth compiles cleanly against Firebase BoM 35.x.
 * - Larger JVM heap/metaspace so R8 minification does not run out of Metaspace.
 */
module.exports = function withFirebaseKotlin(config) {
  return withGradleProperties(config, (modConfig) => {
    const overrides = {
      'android.kotlinVersion': '2.4.0',
      'org.gradle.jvmargs': '-Xmx4096m -XX:MaxMetaspaceSize=1024m',
    };

    modConfig.modResults = modConfig.modResults.filter(
      (item) => !(item.type === 'property' && item.key in overrides),
    );

    for (const [key, value] of Object.entries(overrides)) {
      modConfig.modResults.push({ type: 'property', key, value });
    }

    return modConfig;
  });
};
