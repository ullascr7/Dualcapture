package com.duocapture.camera.engine.camera

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Rect
import android.hardware.camera2.*
import android.os.Handler
import android.os.HandlerThread
import android.util.Log
import android.view.Surface

/**
 * Native Camera2 Controller.
 * 
 * Opens exactly one physical camera device and creates a single CameraCaptureSession
 * backed by the SharedFrameRenderer's SurfaceTexture input surface.
 */
class Camera2Controller(
    private val context: Context,
    private val onOpened: (sensorWidth: Int, sensorHeight: Int) -> Unit,
    private val onError: (String) -> Unit
) {
    companion object {
        private const val TAG = "DuoCapture-Camera2"
    }

    private val cameraManager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
    private var cameraThread: HandlerThread? = null
    private var cameraHandler: Handler? = null

    private var cameraDevice: CameraDevice? = null
    private var captureSession: CameraCaptureSession? = null
    private var previewRequestBuilder: CaptureRequest.Builder? = null

    var isFrontCamera = false
        private set
    var isFlashOn = false
        private set
    var currentZoom = 1.0f
        private set
    var maxZoom = 1.0f
        private set

    private var sensorRect = Rect()

    fun start() {
        val thread = HandlerThread("DuoCapture-Camera2Thread").apply { start() }
        cameraThread = thread
        cameraHandler = Handler(thread.looper)
    }

    @SuppressLint("MissingPermission")
    fun openCamera(surface: Surface, useFront: Boolean = false) {
        start()
        isFrontCamera = useFront

        cameraHandler?.post {
            try {
                val targetFacing = if (useFront) CameraCharacteristics.LENS_FACING_FRONT else CameraCharacteristics.LENS_FACING_BACK
                var selectedCameraId: String? = null

                for (id in cameraManager.cameraIdList) {
                    val characteristics = cameraManager.getCameraCharacteristics(id)
                    val facing = characteristics.get(CameraCharacteristics.LENS_FACING)
                    if (facing == targetFacing) {
                        selectedCameraId = id
                        val maxZ = characteristics.get(CameraCharacteristics.SCALER_AVAILABLE_MAX_DIGITAL_ZOOM) ?: 1.0f
                        maxZoom = maxOf(1.0f, maxZ)
                        sensorRect = characteristics.get(CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE) ?: Rect(0, 0, 3840, 2160)
                        break
                    }
                }

                if (selectedCameraId == null) {
                    selectedCameraId = cameraManager.cameraIdList.firstOrNull()
                }

                if (selectedCameraId == null) {
                    onError("No available camera found on device")
                    return@post
                }

                cameraManager.openCamera(selectedCameraId, object : CameraDevice.StateCallback() {
                    override fun onOpened(device: CameraDevice) {
                        cameraDevice = device
                        createCaptureSession(device, surface)
                        onOpened(sensorRect.width(), sensorRect.height())
                        Log.i(TAG, "Camera2 device opened: $selectedCameraId (${sensorRect.width()}x${sensorRect.height()})")
                    }

                    override fun onDisconnected(device: CameraDevice) {
                        device.close()
                        cameraDevice = null
                        onError("Camera disconnected")
                    }

                    override fun onError(device: CameraDevice, error: Int) {
                        device.close()
                        cameraDevice = null
                        onError("Camera error code: $error")
                    }
                }, cameraHandler)

            } catch (e: Exception) {
                Log.e(TAG, "Failed opening Camera2: ${e.message}", e)
                onError("Failed opening camera: ${e.message}")
            }
        }
    }

    private fun createCaptureSession(device: CameraDevice, surface: Surface) {
        try {
            val builder = device.createCaptureRequest(CameraDevice.TEMPLATE_RECORD).apply {
                addTarget(surface)
                set(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE)
                set(CaptureRequest.CONTROL_AE_MODE, CaptureRequest.CONTROL_AE_MODE_ON)
                set(CaptureRequest.CONTROL_VIDEO_STABILIZATION_MODE, CaptureRequest.CONTROL_VIDEO_STABILIZATION_MODE_ON)
            }
            previewRequestBuilder = builder

            device.createCaptureSession(
                listOf(surface),
                object : CameraCaptureSession.StateCallback() {
                    override fun onConfigured(session: CameraCaptureSession) {
                        captureSession = session
                        try {
                            session.setRepeatingRequest(builder.build(), null, cameraHandler)
                            Log.i(TAG, "CameraCaptureSession configured and repeating request running.")
                        } catch (e: Exception) {
                            Log.e(TAG, "Failed running repeating capture request: ${e.message}")
                        }
                    }

                    override fun onConfigureFailed(session: CameraCaptureSession) {
                        onError("Camera session configuration failed")
                    }
                },
                cameraHandler
            )
        } catch (e: Exception) {
            Log.e(TAG, "Error creating camera capture session: ${e.message}")
            onError("Error configuring camera session")
        }
    }

    fun toggleFlash(on: Boolean) {
        isFlashOn = on
        val session = captureSession ?: return
        val builder = previewRequestBuilder ?: return

        try {
            if (on) {
                builder.set(CaptureRequest.FLASH_MODE, CaptureRequest.FLASH_MODE_TORCH)
            } else {
                builder.set(CaptureRequest.FLASH_MODE, CaptureRequest.FLASH_MODE_OFF)
            }
            session.setRepeatingRequest(builder.build(), null, cameraHandler)
        } catch (e: Exception) {
            Log.w(TAG, "Flash toggle failed: ${e.message}")
        }
    }

    fun setZoom(zoomFactor: Float) {
        currentZoom = zoomFactor.coerceIn(1.0f, maxZoom)
        val session = captureSession ?: return
        val builder = previewRequestBuilder ?: return

        try {
            val cropW = (sensorRect.width() / currentZoom).toInt()
            val cropH = (sensorRect.height() / currentZoom).toInt()
            val cropX = (sensorRect.width() - cropW) / 2
            val cropY = (sensorRect.height() - cropH) / 2
            val zoomCrop = Rect(cropX, cropY, cropX + cropW, cropY + cropH)

            builder.set(CaptureRequest.SCALER_CROP_REGION, zoomCrop)
            session.setRepeatingRequest(builder.build(), null, cameraHandler)
        } catch (e: Exception) {
            Log.w(TAG, "Zoom adjustment failed: ${e.message}")
        }
    }

    fun release() {
        try {
            captureSession?.close()
            captureSession = null
            cameraDevice?.close()
            cameraDevice = null
            cameraThread?.quitSafely()
            cameraThread = null
            Log.i(TAG, "Camera2Controller released cleanly.")
        } catch (e: Exception) {
            Log.w(TAG, "Error releasing camera: ${e.message}")
        }
    }
}
