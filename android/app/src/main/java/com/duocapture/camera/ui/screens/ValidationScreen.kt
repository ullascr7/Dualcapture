package com.duocapture.camera.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Error
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.duocapture.camera.engine.pipeline.DuoRecordingPipeline
import com.duocapture.camera.ui.theme.*

@Composable
fun ValidationScreen(
    pipeline: DuoRecordingPipeline,
    onBack: () -> Unit
) {
    val diag by pipeline.lastDiagnostics.collectAsState()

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
                Text("Recording Validation Report", color = Color.White, fontSize = 18.sp)
            }
        },
        containerColor = BackgroundDark
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            if (diag == null) {
                Card(
                    colors = CardDefaults.cardColors(containerColor = SurfaceDark),
                    shape = RoundedCornerShape(16.dp),
                    modifier = Modifier.fillMaxWidth().padding(top = 32.dp)
                ) {
                    Column(
                        modifier = Modifier.padding(24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text("No validation data recorded yet", color = TextSecondary, fontSize = 15.sp)
                        Text("Complete a dual recording session to trigger automated file and sync verification.", color = TextMuted, fontSize = 13.sp)
                    }
                }
            } else {
                val report = diag!!

                Card(
                    colors = CardDefaults.cardColors(containerColor = SurfaceDark),
                    shape = RoundedCornerShape(16.dp),
                    modifier = Modifier.fillMaxWidth().border(1.dp, BorderSubtle, RoundedCornerShape(16.dp))
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text("PIPELINE SYNCHRONIZATION AUDIT", color = PrimaryOrange, fontSize = 12.sp)

                        ValidationItem(
                            label = "Vertical 9:16 MP4 File Generated",
                            passed = report.verticalFileGenerated,
                            detail = "Aspect ratio verified: ${report.verticalAspectRatio}"
                        )

                        ValidationItem(
                            label = "Horizontal 16:9 MP4 File Generated",
                            passed = report.horizontalFileGenerated,
                            detail = "Aspect ratio verified: ${report.horizontalAspectRatio}"
                        )

                        ValidationItem(
                            label = "Duration Delta Verification",
                            passed = report.durationDeltaMs <= 50L,
                            detail = "Delta: ${report.durationDeltaMs} ms (strict sync < 50ms)"
                        )

                        ValidationItem(
                            label = "Audio Muxing Synchronization (48 kHz)",
                            passed = report.audioPresentInVertical && report.audioPresentInHorizontal,
                            detail = "Drift: ${report.averageVideoAudioDriftMs} ms"
                        )

                        ValidationItem(
                            label = "Zero Video Frame Drops",
                            passed = report.frameDropCount == 0,
                            detail = "Total dropped frames: ${report.frameDropCount}"
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ValidationItem(
    label: String,
    passed: Boolean,
    detail: String
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(label, color = Color.White, fontSize = 13.sp)
            Text(detail, color = TextSecondary, fontSize = 11.sp)
        }
        Icon(
            imageVector = if (passed) Icons.Default.CheckCircle else Icons.Default.Error,
            contentDescription = null,
            tint = if (passed) PrimaryGreen else PrimaryRed,
            modifier = Modifier.size(24.dp)
        )
    }
}
