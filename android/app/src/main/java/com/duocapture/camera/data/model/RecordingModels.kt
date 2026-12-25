package com.duocapture.camera.data.model

import android.net.Uri

enum class RecordingState {
    IDLE,
    INITIALIZING,
    RECORDING,
    STOPPING,
    FINALIZING,
    COMPLETED,
    ERROR
}

enum class RecordingMode {
    DUAL,       // Simultaneous 9:16 and 16:9 outputs
    PORTRAIT,   // 9:16 vertical output only
    LANDSCAPE   // 16:9 horizontal output only
}

enum class VideoResolution(val width: Int, val height: Int, val label: String) {
    RES_4K(3840, 2160, "4K UHD (2160p)"),
    RES_1080P(1920, 1080, "Full HD (1080p)"),
    RES_720P(1280, 720, "HD (720p)")
}

enum class FrameRate(val fps: Int, val label: String) {
    FPS_24(24, "24 FPS (Cinematic)"),
    FPS_30(30, "30 FPS (Standard)"),
    FPS_60(60, "60 FPS (Smooth)")
}

data class CropOffset(
    val panOffset: Float = 0f,   // -1.0 (left) to 1.0 (right), 0 = center
    val tiltOffset: Float = 0f   // -1.0 (top) to 1.0 (bottom), 0 = center
)

data class VideoFileInfo(
    val uri: Uri,
    val path: String,
    val filename: String,
    val width: Int,
    val height: Int,
    val durationMs: Long,
    val sizeBytes: Long,
    val isVertical: Boolean
)

data class DualRecordingGroup(
    val id: String,
    val timestamp: Long,
    val dateFormatted: String,
    val durationMs: Long,
    val verticalFile: VideoFileInfo?,
    val horizontalFile: VideoFileInfo?,
    val thumbnailUri: Uri? = null
) {
    val totalSizeBytes: Long
        get() = (verticalFile?.sizeBytes ?: 0L) + (horizontalFile?.sizeBytes ?: 0L)
}

data class RecordingDiagnostics(
    val verticalFileGenerated: Boolean,
    val horizontalFileGenerated: Boolean,
    val verticalAspectRatio: Float,
    val horizontalAspectRatio: Float,
    val durationDeltaMs: Long,
    val audioPresentInVertical: Boolean,
    val audioPresentInHorizontal: Boolean,
    val averageVideoAudioDriftMs: Float,
    val frameDropCount: Int,
    val statusSummary: String
)
