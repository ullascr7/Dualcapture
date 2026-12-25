# DuoCapture Installation & Verification Guide

Follow these steps to deploy and test DuoCapture on physical Android hardware.

## Prerequisites
- Android Studio Ladybug / Koala / Jellyfish (latest stable)
- Android SDK Platform 35
- JDK 17 (recommended: Android Studio default jbr-17)
- Physical Android phone running Android 8.0 (API 26) through Android 15 (API 35)
- USB debugging enabled on the phone (`Settings -> Developer options -> USB debugging`)

## 1. Import Project
- In Android Studio, choose **File -> Open...** and select the `android` folder.
- Allow Gradle sync to complete. Gradle will download Android Gradle Plugin 8.5.2 and dependencies.

## 2. Command-Line Build & Installation
```bash
cd android
chmod +x gradlew
./gradlew test
./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

## 3. Physical Verification Checklist
1. **Camera Open**: Verify single camera sensor initialization without freezing.
2. **Dual Framing Overlay**: Confirm cyan 9:16 vertical box and purple 16:9 horizontal box render smoothly over preview.
3. **Dual Recording**: Tap the record button. Notice recording timer start and audio waveform.
4. **Media Storage**: Stop recording. Check `Movies/DuoCapture` in Google Files / Google Photos:
   - `DuoCapture_YYYYMMDD_HHMMSS_VERTICAL.mp4` (exact 9:16 vertical video)
   - `DuoCapture_YYYYMMDD_HHMMSS_HORIZONTAL.mp4` (exact 16:9 widescreen video)
5. **Playback**: Open DuoCapture Gallery and toggle between vertical and horizontal playback versions.
