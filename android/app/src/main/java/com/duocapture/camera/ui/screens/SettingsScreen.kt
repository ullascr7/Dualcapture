package com.duocapture.camera.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.duocapture.camera.data.model.FrameRate
import com.duocapture.camera.data.model.RecordingMode
import com.duocapture.camera.data.model.VideoResolution
import com.duocapture.camera.engine.capabilities.DeviceCapabilityDetector
import com.duocapture.camera.engine.pipeline.DuoRecordingPipeline
import com.duocapture.camera.ui.theme.*

@Composable
fun SettingsScreen(
    pipeline: DuoRecordingPipeline,
    onBack: () -> Unit
) {
    val context = LocalContext.current
    val caps = remember { DeviceCapabilityDetector.queryDeviceCapabilities(context) }
    var selectedRes by remember { mutableStateOf(pipeline.resolution) }
    var selectedFps by remember { mutableStateOf(pipeline.frameRate) }
    var isAudioEnabled by remember { mutableStateOf(pipeline.isAudioEnabled) }

    Scaffold(
        topBar = {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .statusBarsPadding()
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = onBack) {
                    Icon(Icons.Default.ArrowBack, contentDescription = "Back", tint = Color.White)
                }
                Text("Settings & Hardware", color = Color.White, fontSize = 18.sp)
            }
        },
        containerColor = BackgroundDark
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(20.dp)
        ) {
            // Section 1: Video Settings
            Card(
                colors = CardDefaults.cardColors(containerColor = SurfaceDark),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth().border(1.dp, BorderSubtle, RoundedCornerShape(16.dp))
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("VIDEO RECORDING PROFILE", color = PrimaryOrange, fontSize = 12.sp)

                    Text("Resolution", color = Color.White, fontSize = 14.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(VideoResolution.RES_720P, VideoResolution.RES_1080P, VideoResolution.RES_4K).forEach { res ->
                            val is4KDisabled = (res == VideoResolution.RES_4K && !caps.supportsDual4K)
                            val isSelected = (selectedRes == res)

                            FilterChip(
                                selected = isSelected,
                                onClick = {
                                    if (!is4KDisabled) {
                                        selectedRes = res
                                        pipeline.resolution = res
                                    }
                                },
                                label = { Text(res.label.substringBefore(" ")) },
                                enabled = !is4KDisabled,
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = PrimaryOrange,
                                    selectedLabelColor = Color.White
                                )
                            )
                        }
                    }

                    if (!caps.supportsDual4K) {
                        Text(
                            "Note: 4K dual encode is disabled because ${caps.fallbackReason ?: "hardware limits concurrent 4K sessions"}.",
                            color = PrimaryOrange,
                            fontSize = 11.sp
                        )
                    }

                    Spacer(modifier = Modifier.height(4.dp))
                    Text("Frame Rate", color = Color.White, fontSize = 14.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FrameRate.values().forEach { fps ->
                            FilterChip(
                                selected = (selectedFps == fps),
                                onClick = {
                                    selectedFps = fps
                                    pipeline.frameRate = fps
                                },
                                label = { Text("${fps.fps} FPS") },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = PrimaryGreen,
                                    selectedLabelColor = Color.White
                                )
                            )
                        }
                    }
                }
            }

            // Section 2: Audio Settings
            Card(
                colors = CardDefaults.cardColors(containerColor = SurfaceDark),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth().border(1.dp, BorderSubtle, RoundedCornerShape(16.dp))
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("AUDIO SYSTEM (STUDIO 48 kHz)", color = PrimaryGreen, fontSize = 12.sp)

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text("High-Fidelity Microphone Audio", color = Color.White, fontSize = 14.sp)
                            Text("48,000 Hz Stereo PCM • 256 kbps AAC-LC • Dual Muxing", color = TextSecondary, fontSize = 12.sp)
                        }
                        Switch(
                            checked = isAudioEnabled,
                            onCheckedChange = {
                                isAudioEnabled = it
                                pipeline.isAudioEnabled = it
                            },
                            colors = SwitchDefaults.colors(checkedThumbColor = PrimaryGreen)
                        )
                    }
                }
            }

            // Section 3: Hardware Diagnostics
            Card(
                colors = CardDefaults.cardColors(containerColor = SurfaceDark),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth().border(1.dp, BorderSubtle, RoundedCornerShape(16.dp))
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("HARDWARE CAPABILITIES DETECTED", color = PrimaryOrange, fontSize = 12.sp)

                    Text("• Max MediaCodec AVC Instances: ${caps.maxInstances}", color = Color.White, fontSize = 13.sp)
                    Text("• Dual 4K Hardware Encode: ${if (caps.supportsDual4K) "Supported" else "Unsupported"}", color = Color.White, fontSize = 13.sp)
                    Text("• Maximum Supported Surface: ${caps.maxSupportedWidth} x ${caps.maxSupportedHeight}", color = Color.White, fontSize = 13.sp)
                    Text("• Recommended Profile: ${caps.recommendedResolution.label}", color = PrimaryGreen, fontSize = 13.sp)
                    Text("• Output Storage: Movies/DuoCapture (Auto-Saved Scoped Storage)", color = TextSecondary, fontSize = 12.sp)
                }
            }

            // Section 4: About
            Card(
                colors = CardDefaults.cardColors(containerColor = SurfaceDark),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth().border(1.dp, BorderSubtle, RoundedCornerShape(16.dp))
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("ABOUT DUOCAPTURE", color = PrimaryOrange, fontSize = 12.sp)
                    Text("Version 1.1.0 (Original Quality & Auto-Gallery Upgrade)", color = Color.White, fontSize = 13.sp)
                    Text("Single camera take generates two synchronized 9:16 and 16:9 MP4 files automatically saved into the Android Gallery.", color = TextSecondary, fontSize = 12.sp)
                }
            }
        }
    }
}
