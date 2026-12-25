package com.duocapture.camera.engine.gl

import android.graphics.SurfaceTexture
import android.opengl.*
import android.os.Handler
import android.os.HandlerThread
import android.util.Log
import android.view.Surface
import com.duocapture.camera.data.model.CropOffset
import com.duocapture.camera.data.model.RecordingMode
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Shared-Source Dual-Output OpenGL Rendering Pipeline.
 * 
 * Takes a single physical camera stream via SurfaceTexture (GL_TEXTURE_EXTERNAL_OES),
 * and renders that single frame across multiple EGL output surfaces:
 * 1. Live camera preview surface (with user-selected composition overlay)
 * 2. Vertical 9:16 MediaCodec encoder surface (cropped without distortion)
 * 3. Horizontal 16:9 MediaCodec encoder surface (cropped without distortion)
 * 
 * Enforces identical presentation timestamps on both encoder surfaces.
 */
class SharedFrameRenderer(
    private val previewWidth: Int,
    private val previewHeight: Int,
    private val sourceCameraWidth: Int,
    private val sourceCameraHeight: Int
) : SurfaceTexture.OnFrameAvailableListener {

    companion object {
        private const val TAG = "DuoCapture-SharedRender"
    }

    private var renderThread: HandlerThread? = null
    private var renderHandler: Handler? = null

    private var eglCore: EglCore? = null
    private var glProgram: GlCropProgram? = null

    private var cameraTextureId: Int = 0
    var cameraSurfaceTexture: SurfaceTexture? = null
        private set
    var cameraInputSurface: Surface? = null
        private set

    // Output EGL surfaces
    private var previewEglSurface: EGLSurface = EGL14.EGL_NO_SURFACE
    private var verticalEncoderEglSurface: EGLSurface = EGL14.EGL_NO_SURFACE
    private var horizontalEncoderEglSurface: EGLSurface = EGL14.EGL_NO_SURFACE

    // Dimensions
    private var verticalWidth = 1080
    private var verticalHeight = 1920
    private var horizontalWidth = 1920
    private var horizontalHeight = 1080

    // Crop offsets
    var verticalCropOffset = CropOffset(0f, 0f)
    var horizontalCropOffset = CropOffset(0f, 0f)

    // Mode
    var recordingMode: RecordingMode = RecordingMode.DUAL
    val isRecordingActive = AtomicBoolean(false)

    // Transformation matrices
    private val texMatrix = FloatArray(16)
    private val identityCropMatrix = FloatArray(16).apply { Matrix.setIdentityM(this, 0) }
    private val verticalCropMatrix = FloatArray(16)
    private val horizontalCropMatrix = FloatArray(16)

    fun start(previewSurface: Surface) {
        val thread = HandlerThread("DuoCapture-GLRender").apply { start() }
        renderThread = thread
        val handler = Handler(thread.looper)
        renderHandler = handler

        handler.post {
            initGl(previewSurface)
        }
    }

    private fun initGl(previewSurface: Surface) {
        eglCore = EglCore(EGL14.EGL_NO_CONTEXT, EglCore.FLAG_RECORDABLE)
        previewEglSurface = eglCore!!.createWindowSurface(previewSurface)
        eglCore!!.makeCurrent(previewEglSurface)

        glProgram = GlCropProgram()

        // Generate camera OES texture
        val textures = IntArray(1)
        GLES20.glGenTextures(1, textures, 0)
        cameraTextureId = textures[0]
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, cameraTextureId)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)

        cameraSurfaceTexture = SurfaceTexture(cameraTextureId).apply {
            setDefaultBufferSize(sourceCameraWidth, sourceCameraHeight)
            setOnFrameAvailableListener(this@SharedFrameRenderer, renderHandler)
        }
        cameraInputSurface = Surface(cameraSurfaceTexture)

        updateCropMatrices()
        Log.i(TAG, "EGL and SharedFrameRenderer initialized successfully for source: ${sourceCameraWidth}x$sourceCameraHeight")
    }

    fun attachEncoderSurfaces(
        verticalSurface: Surface?,
        vWidth: Int,
        vHeight: Int,
        horizontalSurface: Surface?,
        hWidth: Int,
        hHeight: Int
    ) {
        renderHandler?.post {
            val core = eglCore ?: return@post

            verticalWidth = vWidth
            verticalHeight = vHeight
            horizontalWidth = hWidth
            horizontalHeight = hHeight

            if (verticalSurface != null) {
                verticalEncoderEglSurface = core.createWindowSurface(verticalSurface)
            }
            if (horizontalSurface != null) {
                horizontalEncoderEglSurface = core.createWindowSurface(horizontalSurface)
            }
            updateCropMatrices()
            isRecordingActive.set(true)
            Log.i(TAG, "Encoder surfaces attached to EGL. Recording active: ${recordingMode.name}")
        }
    }

    fun detachEncoderSurfaces() {
        renderHandler?.post {
            isRecordingActive.set(false)
            val core = eglCore ?: return@post

            if (verticalEncoderEglSurface != EGL14.EGL_NO_SURFACE) {
                core.releaseSurface(verticalEncoderEglSurface)
                verticalEncoderEglSurface = EGL14.EGL_NO_SURFACE
            }
            if (horizontalEncoderEglSurface != EGL14.EGL_NO_SURFACE) {
                core.releaseSurface(horizontalEncoderEglSurface)
                horizontalEncoderEglSurface = EGL14.EGL_NO_SURFACE
            }
            Log.i(TAG, "Encoder surfaces detached from EGL.")
        }
    }

    override fun onFrameAvailable(surfaceTexture: SurfaceTexture?) {
        renderHandler?.post {
            renderFrame()
        }
    }

    private fun renderFrame() {
        val st = cameraSurfaceTexture ?: return
        val core = eglCore ?: return
        val program = glProgram ?: return

        st.updateTexImage()
        st.getTransformMatrix(texMatrix)
        val timestampNs = st.timestamp

        // 1. Render to Preview Surface
        if (previewEglSurface != EGL14.EGL_NO_SURFACE) {
            core.makeCurrent(previewEglSurface)
            GLES20.glViewport(0, 0, previewWidth, previewHeight)
            GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
            program.draw(cameraTextureId, texMatrix, identityCropMatrix)
            core.swapBuffers(previewEglSurface)
        }

        // Only draw to encoders if recording is currently active
        if (!isRecordingActive.get()) return

        // 2. Render to Vertical MediaCodec Surface (9:16)
        if ((recordingMode == RecordingMode.DUAL || recordingMode == RecordingMode.PORTRAIT) &&
            verticalEncoderEglSurface != EGL14.EGL_NO_SURFACE
        ) {
            core.makeCurrent(verticalEncoderEglSurface)
            GLES20.glViewport(0, 0, verticalWidth, verticalHeight)
            program.draw(cameraTextureId, texMatrix, verticalCropMatrix)
            // Synchronized presentation timestamp in nanoseconds
            core.setPresentationTime(verticalEncoderEglSurface, timestampNs)
            core.swapBuffers(verticalEncoderEglSurface)
        }

        // 3. Render to Horizontal MediaCodec Surface (16:9)
        if ((recordingMode == RecordingMode.DUAL || recordingMode == RecordingMode.LANDSCAPE) &&
            horizontalEncoderEglSurface != EGL14.EGL_NO_SURFACE
        ) {
            core.makeCurrent(horizontalEncoderEglSurface)
            GLES20.glViewport(0, 0, horizontalWidth, horizontalHeight)
            program.draw(cameraTextureId, texMatrix, horizontalCropMatrix)
            // Synchronized presentation timestamp in nanoseconds
            core.setPresentationTime(horizontalEncoderEglSurface, timestampNs)
            core.swapBuffers(horizontalEncoderEglSurface)
        }
    }

    fun updateCropMatrices() {
        // Calculate 9:16 normalized crop matrix
        computeCropMatrix(
            sourceWidth = sourceCameraWidth.toFloat(),
            sourceHeight = sourceCameraHeight.toFloat(),
            targetAspect = 9f / 16f,
            panOffset = verticalCropOffset.panOffset,
            tiltOffset = verticalCropOffset.tiltOffset,
            outMatrix = verticalCropMatrix
        )

        // Calculate 16:9 normalized crop matrix
        computeCropMatrix(
            sourceWidth = sourceCameraWidth.toFloat(),
            sourceHeight = sourceCameraHeight.toFloat(),
            targetAspect = 16f / 9f,
            panOffset = horizontalCropOffset.panOffset,
            tiltOffset = horizontalCropOffset.tiltOffset,
            outMatrix = horizontalCropMatrix
        )
    }

    private fun computeCropMatrix(
        sourceWidth: Float,
        sourceHeight: Float,
        targetAspect: Float,
        panOffset: Float,
        tiltOffset: Float,
        outMatrix: FloatArray
    ) {
        val sourceAspect = sourceWidth / sourceHeight
        var cropWNorm: Float
        var cropHNorm: Float

        if (sourceAspect > targetAspect) {
            cropHNorm = 1.0f
            cropWNorm = targetAspect / sourceAspect
        } else {
            cropWNorm = 1.0f
            cropHNorm = sourceAspect / targetAspect
        }

        val maxPan = (1.0f - cropWNorm) / 2.0f
        val maxTilt = (1.0f - cropHNorm) / 2.0f

        val clampedPan = panOffset.coerceIn(-1.0f, 1.0f)
        val clampedTilt = tiltOffset.coerceIn(-1.0f, 1.0f)

        val centerX = 0.5f + clampedPan * maxPan
        val centerY = 0.5f + clampedTilt * maxTilt

        val x = (centerX - cropWNorm / 2f).coerceIn(0f, 1f - cropWNorm)
        val y = (centerY - cropHNorm / 2f).coerceIn(0f, 1f - cropHNorm)

        Matrix.setIdentityM(outMatrix, 0)
        Matrix.translateM(outMatrix, 0, x, y, 0f)
        Matrix.scaleM(outMatrix, 0, cropWNorm, cropHNorm, 1f)
    }

    fun release() {
        val handler = renderHandler
        handler?.post {
            isRecordingActive.set(false)
            glProgram?.release()
            cameraSurfaceTexture?.release()
            cameraInputSurface?.release()

            val core = eglCore
            if (core != null) {
                if (previewEglSurface != EGL14.EGL_NO_SURFACE) core.releaseSurface(previewEglSurface)
                if (verticalEncoderEglSurface != EGL14.EGL_NO_SURFACE) core.releaseSurface(verticalEncoderEglSurface)
                if (horizontalEncoderEglSurface != EGL14.EGL_NO_SURFACE) core.releaseSurface(horizontalEncoderEglSurface)
                core.release()
            }
            renderThread?.quitSafely()
            Log.i(TAG, "SharedFrameRenderer released completely.")
        }
    }
}
