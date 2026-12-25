# DuoCapture ProGuard rules
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Keep MediaCodec & Camera2 callbacks intact
-keep class com.duocapture.camera.engine.** { *; }
