package com.duocapture.camera.ui.components

import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.duocapture.camera.data.model.RecordingMode
import com.duocapture.camera.ui.theme.*

/**
 * Custom DuoCapture Brand Logo.
 * Depicts a central camera aperture emitting both a vertical 9:16 frame and horizontal 16:9 frame.
 */
@Composable
fun DuoCaptureLogo(modifier: Modifier = Modifier, size: Int = 36) {
    Canvas(modifier = modifier.size(size.dp)) {
        val w = this.size.width
        val h = this.size.height

        // Horizontal 16:9 box in Primary Orange
        val hW = w * 0.9f
        val hH = hW * (9f / 16f)
        drawRoundRect(
            color = PrimaryOrange.copy(alpha = 0.9f),
            topLeft = Offset((w - hW) / 2f, (h - hH) / 2f),
            size = Size(hW, hH),
            cornerRadius = CornerRadius(6f, 6f),
            style = Stroke(width = 3.5f)
        )

        // Vertical 9:16 box in Primary Green
        val vH = h * 0.9f
        val vW = vH * (9f / 16f)
        drawRoundRect(
            color = PrimaryGreen.copy(alpha = 0.9f),
            topLeft = Offset((w - vW) / 2f, (h - vH) / 2f),
            size = Size(vW, vH),
            cornerRadius = CornerRadius(6f, 6f),
            style = Stroke(width = 3.5f)
        )

        // Center camera lens dot
        drawCircle(
            color = Color.White,
            radius = w * 0.12f,
            center = Offset(w / 2f, h / 2f)
        )
    }
}

/**
 * Dual Framing Overlay rendered over the camera preview.
 * Illustrates the 9:16 vertical crop bounds and 16:9 horizontal crop bounds.
 */
@Composable
fun DualFramingOverlay(
    modifier: Modifier = Modifier,
    mode: RecordingMode,
    verticalPan: Float = 0f,
    horizontalTilt: Float = 0f
) {
    Canvas(modifier = modifier.fillMaxSize()) {
        val w = size.width
        val h = size.height

        if (mode == RecordingMode.DUAL || mode == RecordingMode.PORTRAIT) {
            // 9:16 Vertical Region
            val vH = h
            val vW = vH * (9f / 16f)
            val maxPan = (w - vW) / 2f
            val panPixels = verticalPan * maxPan
            val vX = ((w - vW) / 2f) + panPixels

            drawRoundRect(
                color = PrimaryGreen,
                topLeft = Offset(vX, 0f),
                size = Size(vW, vH),
                cornerRadius = CornerRadius(12f, 12f),
                style = Stroke(width = 3f)
            )
        }

        if (mode == RecordingMode.DUAL || mode == RecordingMode.LANDSCAPE) {
            // 16:9 Horizontal Region
            val hW = w
            val hH = hW * (9f / 16f)
            val maxTilt = (h - hH) / 2f
            val tiltPixels = horizontalTilt * maxTilt
            val hY = ((h - hH) / 2f) + tiltPixels

            drawRoundRect(
                color = PrimaryOrange,
                topLeft = Offset(0f, hY),
                size = Size(hW, hH),
                cornerRadius = CornerRadius(12f, 12f),
                style = Stroke(width = 3f)
            )
        }
    }
}

/**
 * Large, accessible Recording Button.
 */
@Composable
fun RecordButton(
    isRecording: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val infiniteTransition = rememberInfiniteTransition(label = "pulse")
    val pulseScale by infiniteTransition.animateFloat(
        initialValue = 1f,
        targetValue = 1.12f,
        animationSpec = infiniteRepeatable(
            animation = tween(800, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "pulseScale"
    )

    Box(
        modifier = modifier
            .size(84.dp)
            .border(4.dp, if (isRecording) PrimaryRed else Color.White, CircleShape)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center
    ) {
        if (isRecording) {
            Box(
                modifier = Modifier
                    .size((36 * pulseScale).dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(PrimaryRed)
            )
        } else {
            Box(
                modifier = Modifier
                    .size(68.dp)
                    .clip(CircleShape)
                    .background(Color.White)
            )
        }
    }
}

/**
 * Segmented Recording Mode Selector: DUAL | PORTRAIT | LANDSCAPE
 */
@Composable
fun QuickModeSelector(
    currentMode: RecordingMode,
    onModeSelected: (RecordingMode) -> Unit,
    modifier: Modifier = Modifier
) {
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(24.dp))
            .background(SurfaceDark.copy(alpha = 0.85f))
            .padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        RecordingMode.values().forEach { mode ->
            val isSelected = (mode == currentMode)
            val bg = if (isSelected) PrimaryOrange else Color.Transparent
            val textCol = if (isSelected) Color.White else TextSecondary

            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(20.dp))
                    .background(bg)
                    .clickable { onModeSelected(mode) }
                    .padding(horizontal = 14.dp, vertical = 6.dp),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = mode.name,
                    fontSize = 12.sp,
                    color = textCol
                )
            }
        }
    }
}

/**
 * Recording Timer Badge with glowing red dot.
 */
@Composable
fun RecordingTimerBadge(
    durationMs: Long,
    modifier: Modifier = Modifier
) {
    val totalSeconds = durationMs / 1000
    val minutes = totalSeconds / 60
    val seconds = totalSeconds % 60
    val formatted = String.format("%02d:%02d", minutes, seconds)

    Row(
        modifier = modifier
            .clip(RoundedCornerShape(16.dp))
            .background(PrimaryRed.copy(alpha = 0.9f))
            .padding(horizontal = 12.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Box(
            modifier = Modifier
                .size(8.dp)
                .clip(CircleShape)
                .background(Color.White)
        )
        Text(
            text = formatted,
            color = Color.White,
            fontSize = 13.sp
        )
    }
}
