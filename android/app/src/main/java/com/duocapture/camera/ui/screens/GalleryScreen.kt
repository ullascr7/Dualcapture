package com.duocapture.camera.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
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
import com.duocapture.camera.data.model.DualRecordingGroup
import com.duocapture.camera.data.storage.MediaStoreRepository
import com.duocapture.camera.ui.theme.*
import kotlinx.coroutines.launch

@Composable
fun GalleryScreen(
    repository: MediaStoreRepository,
    onBack: () -> Unit,
    onPlayVideo: (group: DualRecordingGroup, startWithVertical: Boolean) -> Unit
) {
    val context = LocalContext.current
    val coroutineScope = rememberCoroutineScope()
    var recordings by remember { mutableStateOf<List<DualRecordingGroup>>(emptyList()) }
    var isLoading by remember { mutableStateOf(true) }

    fun refresh() {
        isLoading = true
        coroutineScope.launch {
            recordings = repository.loadDualRecordings()
            isLoading = false
        }
    }

    LaunchedEffect(Unit) {
        refresh()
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
                Text("DuoCapture Gallery", color = Color.White, fontSize = 18.sp)
                IconButton(onClick = { refresh() }) {
                    Icon(Icons.Default.Refresh, contentDescription = "Refresh", tint = PrimaryOrange)
                }
            }
        },
        containerColor = BackgroundDark
    ) { innerPadding ->
        if (isLoading) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding),
                contentAlignment = Alignment.Center
            ) {
                CircularProgressIndicator(color = PrimaryOrange)
            }
        } else if (recordings.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding),
                contentAlignment = Alignment.Center
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(Icons.Default.VideoLibrary, contentDescription = null, tint = TextMuted, modifier = Modifier.size(64.dp))
                    Text("No recordings yet", color = TextSecondary, fontSize = 16.sp)
                    Text("Capture your first synchronized video pair", color = TextMuted, fontSize = 13.sp)
                }
            }
        } else {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding)
                    .padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                items(recordings, key = { it.id }) { group ->
                    DualRecordingCard(
                        group = group,
                        onPlay = { startVertical -> onPlayVideo(group, startVertical) },
                        onShareBoth = {
                            val uris = listOfNotNull(group.verticalFile?.uri, group.horizontalFile?.uri)
                            if (uris.isNotEmpty()) {
                                context.startActivity(repository.createShareIntent(uris))
                            }
                        },
                        onDeleteGroup = {
                            coroutineScope.launch {
                                group.verticalFile?.uri?.let { repository.deleteVideo(it) }
                                group.horizontalFile?.uri?.let { repository.deleteVideo(it) }
                                refresh()
                            }
                        }
                    )
                }
            }
        }
    }
}

@Composable
fun DualRecordingCard(
    group: DualRecordingGroup,
    onPlay: (Boolean) -> Unit,
    onShareBoth: () -> Unit,
    onDeleteGroup: () -> Unit
) {
    Card(
        colors = CardDefaults.cardColors(containerColor = SurfaceDark),
        shape = RoundedCornerShape(16.dp),
        modifier = Modifier
            .fillMaxWidth()
            .border(1.dp, BorderSubtle, RoundedCornerShape(16.dp))
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            // Header: Date and Duration
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text(group.dateFormatted, color = Color.White, fontSize = 14.sp)
                    Text(
                        "${group.durationMs / 1000}s • ${(group.totalSizeBytes / 1024 / 1024)} MB",
                        color = TextSecondary,
                        fontSize = 12.sp
                    )
                }
                Row {
                    IconButton(onClick = onShareBoth) {
                        Icon(Icons.Default.Share, contentDescription = "Share", tint = Color.White)
                    }
                    IconButton(onClick = onDeleteGroup) {
                        Icon(Icons.Default.Delete, contentDescription = "Delete", tint = PrimaryRed)
                    }
                }
            }

            // Dual Previews Container
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(140.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                // Vertical 9:16 Preview Card
                Box(
                    modifier = Modifier
                        .fillMaxHeight()
                        .aspectRatio(9f / 16f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(BackgroundDark)
                        .border(1.5.dp, PrimaryGreen, RoundedCornerShape(10.dp))
                        .clickable { onPlay(true) },
                    contentAlignment = Alignment.Center
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center
                    ) {
                        Icon(Icons.Default.PlayCircle, contentDescription = "Play Vertical", tint = PrimaryGreen, modifier = Modifier.size(32.dp))
                        Spacer(modifier = Modifier.height(4.dp))
                        Text("9:16 Vertical", color = PrimaryGreen, fontSize = 10.sp)
                    }
                }

                // Horizontal 16:9 Preview Card
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .clip(RoundedCornerShape(10.dp))
                        .background(BackgroundDark)
                        .border(1.5.dp, PrimaryOrange, RoundedCornerShape(10.dp))
                        .clickable { onPlay(false) },
                    contentAlignment = Alignment.Center
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center
                    ) {
                        Icon(Icons.Default.PlayCircle, contentDescription = "Play Horizontal", tint = PrimaryOrange, modifier = Modifier.size(32.dp))
                        Spacer(modifier = Modifier.height(4.dp))
                        Text("16:9 Horizontal", color = PrimaryOrange, fontSize = 10.sp)
                    }
                }
            }
        }
    }
}
