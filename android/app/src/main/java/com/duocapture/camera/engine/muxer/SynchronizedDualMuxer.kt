package com.duocapture.camera.engine.muxer

import android.media.MediaCodec
import android.media.MediaFormat
import android.media.MediaMuxer
import android.util.Log
import com.duocapture.camera.data.model.RecordingMode
import java.io.File
import java.nio.ByteBuffer
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Synchronized Dual MediaMuxer Coordinator.
 * 
 * Manages two independent MediaMuxer instances:
 * 1. Vertical 9:16 MP4 file
 * 2. Horizontal 16:9 MP4 file
 * 
 * Enforces:
 * - Simultaneous start latch: no sample is written until all tracks are registered
 * - Synchronized sample writing across threads
 * - Clean end-of-stream finalization
 * - Independent error handling (if one fails, other survives)
 */
class SynchronizedDualMuxer(
    val verticalOutputFile: File?,
    val horizontalOutputFile: File?,
    private val recordingMode: RecordingMode,
    private val audioEnabled: Boolean
) {
    companion object {
        private const val TAG = "DuoCapture-DualMuxer"
    }

    private var verticalMuxer: MediaMuxer? = null
    private var horizontalMuxer: MediaMuxer? = null

    private var verticalVideoTrackIndex = -1
    private var verticalAudioTrackIndex = -1

    private var horizontalVideoTrackIndex = -1
    private var horizontalAudioTrackIndex = -1

    private var verticalStarted = false
    private var horizontalStarted = false

    private val lock = Any()
    private val isFinalized = AtomicBoolean(false)

    // Expected tracks count
    private val expectedVerticalTracks: Int = when (recordingMode) {
        RecordingMode.DUAL, RecordingMode.PORTRAIT -> if (audioEnabled) 2 else 1
        RecordingMode.LANDSCAPE -> 0
    }

    private val expectedHorizontalTracks: Int = when (recordingMode) {
        RecordingMode.DUAL, RecordingMode.LANDSCAPE -> if (audioEnabled) 2 else 1
        RecordingMode.PORTRAIT -> 0
    }

    private var currentVerticalTrackCount = 0
    private var currentHorizontalTrackCount = 0

    init {
        try {
            if (verticalOutputFile != null && (recordingMode == RecordingMode.DUAL || recordingMode == RecordingMode.PORTRAIT)) {
                verticalMuxer = MediaMuxer(verticalOutputFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            }
            if (horizontalOutputFile != null && (recordingMode == RecordingMode.DUAL || recordingMode == RecordingMode.LANDSCAPE)) {
                horizontalMuxer = MediaMuxer(horizontalOutputFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            }
            Log.i(TAG, "DualMuxer initialized for mode: ${recordingMode.name}")
        } catch (e: Exception) {
            Log.e(TAG, "Failed creating MediaMuxer: ${e.message}", e)
            throw e
        }
    }

    @Synchronized
    fun addVideoTrack(format: MediaFormat, isVertical: Boolean): Int {
        synchronized(lock) {
            if (isVertical) {
                val muxer = verticalMuxer ?: return -1
                verticalVideoTrackIndex = muxer.addTrack(format)
                currentVerticalTrackCount++
                Log.i(TAG, "Vertical video track added: $verticalVideoTrackIndex ($currentVerticalTrackCount/$expectedVerticalTracks)")
                checkStartMuxers()
                return verticalVideoTrackIndex
            } else {
                val muxer = horizontalMuxer ?: return -1
                horizontalVideoTrackIndex = muxer.addTrack(format)
                currentHorizontalTrackCount++
                Log.i(TAG, "Horizontal video track added: $horizontalVideoTrackIndex ($currentHorizontalTrackCount/$expectedHorizontalTracks)")
                checkStartMuxers()
                return horizontalVideoTrackIndex
            }
        }
    }

    @Synchronized
    fun addAudioTrack(format: MediaFormat): Int {
        synchronized(lock) {
            if (verticalMuxer != null) {
                verticalAudioTrackIndex = verticalMuxer!!.addTrack(format)
                currentVerticalTrackCount++
                Log.i(TAG, "Vertical audio track added: $verticalAudioTrackIndex")
            }
            if (horizontalMuxer != null) {
                horizontalAudioTrackIndex = horizontalMuxer!!.addTrack(format)
                currentHorizontalTrackCount++
                Log.i(TAG, "Horizontal audio track added: $horizontalAudioTrackIndex")
            }
            checkStartMuxers()
            return 0 // Audio identifier
        }
    }

    private fun checkStartMuxers() {
        if (!verticalStarted && verticalMuxer != null && currentVerticalTrackCount >= expectedVerticalTracks) {
            try {
                verticalMuxer!!.start()
                verticalStarted = true
                Log.i(TAG, "Vertical MediaMuxer started successfully!")
            } catch (e: Exception) {
                Log.e(TAG, "Failed to start vertical muxer: ${e.message}")
            }
        }

        if (!horizontalStarted && horizontalMuxer != null && currentHorizontalTrackCount >= expectedHorizontalTracks) {
            try {
                horizontalMuxer!!.start()
                horizontalStarted = true
                Log.i(TAG, "Horizontal MediaMuxer started successfully!")
            } catch (e: Exception) {
                Log.e(TAG, "Failed to start horizontal muxer: ${e.message}")
            }
        }
    }

    fun writeVideoSampleData(
        trackIndex: Int,
        byteBuffer: ByteBuffer,
        bufferInfo: MediaCodec.BufferInfo,
        isVertical: Boolean
    ) {
        synchronized(lock) {
            if (isFinalized.get()) return

            if (isVertical) {
                if (verticalStarted && verticalMuxer != null) {
                    try {
                        verticalMuxer!!.writeSampleData(trackIndex, byteBuffer, bufferInfo)
                    } catch (e: Exception) {
                        Log.e(TAG, "Error writing vertical video sample: ${e.message}")
                    }
                }
            } else {
                if (horizontalStarted && horizontalMuxer != null) {
                    try {
                        horizontalMuxer!!.writeSampleData(trackIndex, byteBuffer, bufferInfo)
                    } catch (e: Exception) {
                        Log.e(TAG, "Error writing horizontal video sample: ${e.message}")
                    }
                }
            }
        }
    }

    fun writeAudioSampleData(
        dummyTrackIndex: Int,
        byteBuffer: ByteBuffer,
        bufferInfo: MediaCodec.BufferInfo
    ) {
        synchronized(lock) {
            if (isFinalized.get()) return

            // Duplicate buffer position & limit for writing to both files
            val pos = byteBuffer.position()
            val limit = byteBuffer.limit()

            if (verticalStarted && verticalMuxer != null && verticalAudioTrackIndex >= 0) {
                try {
                    byteBuffer.position(pos)
                    byteBuffer.limit(limit)
                    verticalMuxer!!.writeSampleData(verticalAudioTrackIndex, byteBuffer, bufferInfo)
                } catch (e: Exception) {
                    Log.e(TAG, "Error writing vertical audio sample: ${e.message}")
                }
            }

            if (horizontalStarted && horizontalMuxer != null && horizontalAudioTrackIndex >= 0) {
                try {
                    byteBuffer.position(pos)
                    byteBuffer.limit(limit)
                    horizontalMuxer!!.writeSampleData(horizontalAudioTrackIndex, byteBuffer, bufferInfo)
                } catch (e: Exception) {
                    Log.e(TAG, "Error writing horizontal audio sample: ${e.message}")
                }
            }
        }
    }

    fun stopAndFinalize(): Boolean {
        synchronized(lock) {
            if (isFinalized.getAndSet(true)) return true

            var verticalOk = true
            var horizontalOk = true

            if (verticalStarted && verticalMuxer != null) {
                try {
                    verticalMuxer!!.stop()
                    verticalMuxer!!.release()
                    Log.i(TAG, "Vertical MediaMuxer stopped & released.")
                } catch (e: Exception) {
                    Log.e(TAG, "Error finalizing vertical muxer: ${e.message}")
                    verticalOk = false
                }
            }

            if (horizontalStarted && horizontalMuxer != null) {
                try {
                    horizontalMuxer!!.stop()
                    horizontalMuxer!!.release()
                    Log.i(TAG, "Horizontal MediaMuxer stopped & released.")
                } catch (e: Exception) {
                    Log.e(TAG, "Error finalizing horizontal muxer: ${e.message}")
                    horizontalOk = false
                }
            }

            verticalMuxer = null
            horizontalMuxer = null

            return verticalOk || horizontalOk
        }
    }
}
