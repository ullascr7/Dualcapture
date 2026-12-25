package com.duocapture.camera

import android.Manifest
import android.content.pm.PackageManager
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.core.content.ContextCompat
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.duocapture.camera.data.model.DualRecordingGroup
import com.duocapture.camera.data.storage.MediaStoreRepository
import com.duocapture.camera.engine.pipeline.DuoRecordingPipeline
import com.duocapture.camera.ui.screens.*
import com.duocapture.camera.ui.theme.BackgroundDark
import com.duocapture.camera.ui.theme.DuoCaptureTheme

class MainActivity : ComponentActivity() {

    private lateinit var mediaStoreRepository: MediaStoreRepository
    private lateinit var pipeline: DuoRecordingPipeline

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        mediaStoreRepository = MediaStoreRepository(applicationContext)
        pipeline = DuoRecordingPipeline(applicationContext, mediaStoreRepository)

        setContent {
            DuoCaptureTheme {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = BackgroundDark
                ) {
                    var hasCameraPermission by remember {
                        mutableStateOf(
                            ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
                        )
                    }

                    var hasAudioPermission by remember {
                        mutableStateOf(
                            ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
                        )
                    }

                    val permissionLauncher = rememberLauncherForActivityResult(
                        contract = ActivityResultContracts.RequestMultiplePermissions()
                    ) { permissions ->
                        hasCameraPermission = permissions[Manifest.permission.CAMERA] == true
                        hasAudioPermission = permissions[Manifest.permission.RECORD_AUDIO] == true
                    }

                    LaunchedEffect(Unit) {
                        if (!hasCameraPermission || !hasAudioPermission) {
                            permissionLauncher.launch(
                                arrayOf(
                                    Manifest.permission.CAMERA,
                                    Manifest.permission.RECORD_AUDIO
                                )
                            )
                        }
                    }

                    val navController = rememberNavController()
                    var selectedPlaybackGroup by remember { mutableStateOf<DualRecordingGroup?>(null) }
                    var startWithVerticalPlayback by remember { mutableStateOf(true) }

                    val recordingState by pipeline.recordingState.collectAsState()
                    val lastDiagnostics by pipeline.lastDiagnostics.collectAsState()
                    var lastCompletedGroup by remember { mutableStateOf<DualRecordingGroup?>(null) }

                    // When recording completes, auto-load the latest dual group and navigate to completion screen
                    LaunchedEffect(recordingState) {
                        if (recordingState == com.duocapture.camera.data.model.RecordingState.COMPLETED) {
                            val items = mediaStoreRepository.loadDualRecordings()
                            if (items.isNotEmpty()) {
                                lastCompletedGroup = items.first()
                                navController.navigate("completion")
                            }
                        }
                    }

                    NavHost(navController = navController, startDestination = "camera") {
                        composable("camera") {
                            CameraScreen(
                                pipeline = pipeline,
                                onNavigateToGallery = { navController.navigate("gallery") },
                                onNavigateToSettings = { navController.navigate("settings") },
                                onNavigateToDualFraming = { navController.navigate("dual_framing") },
                                hasAudioPermission = hasAudioPermission
                            )
                        }

                        composable("completion") {
                            lastCompletedGroup?.let { group ->
                                RecordingCompleteScreen(
                                    group = group,
                                    diagnostics = lastDiagnostics,
                                    onPlayVertical = {
                                        selectedPlaybackGroup = group
                                        startWithVerticalPlayback = true
                                        navController.navigate("player")
                                    },
                                    onPlayHorizontal = {
                                        selectedPlaybackGroup = group
                                        startWithVerticalPlayback = false
                                        navController.navigate("player")
                                    },
                                    onShareVertical = {
                                        group.verticalFile?.uri?.let {
                                            startActivity(mediaStoreRepository.createShareIntent(listOf(it)))
                                        }
                                    },
                                    onShareHorizontal = {
                                        group.horizontalFile?.uri?.let {
                                            startActivity(mediaStoreRepository.createShareIntent(listOf(it)))
                                        }
                                    },
                                    onDone = {
                                        pipeline.resetState()
                                        navController.popBackStack("camera", false)
                                    }
                                )
                            }
                        }

                        composable("dual_framing") {
                            DualFramingPreviewScreen(
                                pipeline = pipeline,
                                onBack = { navController.popBackStack() }
                            )
                        }

                        composable("gallery") {
                            GalleryScreen(
                                repository = mediaStoreRepository,
                                onBack = { navController.popBackStack() },
                                onPlayVideo = { group, startVert ->
                                    selectedPlaybackGroup = group
                                    startWithVerticalPlayback = startVert
                                    navController.navigate("player")
                                }
                            )
                        }

                        composable("player") {
                            selectedPlaybackGroup?.let { group ->
                                VideoPlayerScreen(
                                    group = group,
                                    startWithVertical = startWithVerticalPlayback,
                                    onBack = { navController.popBackStack() },
                                    onShare = {
                                        val uris = listOfNotNull(group.verticalFile?.uri, group.horizontalFile?.uri)
                                        if (uris.isNotEmpty()) {
                                            startActivity(mediaStoreRepository.createShareIntent(uris))
                                        }
                                    },
                                    onDelete = {
                                        navController.popBackStack()
                                    }
                                )
                            }
                        }

                        composable("settings") {
                            SettingsScreen(
                                pipeline = pipeline,
                                onBack = { navController.popBackStack() }
                            )
                        }

                        composable("validation") {
                            ValidationScreen(
                                pipeline = pipeline,
                                onBack = { navController.popBackStack() }
                            )
                        }
                    }
                }
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        pipeline.release()
    }
}
