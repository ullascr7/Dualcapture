package com.duocapture.camera.ui.screens

import android.widget.VideoView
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
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import com.duocapture.camera.data.model.DualRecordingGroup
import com.duocapture.camera.ui.theme.*
import kotlinx.coroutines.delay

@Composable
fun VideoPlayerScreen(
    group: DualRecordingGroup,
    startWithVertical: Boolean,
    onBack: () -> Unit,
    onShare: () -> Unit,
    onDelete: () -> Unit
) {
    var isVerticalActive by remember { mutableStateOf(startWithVertical) }
    var isPlaying by remember { mutableStateOf(true) }
    var currentPositionMs by remember { mutableIntStateOf(0) }
    var durationMs by remember { mutableIntStateOf((group.durationMs).toInt()) }
    var videoViewRef by remember { mutableStateOf<VideoView?>(null) }

    val activeFile = if (isVerticalActive) group.verticalFile else group.horizontalFile

    // Periodic position poll
    LaunchedEffect(videoViewRef, isPlaying) {
        while (true) {
            videoViewRef?.let { vv ->
                if (vv.isPlaying) {
                    currentPositionMs = vv.currentPosition
                    if (durationMs <= 0 && vv.duration > 0) {
                        durationMs = vv.duration
                    }
                }
            }
            delay(200)
        }
    }

    Scaffold(
        topBar = {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .statusBarsPadding()
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                IconButton(onClick = onBack) {
                    Icon(Icons.Default.ArrowBack, contentDescription = "Back", tint = Color.White)
                }

                // Format Toggle Pill
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(20.dp))
                        .background(SurfaceDark)
                        .padding(4.dp)
                ) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(16.dp))
                            .background(if (isVerticalActive) PrimaryGreen else Color.Transparent)
                            .padding(horizontal = 12.dp, vertical = 4.dp)
                    ) {
                        Text(
                            "9:16 Vertical",
                            color = if (isVerticalActive) Color.White else TextSecondary,
                            fontSize = 11.sp
                        )
                    }

                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(16.dp))
                            .background(if (!isVerticalActive) PrimaryOrange else Color.Transparent)
                            .padding(horizontal = 12.dp, vertical = 4.dp)
                    ) {
                        Text(
                            "16:9 Horizontal",
                            color = if (!isVerticalActive) Color.White else TextSecondary,
                            fontSize = 11.sp
                        )
                    }
                }

                Row {
                    IconButton(onClick = onShare) {
                        Icon(Icons.Default.Share, contentDescription = "Share", tint = Color.White)
                    }
                    IconButton(onClick = onDelete) {
                        Icon(Icons.Default.Delete, contentDescription = "Delete", tint = PrimaryRed)
                    }
                }
            }
        },
        containerColor = BackgroundDark
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
            verticalArrangement = Arrangement.SpaceBetween
        ) {
            // Video View Container
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                contentAlignment = Alignment.Center
            ) {
                if (activeFile != null) {
                    AndroidView(
                        modifier = if (isVerticalActive) {
                            Modifier.fillMaxHeight().aspectRatio(9f / 16f)
                        } else {
                            Modifier.fillMaxWidth().aspectRatio(16f / 9f)
                        },
                        factory = { context ->
                            VideoView(context).apply {
                                setVideoURI(activeFile.uri)
                                setOnPreparedListener { mp ->
                                    mp.isLooping = true
                                    start()
                                    isPlaying = true
                                    durationMs = duration
                                }
                                videoViewRef = this
                            }
                        },
                        update = { vv ->
                            // Re-bind when toggling between vertical/horizontal
                        }
                    )
                } else {
                    Text("Selected aspect ratio file not available", color = TextSecondary)
                }
            }

            // Playback Controls Bar
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(SurfaceDark)
                    .navigationBarsPadding()
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                // Scrubber & Times
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(formatTime(currentPositionMs), color = TextSecondary, fontSize = 12.sp)
                    Text(formatTime(durationMs), color = TextSecondary, fontSize = 12.sp)
                }

                Slider(
                    value = currentPositionMs.toFloat(),
                    onValueChange = { pos ->
                        currentPositionMs = pos.toInt()
                        videoViewRef?.seekTo(pos.toInt())
                    },
                    valueRange = 0f..maxOf(1f, durationMs.toFloat()),
                    colors = SliderDefaults.colors(
                        thumbColor = if (isVerticalActive) PrimaryGreen else PrimaryOrange,
                        activeTrackColor = if (isVerticalActive) PrimaryGreen else PrimaryOrange
                    )
                )

                // Play / Pause and Switcher
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(
                        onClick = {
                            videoViewRef?.let { vv ->
                                if (vv.isPlaying) {
                                    vv.pause()
                                    isPlaying = false
                                } else {
                                    vv.start()
                                    isPlaying = true
                                }
                            }
                        },
                        modifier = Modifier
                            .size(56.dp)
                            .clip(CircleShape)
                            .background(PrimaryOrange)
                    ) {
                        Icon(
                            imageVector = if (isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                            contentDescription = if (isPlaying) "Pause" else "Play",
                            tint = Color.White
                        )
                    }
                }
            }
        }
    }
}

private fun formatTime(ms: Int): String {
    val totalSeconds = ms / 1000
    val min = totalSeconds / 60
    val sec = totalSeconds % 60
    return String.format("%02d:%02d", min, sec)
}
