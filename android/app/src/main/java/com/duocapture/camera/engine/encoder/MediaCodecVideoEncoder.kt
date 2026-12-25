package com.duocapture.camera.engine.encoder

import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.util.Log
import android.view.Surface
import com.duocapture.camera.engine.muxer.SynchronizedDualMuxer
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Hardware-accelerated H.264/AVC Video Encoder using MediaCodec Surface input.
 * Runs drain loop on dedicated background thread, writing NAL units to SynchronizedDualMuxer.
 */
class MediaCodecVideoEncoder(
    val width: Int,
    val height: Int,
    val frameRate: Int,
    val bitRate: Int,
    val isVertical: Boolean,
    private val muxer: SynchronizedDualMuxer
) {
    companion object {
        private const val TAG = "DuoCapture-VideoEncoder"
        private const val MIME_TYPE = MediaFormat.MIMETYPE_VIDEO_AVC
        private const val TIMEOUT_USEC = 10000L
        private const val IFRAME_INTERVAL = 1 // 1 second keyframe interval
    }

    private var mediaCodec: MediaCodec? = null
    var inputSurface: Surface? = null
        private set

    private var drainThread: Thread? = null
    private val isRunning = AtomicBoolean(false)
    private val bufferInfo = MediaCodec.BufferInfo()
    private var trackIndex = -1

    fun prepare() {
        val format = MediaFormat.createVideoFormat(MIME_TYPE, width, height).apply {
            setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface)
            setInteger(MediaFormat.KEY_BIT_RATE, bitRate)
            setInteger(MediaFormat.KEY_FRAME_RATE, frameRate)
            setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, IFRAME_INTERVAL)
            // Enable high profile / baseline compatibility
            setInteger(MediaFormat.KEY_PROFILE, MediaCodecInfo.CodecProfileLevel.AVCProfileHigh)
            setInteger(MediaFormat.KEY_LEVEL, MediaCodecInfo.CodecProfileLevel.AVCLevel41)
        }

        val codec = MediaCodec.createEncoderByType(MIME_TYPE)
        try {
            codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            inputSurface = codec.createInputSurface()
            codec.start()
            mediaCodec = codec
            Log.i(TAG, "Video encoder configured: ${width}x${height} @ ${frameRate}fps, isVertical=$isVertical")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to configure video encoder: ${e.message}", e)
            codec.release()
            throw e
        }
    }

    fun startDraining() {
        isRunning.set(true)
        drainThread = Thread({
            drainLoop()
        }, "DuoCapture-Drain-${if (isVertical) "Vert" else "Horiz"}").apply { start() }
    }

    private fun drainLoop() {
        val codec = mediaCodec ?: return
        while (isRunning.get()) {
            drainEncoder(endOfStream = false)
        }
        // Final drain after stop signal
        drainEncoder(endOfStream = true)
    }

    private fun drainEncoder(endOfStream: Boolean) {
        val codec = mediaCodec ?: return

        while (true) {
            val encoderStatus = codec.dequeueOutputBuffer(bufferInfo, TIMEOUT_USEC)
            if (encoderStatus == MediaCodec.INFO_TRY_AGAIN_LATER) {
                if (!endOfStream) break
                // If endOfStream, wait briefly for last buffers
            } else if (encoderStatus == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                if (trackIndex >= 0) {
                    Log.w(TAG, "Format changed twice for encoder")
                } else {
                    val newFormat = codec.outputFormat
                    Log.i(TAG, "Video encoder format resolved: $newFormat")
                    trackIndex = muxer.addVideoTrack(newFormat, isVertical)
                }
            } else if (encoderStatus >= 0) {
                val encodedData = codec.getOutputBuffer(encoderStatus)
                    ?: throw RuntimeException("EncoderOutputBuffer $encoderStatus was null")

                if ((bufferInfo.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) {
                    bufferInfo.size = 0
                }

                if (bufferInfo.size != 0) {
                    if (trackIndex >= 0) {
                        encodedData.position(bufferInfo.offset)
                        encodedData.limit(bufferInfo.offset + bufferInfo.size)
                        muxer.writeVideoSampleData(trackIndex, encodedData, bufferInfo, isVertical)
                    }
                }

                codec.releaseOutputBuffer(encoderStatus, false)

                if ((bufferInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                    Log.i(TAG, "End of stream reached for encoder isVertical=$isVertical")
                    break
                }
            }
        }
    }

    fun signalEndOfInputStream() {
        try {
            mediaCodec?.signalEndOfInputStream()
            Log.i(TAG, "Signaled end of input stream for isVertical=$isVertical")
        } catch (e: Exception) {
            Log.e(TAG, "Failed signaling EOS: ${e.message}")
        }
    }

    fun stop() {
        isRunning.set(false)
        try {
            drainThread?.join(1500)
        } catch (e: InterruptedException) {
            Log.w(TAG, "Drain thread join interrupted")
        }
    }

    fun release() {
        stop()
        try {
            mediaCodec?.stop()
        } catch (e: Exception) {
            Log.w(TAG, "Error stopping MediaCodec: ${e.message}")
        }
        try {
            mediaCodec?.release()
        } catch (e: Exception) {
            Log.w(TAG, "Error releasing MediaCodec: ${e.message}")
        }
        mediaCodec = null
        inputSurface?.release()
        inputSurface = null
        Log.i(TAG, "MediaCodecVideoEncoder released (isVertical=$isVertical)")
    }
}
