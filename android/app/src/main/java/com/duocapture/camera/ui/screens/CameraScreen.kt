package com.duocapture.camera.ui.screens

import android.view.SurfaceHolder
import android.view.SurfaceView
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import com.duocapture.camera.data.model.RecordingState
import com.duocapture.camera.engine.pipeline.DuoRecordingPipeline
import com.duocapture.camera.ui.components.*
import com.duocapture.camera.ui.theme.*

@Composable
fun CameraScreen(
    pipeline: DuoRecordingPipeline,
    onNavigateToGallery: () -> Unit,
    onNavigateToSettings: () -> Unit,
    onNavigateToDualFraming: () -> Unit,
    hasAudioPermission: Boolean
) {
    val recordingState by pipeline.recordingState.collectAsState()
    val durationMs by pipeline.recordingDurationMs.collectAsState()
    val errorMessage by pipeline.errorMessage.collectAsState()

    var isFrontFacing by remember { mutableStateOf(false) }
    var isFlashActive by remember { mutableStateOf(false) }
    var isMicMuted by remember { mutableStateOf(false) }
    var zoomValue by remember { mutableFloatStateOf(1.0f) }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(BackgroundDark)
    ) {
        // 1. Full-screen Camera Surface
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { context ->
                SurfaceView(context).apply {
                    holder.addCallback(object : SurfaceHolder.Callback {
                        override fun surfaceCreated(holder: SurfaceHolder) {
                            pipeline.initializeCamera(holder.surface, isFrontFacing)
                        }

                        override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {}

                        override fun surfaceDestroyed(holder: SurfaceHolder) {
                            // Surface lifecycle managed by pipeline
                        }
                    })
                }
            }
        )

        // 2. Dual Framing Overlay (Guides for 9:16 vertical and 16:9 horizontal)
        DualFramingOverlay(
            mode = pipeline.recordingMode,
            verticalPan = pipeline.verticalCropOffset.panOffset,
            horizontalTilt = pipeline.horizontalCropOffset.tiltOffset
        )

        // 3. Top Action Bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .statusBarsPadding()
                .padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            // Flash Button
            IconButton(
                onClick = {
                    isFlashActive = !isFlashActive
                    pipeline.toggleFlash(isFlashActive)
                },
                modifier = Modifier
                    .clip(CircleShape)
                    .background(SurfaceDark.copy(alpha = 0.6f))
            ) {
                Icon(
                    imageVector = if (isFlashActive) Icons.Default.FlashOn else Icons.Default.FlashOff,
                    contentDescription = "Flash",
                    tint = if (isFlashActive) WarningAmber else Color.White
                )
            }

            // Dual Framing Preview Shortcut
            IconButton(
                onClick = onNavigateToDualFraming,
                modifier = Modifier
                    .clip(CircleShape)
                    .background(SurfaceDark.copy(alpha = 0.6f))
            ) {
                Icon(
                    imageVector = Icons.Default.Splitscreen,
                    contentDescription = "Dual Framing Preview",
                    tint = PrimaryOrange
                )
            }

            // Microphone Toggle
            IconButton(
                onClick = {
                    isMicMuted = !isMicMuted
                    pipeline.isMicrophoneMuted = isMicMuted
                },
                modifier = Modifier
                    .clip(CircleShape)
                    .background(SurfaceDark.copy(alpha = 0.6f))
            ) {
                Icon(
                    imageVector = if (isMicMuted) Icons.Default.MicOff else Icons.Default.Mic,
                    contentDescription = "Microphone",
                    tint = if (isMicMuted) PrimaryRed else Color.White
                )
            }

            // Settings Shortcut
            IconButton(
                onClick = onNavigateToSettings,
                modifier = Modifier
                    .clip(CircleShape)
                    .background(SurfaceDark.copy(alpha = 0.6f))
            ) {
                Icon(
                    imageVector = Icons.Default.Settings,
                    contentDescription = "Settings",
                    tint = Color.White
                )
            }
        }

        // 4. Center-Top Recording Timer (when recording)
        if (recordingState == RecordingState.RECORDING) {
            RecordingTimerBadge(
                durationMs = durationMs,
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .statusBarsPadding()
                    .padding(top = 64.dp)
            )
        }

        // 5. Error Banner
        if (errorMessage != null) {
            Card(
                colors = CardDefaults.cardColors(containerColor = PrimaryRed.copy(alpha = 0.9f)),
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .padding(top = 96.dp, start = 24.dp, end = 24.dp)
            ) {
                Text(
                    text = errorMessage ?: "",
                    color = Color.White,
                    modifier = Modifier.padding(12.dp),
                    fontSize = 13.sp
                )
            }
        }

        // 6. Bottom Controls Section
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .navigationBarsPadding()
                .padding(bottom = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            // Zoom Slider (subtle)
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(20.dp))
                    .background(SurfaceDark.copy(alpha = 0.7f))
                    .padding(horizontal = 16.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text("1x", color = if (zoomValue <= 1.05f) PrimaryOrange else Color.White, fontSize = 12.sp)
                Slider(
                    value = zoomValue,
                    onValueChange = {
                        zoomValue = it
                        pipeline.setZoom(it)
                    },
                    valueRange = 1f..5f,
                    modifier = Modifier.width(160.dp),
                    colors = SliderDefaults.colors(
                        thumbColor = PrimaryOrange,
                        activeTrackColor = PrimaryOrange
                    )
                )
                Text("5x", color = Color.White, fontSize = 12.sp)
            }

            // Mode Selector: DUAL | PORTRAIT | LANDSCAPE
            QuickModeSelector(
                currentMode = pipeline.recordingMode,
                onModeSelected = { pipeline.recordingMode = it }
            )

            // Primary Bottom Bar
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 32.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                // Gallery Shortcut
                IconButton(
                    onClick = onNavigateToGallery,
                    modifier = Modifier
                        .size(52.dp)
                        .clip(CircleShape)
                        .background(SurfaceDark.copy(alpha = 0.75f))
                ) {
                    Icon(
                        imageVector = Icons.Default.PhotoLibrary,
                        contentDescription = "Gallery",
                        tint = Color.White
                    )
                }

                // Shutter / Record Button
                RecordButton(
                    isRecording = (recordingState == RecordingState.RECORDING),
                    onClick = {
                        if (recordingState == RecordingState.IDLE) {
                            pipeline.startRecording(hasAudioPermission)
                        } else if (recordingState == RecordingState.RECORDING) {
                            pipeline.stopRecording()
                        }
                    }
                )

                // Camera Switch (Front/Back)
                IconButton(
                    onClick = {
                        isFrontFacing = !isFrontFacing
                        // Re-initialize camera on the existing surface
                    },
                    modifier = Modifier
                        .size(52.dp)
                        .clip(CircleShape)
                        .background(SurfaceDark.copy(alpha = 0.75f))
                ) {
                    Icon(
                        imageVector = Icons.Default.FlipCameraAndroid,
                        contentDescription = "Switch Camera",
                        tint = Color.White
                    )
                }
            }
        }
    }
}
