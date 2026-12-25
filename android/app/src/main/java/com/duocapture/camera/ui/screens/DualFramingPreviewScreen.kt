package com.duocapture.camera.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.duocapture.camera.data.model.CropOffset
import com.duocapture.camera.engine.pipeline.DuoRecordingPipeline
import com.duocapture.camera.ui.theme.*

@Composable
fun DualFramingPreviewScreen(
    pipeline: DuoRecordingPipeline,
    onBack: () -> Unit
) {
    var vPan by remember { mutableFloatStateOf(pipeline.verticalCropOffset.panOffset) }
    var hTilt by remember { mutableFloatStateOf(pipeline.horizontalCropOffset.tiltOffset) }
    var selectedTab by remember { mutableIntStateOf(0) } // 0 = Split, 1 = Vertical 9:16, 2 = Horizontal 16:9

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
                Text("Dual Framing Setup", color = Color.White, fontSize = 18.sp)
                IconButton(onClick = {
                    pipeline.verticalCropOffset = CropOffset(vPan, 0f)
                    pipeline.horizontalCropOffset = CropOffset(0f, hTilt)
                    onBack()
                }) {
                    Icon(Icons.Default.Check, contentDescription = "Apply", tint = PrimaryGreen)
                }
            }
        },
        containerColor = BackgroundDark
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            // View Mode Selector: Split | Vertical 9:16 | Horizontal 16:9
            TabRow(
                selectedTabIndex = selectedTab,
                containerColor = SurfaceDark,
                contentColor = PrimaryOrange,
                modifier = Modifier.clip(RoundedCornerShape(12.dp))
            ) {
                Tab(selected = selectedTab == 0, onClick = { selectedTab = 0 }) {
                    Text("Split View", modifier = Modifier.padding(12.dp), color = if (selectedTab == 0) PrimaryOrange else TextSecondary)
                }
                Tab(selected = selectedTab == 1, onClick = { selectedTab = 1 }) {
                    Text("9:16 Reels", modifier = Modifier.padding(12.dp), color = if (selectedTab == 1) PrimaryGreen else TextSecondary)
                }
                Tab(selected = selectedTab == 2, onClick = { selectedTab = 2 }) {
                    Text("16:9 YouTube", modifier = Modifier.padding(12.dp), color = if (selectedTab == 2) PrimaryOrange else TextSecondary)
                }
            }

            // Framing Viewports Area
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(SurfaceDark)
                    .border(1.dp, BorderSubtle, RoundedCornerShape(16.dp)),
                contentAlignment = Alignment.Center
            ) {
                when (selectedTab) {
                    0 -> {
                        // Split preview side-by-side
                        Row(
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(12.dp),
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            // 9:16 Box
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .fillMaxHeight()
                                    .aspectRatio(9f / 16f)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(BackgroundDark)
                                    .border(2.dp, PrimaryGreen, RoundedCornerShape(12.dp)),
                                contentAlignment = Alignment.Center
                            ) {
                                Text("9:16 Vertical Preview", color = PrimaryGreen, fontSize = 11.sp)
                            }

                            // 16:9 Box
                            Box(
                                modifier = Modifier
                                    .weight(1.2f)
                                    .aspectRatio(16f / 9f)
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(BackgroundDark)
                                    .border(2.dp, PrimaryOrange, RoundedCornerShape(12.dp)),
                                contentAlignment = Alignment.Center
                            ) {
                                Text("16:9 Horizontal Preview", color = PrimaryOrange, fontSize = 11.sp)
                            }
                        }
                    }
                    1 -> {
                        // 9:16 Full Frame
                        Box(
                            modifier = Modifier
                                .fillMaxHeight(0.95f)
                                .aspectRatio(9f / 16f)
                                .clip(RoundedCornerShape(16.dp))
                                .background(BackgroundDark)
                                .border(3.dp, PrimaryGreen, RoundedCornerShape(16.dp)),
                            contentAlignment = Alignment.Center
                        ) {
                            Text("Vertical 9:16 Frame (1080x1920)", color = PrimaryGreen, fontSize = 13.sp)
                        }
                    }
                    2 -> {
                        // 16:9 Full Frame
                        Box(
                            modifier = Modifier
                                .fillMaxWidth(0.95f)
                                .aspectRatio(16f / 9f)
                                .clip(RoundedCornerShape(16.dp))
                                .background(BackgroundDark)
                                .border(3.dp, PrimaryOrange, RoundedCornerShape(16.dp)),
                            contentAlignment = Alignment.Center
                        ) {
                            Text("Horizontal 16:9 Frame (1920x1080)", color = PrimaryOrange, fontSize = 13.sp)
                        }
                    }
                }
            }

            // Adjustments Section
            Card(
                colors = CardDefaults.cardColors(containerColor = SurfaceDark),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Text("Intelligent Framing Controls", color = Color.White, fontSize = 14.sp)

                    // Vertical Crop Pan Slider
                    Column {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text("9:16 Horizontal Pan", color = PrimaryGreen, fontSize = 12.sp)
                            Text("${(vPan * 100).toInt()}%", color = PrimaryGreen, fontSize = 12.sp)
                        }
                        Slider(
                            value = vPan,
                            onValueChange = {
                                vPan = it
                                pipeline.verticalCropOffset = CropOffset(it, 0f)
                            },
                            valueRange = -1f..1f,
                            colors = SliderDefaults.colors(thumbColor = PrimaryGreen, activeTrackColor = PrimaryGreen)
                        )
                    }

                    // Horizontal Crop Tilt Slider
                    Column {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text("16:9 Vertical Tilt", color = PrimaryOrange, fontSize = 12.sp)
                            Text("${(hTilt * 100).toInt()}%", color = PrimaryOrange, fontSize = 12.sp)
                        }
                        Slider(
                            value = hTilt,
                            onValueChange = {
                                hTilt = it
                                pipeline.horizontalCropOffset = CropOffset(0f, it)
                            },
                            valueRange = -1f..1f,
                            colors = SliderDefaults.colors(thumbColor = PrimaryOrange, activeTrackColor = PrimaryOrange)
                        )
                    }
                }
            }
        }
    }
}
