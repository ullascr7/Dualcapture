package com.duocapture.camera.engine.capabilities

import android.content.Context
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.MediaCodecInfo
import android.media.MediaCodecList
import android.media.MediaFormat
import android.util.Log
import android.util.Size
import com.duocapture.camera.data.model.VideoResolution

data class DeviceCodecCapabilities(
    val maxInstances: Int,
    val supportsDual4K: Boolean,
    val supports1080p60: Boolean,
    val maxSupportedWidth: Int,
    val maxSupportedHeight: Int,
    val recommendedResolution: VideoResolution,
    val fallbackReason: String? = null
)

object DeviceCapabilityDetector {
    private const val TAG = "DuoCapture-Caps"

    fun queryDeviceCapabilities(context: Context): DeviceCodecCapabilities {
        var maxInstances = 1
        var maxW = 1920
        var maxH = 1080
        var supports4kSingle = false

        val mediaCodecList = MediaCodecList(MediaCodecList.REGULAR_CODECS)
        for (info in mediaCodecList.codecInfos) {
            if (!info.isEncoder) continue

            val types = info.supportedTypes
            for (type in types) {
                if (type.equals(MediaFormat.MIMETYPE_VIDEO_AVC, ignoreCase = true)) {
                    val caps = info.getCapabilitiesForType(type)
                    val videoCaps = caps.videoCapabilities

                    maxInstances = maxOf(maxInstances, caps.maxSupportedInstances)
                    if (videoCaps != null) {
                        maxW = maxOf(maxW, videoCaps.supportedWidths.upper)
                        maxH = maxOf(maxH, videoCaps.supportedHeights.upper)
                        if (videoCaps.isSizeSupported(3840, 2160) || videoCaps.isSizeSupported(2160, 3840)) {
                            supports4kSingle = true
                        }
                    }
                }
            }
        }

        // Camera sensor resolution check
        var cameraSupports4K = false
        try {
            val cameraManager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
            for (id in cameraManager.cameraIdList) {
                val chars = cameraManager.getCameraCharacteristics(id)
                val facing = chars.get(CameraCharacteristics.LENS_FACING)
                if (facing == CameraCharacteristics.LENS_FACING_BACK) {
                    val map = chars.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP)
                    val outputSizes = map?.getOutputSizes(android.graphics.SurfaceTexture::class.java)
                    if (outputSizes != null) {
                        for (sz in outputSizes) {
                            if (sz.width >= 3840 && sz.height >= 2160) {
                                cameraSupports4K = true
                                break
                            }
                        }
                    }
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed inspecting camera characteristics: ${e.message}")
        }

        val canDoDual4K = supports4kSingle && cameraSupports4K && maxInstances >= 2
        val recommended = if (canDoDual4K) VideoResolution.RES_4K else VideoResolution.RES_1080P
        val reason = if (!canDoDual4K) {
            if (!cameraSupports4K) "Camera sensor maximum preview output is below 4K UHD"
            else if (maxInstances < 2) "Hardware H.264 encoder does not support >=2 concurrent 4K sessions"
            else "Hardware encoder exceeds maximum macroblock processing rate for dual 4K"
        } else null

        Log.i(TAG, "Hardware detection: maxInstances=$maxInstances, dual4K=$canDoDual4K, recommended=${recommended.label}")

        return DeviceCodecCapabilities(
            maxInstances = maxInstances,
            supportsDual4K = canDoDual4K,
            supports1080p60 = true,
            maxSupportedWidth = maxW,
            maxSupportedHeight = maxH,
            recommendedResolution = recommended,
            fallbackReason = reason
        )
    }
}
