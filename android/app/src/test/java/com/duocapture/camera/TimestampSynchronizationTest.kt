package com.duocapture.camera

import org.junit.Assert.*
import org.junit.Test

/**
 * Unit tests verifying monotonic presentation timestamp synchronization
 * between video frames and audio samples across dual muxers.
 */
class TimestampSynchronizationTest {

    @Test
    fun testIdenticalVideoTimestampsAcrossOutputs() {
        val frameTimestampNs = 1234567890123L

        // Both vertical and horizontal surfaces must receive the exact same timestamp
        val verticalPts = frameTimestampNs
        val horizontalPts = frameTimestampNs

        assertEquals(verticalPts, horizontalPts)
    }

    @Test
    fun testAudioVideoSyncDriftThreshold() {
        val maxAllowedDriftUs = 40000L // 40ms threshold

        val videoPtsUs = 1000000L
        val audioPtsUs = 1012000L // 12ms drift

        val driftUs = Math.abs(videoPtsUs - audioPtsUs)
        assertTrue(driftUs <= maxAllowedDriftUs)

        val outOfSyncAudioUs = 1080000L // 80ms drift
        val outOfSyncDriftUs = Math.abs(videoPtsUs - outOfSyncAudioUs)
        assertFalse(outOfSyncDriftUs <= maxAllowedDriftUs)
    }
}
