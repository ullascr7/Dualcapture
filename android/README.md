# DuoCapture — Native Android Dual 9:16 & 16:9 Camera Engine

DuoCapture is a production-grade native Android camera application engineered in Kotlin, Jetpack Compose, Material 3, Camera2, OpenGL ES 2.0 (EGL14), and MediaCodec.

The unique purpose of DuoCapture is to open **one physical camera session** and automatically record **two synchronized, independent MP4 video files**:
1. **Vertical 9:16 video** (1080×1920 or 2160×3840) for Instagram Reels, YouTube Shorts, and TikTok.
2. **Horizontal 16:9 video** (1920×1080 or 3840×2160) for YouTube and widescreen platforms.

---

## 🏛️ Architecture & Pipeline Overview

```
[ Physical Camera Sensor (Camera2 API) ]
                   │
                   ▼
       [ SurfaceTexture (OES Texture) ]
                   │
                   ▼
     [ OpenGL ES / EGL14 Shared Pipeline ]
                   │
       ┌───────────┴───────────┐
       ▼                       ▼
[ 9:16 Crop Matrix ]    [ 16:9 Crop Matrix ]
       │                       │
       ▼                       ▼
[ MediaCodec Encoder 1 ] [ MediaCodec Encoder 2 ]
(H.264 / AVC 1080x1920) (H.264 / AVC 1920x1080)
       │                       │
       └───────────┬───────────┘
                   │  ◄── [ Single AudioRecord (AAC Encoder) ]
                   ▼
     [ SynchronizedDualMuxer ]
                   │
       ┌───────────┴───────────┐
       ▼                       ▼
DuoCapture_..._VERTICAL.mp4  DuoCapture_..._HORIZONTAL.mp4
(Saved to Movies/DuoCapture via Scoped Storage)
```

### Core Architecture Rules Enforced:
1. **Zero Double-Opening**: Never opens the physical camera twice.
2. **Zero Distortion**: Uses pure OpenGL UV matrix cropping rather than stretched aspect scaling.
3. **No Second Pass**: Does not decompress or re-encode from the first compressed video; both streams render directly from the original camera frames in real time.
4. **Synchronized Monotonic Timestamps**: Applies `EGLExt.eglPresentationTimeANDROID` using the exact `SurfaceTexture.timestamp` to both encoder surfaces, ensuring identical video PTS and perfectly aligned AAC audio.
5. **Adaptive Hardware Fallback**: Automatically queries `MediaCodecList` and `CameraCharacteristics`. If the device cannot sustain concurrent 4K encoders, falls back cleanly to 1080p and alerts the user.

---

## 📂 Project Structure

```
android/
├── build.gradle.kts
├── settings.gradle.kts
├── gradle.properties
├── gradle/libs.versions.toml
└── app/
    ├── build.gradle.kts
    ├── proguard-rules.pro
    └── src/
        ├── main/
        │   ├── AndroidManifest.xml
        │   ├── assets/shaders/
        │   │   ├── camera_oes_vertex.glsl
        │   │   └── camera_oes_fragment.glsl
        │   ├── res/values/
        │   │   ├── strings.xml, colors.xml, themes.xml
        │   └── java/com/duocapture/camera/
        │       ├── MainActivity.kt
        │       ├── data/
        │       │   ├── model/RecordingModels.kt
        │       │   └── storage/MediaStoreRepository.kt
        │       ├── engine/
        │       │   ├── camera/Camera2Controller.kt
        │       │   ├── gl/EglCore.kt
        │       │   ├── gl/GlCropProgram.kt
        │       │   ├── gl/SharedFrameRenderer.kt
        │       │   ├── encoder/MediaCodecVideoEncoder.kt
        │       │   ├── audio/AudioRecordCapture.kt
        │       │   ├── muxer/SynchronizedDualMuxer.kt
        │       │   ├── capabilities/DeviceCapabilityDetector.kt
        │       │   └── pipeline/DuoRecordingPipeline.kt
        │       └── ui/
        │           ├── theme/Color.kt, Theme.kt
        │           ├── components/DuoCaptureComponents.kt
        │           └── screens/
        │               ├── CameraScreen.kt
        │               ├── DualFramingPreviewScreen.kt
        │               ├── GalleryScreen.kt
        │               ├── VideoPlayerScreen.kt
        │               ├── SettingsScreen.kt
        │               └── ValidationScreen.kt
        └── test/java/com/duocapture/camera/
            ├── CropMatrixCalculationTest.kt
            └── TimestampSynchronizationTest.kt
```

---

## 🚀 Building & Running on Android Devices

1. Open the `/android` directory directly in **Android Studio Hedgehog / Iguana / Jellyfish (or newer)**.
2. Ensure you have Android SDK 35 and JDK 17 configured.
3. Connect a physical Android device running Android 8.0 (API 26) or higher.
4. Run:
   ```bash
   ./gradlew assembleDebug
   ./gradlew installDebug
   ```
5. Launch DuoCapture on device, grant Camera and Microphone permissions, and begin dual recording!
