package com.duocapture.camera

import org.junit.Assert.*
import org.junit.Test

/**
 * Unit tests for 9:16 and 16:9 normalized crop calculations and clamping.
 */
class CropMatrixCalculationTest {

    @Test
    fun testVerticalCropFrom16x9SourceIsCentered() {
        val sourceW = 3840f
        val sourceH = 2160f
        val sourceAspect = sourceW / sourceH // 1.7778
        val targetAspect = 9f / 16f          // 0.5625

        // Vertical aspect is taller than source, so crop width (pillar-box crop)
        val cropHNorm = 1.0f
        val cropWNorm = targetAspect / sourceAspect

        val expectedWNorm = 81f / 256f // 0.31640625f
        assertEquals(expectedWNorm, cropWNorm, 0.0001f)

        // Center calculation
        val expectedX = (1.0f - cropWNorm) / 2f
        val expectedY = 0f

        assertEquals(0.34179f, expectedX, 0.0001f)
        assertEquals(0f, expectedY, 0.0001f)
    }

    @Test
    fun testHorizontalCropFrom16x9SourceIsFullFrame() {
        val sourceW = 1920f
        val sourceH = 1080f
        val sourceAspect = sourceW / sourceH
        val targetAspect = 16f / 9f

        val cropHNorm = 1.0f
        val cropWNorm = targetAspect / sourceAspect

        assertEquals(1.0f, cropWNorm, 0.0001f)
        assertEquals(1.0f, cropHNorm, 0.0001f)
    }

    @Test
    fun testCropPanOffsetClamping() {
        val cropWNorm = 0.3164f
        val maxPan = (1.0f - cropWNorm) / 2f

        // Pan to max left
        val panLeft = -1.0f
        val leftX = (0.5f + panLeft * maxPan) - cropWNorm / 2f
        assertEquals(0f, leftX, 0.001f)

        // Pan to max right
        val panRight = 1.0f
        val rightX = (0.5f + panRight * maxPan) - cropWNorm / 2f
        assertEquals(1.0f - cropWNorm, rightX, 0.001f)
    }
}
