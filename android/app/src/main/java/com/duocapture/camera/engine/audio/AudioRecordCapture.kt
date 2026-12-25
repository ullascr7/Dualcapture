package com.duocapture.camera.engine.audio

import android.annotation.SuppressLint
import android.media.*
import android.util.Log
import com.duocapture.camera.engine.muxer.SynchronizedDualMuxer
import java.nio.ByteBuffer
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Microphone Audio Capture and Single AAC Encoder Engine.
 * 
 * Captures microphone PCM once using AudioRecord, encodes to AAC once using MediaCodec,
 * and distributes the exact same encoded audio packets to both vertical and horizontal muxers.
 */
class AudioRecordCapture(
    private val sampleRate: Int = 44100,
    private val channelCount: Int = 2,
    private val bitRate: Int = 128000,
    private val muxer: SynchronizedDualMuxer
) {
    companion object {
        private const val TAG = "DuoCapture-Audio"
        private const val MIME_TYPE = MediaFormat.MIMETYPE_AUDIO_AAC
        private const val TIMEOUT_USEC = 10000L
    }

    private var audioRecord: AudioRecord? = null
    private var audioEncoder: MediaCodec? = null

    private var captureThread: Thread? = null
    private val isRunning = AtomicBoolean(false)
    var isMuted = false

    private var minBufferSize = 0
    private var audioTrackIndex = -1
    private val bufferInfo = MediaCodec.BufferInfo()
    private var baseTimestampNs: Long = -1L

    @SuppressLint("MissingPermission")
    fun prepare(hasPermission: Boolean): Boolean {
        if (!hasPermission) {
            Log.w(TAG, "Audio permission not granted; running in silent video mode")
            return false
        }

        val channelConfig = if (channelCount == 1) AudioFormat.CHANNEL_IN_MONO else AudioFormat.CHANNEL_IN_STEREO
        val audioFormat = AudioFormat.ENCODING_PCM_16BIT

        minBufferSize = AudioRecord.getMinBufferSize(sampleRate, channelConfig, audioFormat)
        if (minBufferSize <= 0) {
            minBufferSize = sampleRate * channelCount * 2 / 10 // 100ms buffer
        }

        try {
            audioRecord = AudioRecord(
                MediaRecorder.AudioSource.MIC,
                sampleRate,
                channelConfig,
                audioFormat,
                minBufferSize * 2
            )

            if (audioRecord?.state != AudioRecord.STATE_INITIALIZED) {
                Log.e(TAG, "AudioRecord failed to initialize")
                release()
                return false
            }

            val format = MediaFormat.createAudioFormat(MIME_TYPE, sampleRate, channelCount).apply {
                setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
                setInteger(MediaFormat.KEY_BIT_RATE, bitRate)
                setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, minBufferSize * 2)
            }

            val codec = MediaCodec.createEncoderByType(MIME_TYPE)
            codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            codec.start()
            audioEncoder = codec

            Log.i(TAG, "Audio engine initialized successfully: ${sampleRate}Hz, $channelCount channels")
            return true
        } catch (e: Exception) {
            Log.e(TAG, "Audio init failed: ${e.message}", e)
            release()
            return false
        }
    }

    fun start() {
        if (audioRecord == null || audioEncoder == null) return

        isRunning.set(true)
        baseTimestampNs = System.nanoTime()

        try {
            audioRecord?.startRecording()
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start AudioRecord: ${e.message}")
            return
        }

        captureThread = Thread({
            audioLoop()
        }, "DuoCapture-AudioCapture").apply { start() }
    }

    private fun audioLoop() {
        val record = audioRecord ?: return
        val codec = audioEncoder ?: return
        val pcmBuffer = ByteBuffer.allocateDirect(minBufferSize)

        while (isRunning.get()) {
            pcmBuffer.clear()
            val readBytes = record.read(pcmBuffer, minBufferSize)
            if (readBytes > 0) {
                if (isMuted) {
                    // Zero out audio buffer if user muted microphone
                    for (i in 0 until readBytes) {
                        pcmBuffer.put(i, 0.toByte())
                    }
                }

                val currentNs = System.nanoTime()
                val presentationTimeUs = (currentNs - baseTimestampNs) / 1000L

                // Feed PCM buffer into AAC encoder
                val inputIndex = codec.dequeueInputBuffer(TIMEOUT_USEC)
                if (inputIndex >= 0) {
                    val inputBuffer = codec.getInputBuffer(inputIndex)
                    if (inputBuffer != null) {
                        inputBuffer.clear()
                        pcmBuffer.position(0)
                        pcmBuffer.limit(readBytes)
                        inputBuffer.put(pcmBuffer)
                        codec.queueInputBuffer(inputIndex, 0, readBytes, presentationTimeUs, 0)
                    }
                }

                // Drain AAC output
                drainAudioEncoder(endOfStream = false)
            }
        }

        // Signal EOS to audio codec
        try {
            val inputIndex = codec.dequeueInputBuffer(TIMEOUT_USEC)
            if (inputIndex >= 0) {
                codec.queueInputBuffer(inputIndex, 0, 0, (System.nanoTime() - baseTimestampNs) / 1000L, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed signaling EOS to audio encoder: ${e.message}")
        }

        drainAudioEncoder(endOfStream = true)
    }

    private fun drainAudioEncoder(endOfStream: Boolean) {
        val codec = audioEncoder ?: return

        while (true) {
            val status = codec.dequeueOutputBuffer(bufferInfo, TIMEOUT_USEC)
            if (status == MediaCodec.INFO_TRY_AGAIN_LATER) {
                if (!endOfStream) break
            } else if (status == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                if (audioTrackIndex < 0) {
                    val newFormat = codec.outputFormat
                    Log.i(TAG, "Audio output format resolved: $newFormat")
                    audioTrackIndex = muxer.addAudioTrack(newFormat)
                }
            } else if (status >= 0) {
                val encodedData = codec.getOutputBuffer(status)
                if (encodedData != null && bufferInfo.size > 0 && audioTrackIndex >= 0) {
                    encodedData.position(bufferInfo.offset)
                    encodedData.limit(bufferInfo.offset + bufferInfo.size)
                    // Write the SAME audio data into both MediaMuxers
                    muxer.writeAudioSampleData(audioTrackIndex, encodedData, bufferInfo)
                }

                codec.releaseOutputBuffer(status, false)

                if ((bufferInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                    Log.i(TAG, "Audio EOS reached")
                    break
                }
            }
        }
    }

    fun stop() {
        isRunning.set(false)
        try {
            captureThread?.join(1500)
        } catch (e: InterruptedException) {
            Log.w(TAG, "Audio thread interrupted")
        }
    }

    fun release() {
        stop()
        try {
            audioRecord?.stop()
        } catch (e: Exception) {
            Log.w(TAG, "Error stopping AudioRecord: ${e.message}")
        }
        try {
            audioRecord?.release()
        } catch (e: Exception) {
            Log.w(TAG, "Error releasing AudioRecord: ${e.message}")
        }
        audioRecord = null

        try {
            audioEncoder?.stop()
        } catch (e: Exception) {
            Log.w(TAG, "Error stopping audio encoder: ${e.message}")
        }
        try {
            audioEncoder?.release()
        } catch (e: Exception) {
            Log.w(TAG, "Error releasing audio encoder: ${e.message}")
        }
        audioEncoder = null
        Log.i(TAG, "AudioRecordCapture released")
    }
}
