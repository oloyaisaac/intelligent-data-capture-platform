# Native mobile builds

The React Native application now has checked-in Android and iOS project scaffolding and CI compile jobs. This is a buildable-project baseline, **not evidence of a signed or released app**. CI also builds unsigned desktop packages on Windows, macOS, and Linux (AppImage).

## Android

- Native project: `android/` (Gradle wrapper, app module, manifest, Kotlin entry points and resources).
- Run from the repository root after `npm ci`: `npm run android:debug --workspace=@idcp/mobile`.
- The debug build uses the template debug key. Release signing is intentionally not configured with that key; configure a protected release keystore in a controlled release job before distributing an APK/AAB.
- `android/app/build.gradle` points React Native and codegen to the monorepo-hoisted `node_modules`.

## iOS

- Native project: `ios/IDCPMobile.xcodeproj`, with the React Native `Podfile`, Swift app delegate, app resources, and camera-use disclosure.
- On macOS after `npm ci`, run `pod install --project-directory=apps/mobile/ios`, then `npm run ios:simulator --workspace=@idcp/mobile`. The Podfile builds React Native Core from source instead of using the prebuilt XCFramework so the Swift `React` module is available to the app target.
- Simulator/device signing, provisioning, archive export, and App Store distribution require an Apple development/release environment and are not configured here.

## Verification limits and next work

- CI should compile an Android debug variant and an iOS simulator variant; those are compile checks, not physical-device acceptance.
- Exercise camera permissions, document capture/orientation, QR pairing, keychain/keystore storage, offline durability across process death/reboot, and upload retries on real devices before release.
- `react-native-worklets-core` and speech recognition/TTS modules are not installed. The app must not claim the optional live edge overlay or speech interaction is active until those modules are added and device-tested.
- No production signing credentials, Play/App Store accounts, or release artifacts belong in source control.
