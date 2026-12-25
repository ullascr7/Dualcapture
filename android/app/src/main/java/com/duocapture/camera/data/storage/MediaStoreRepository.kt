package com.duocapture.camera.data.storage

import android.content.ContentResolver
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Log
import com.duocapture.camera.data.model.DualRecordingGroup
import com.duocapture.camera.data.model.VideoFileInfo
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.text.SimpleDateFormat
import java.util.*

/**
 * Modern Scoped Storage MediaStore repository for DuoCapture.
 * Saves recordings to Movies/DuoCapture and groups them for display and actions.
 */
class MediaStoreRepository(private val context: Context) {

    companion object {
        private const val TAG = "DuoCapture-Storage"
        private const val ALBUM_NAME = "DuoCapture"
    }

    private val dateFormat = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US)
    private val displayFormat = SimpleDateFormat("MMM dd, yyyy • hh:mm a", Locale.US)

    fun createOutputFiles(): Pair<File, File> {
        val timestamp = dateFormat.format(Date())
        val cacheDir = context.cacheDir

        val verticalFile = File(cacheDir, "DuoCapture_${timestamp}_VERTICAL.mp4")
        val horizontalFile = File(cacheDir, "DuoCapture_${timestamp}_HORIZONTAL.mp4")

        return Pair(verticalFile, horizontalFile)
    }

    suspend fun saveToMediaStore(file: File, isVertical: Boolean, durationMs: Long): Uri? = withContext(Dispatchers.IO) {
        if (!file.exists() || file.length() == 0L) {
            Log.e(TAG, "Cannot save invalid file to MediaStore: ${file.name}")
            return@withContext null
        }

        val resolver = context.contentResolver
        val contentValues = ContentValues().apply {
            put(MediaStore.Video.Media.DISPLAY_NAME, file.name)
            put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
            put(MediaStore.Video.Media.DATE_ADDED, System.currentTimeMillis() / 1000)
            put(MediaStore.Video.Media.DATE_TAKEN, System.currentTimeMillis())
            put(MediaStore.Video.Media.DURATION, durationMs)

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                put(MediaStore.Video.Media.RELATIVE_PATH, "${Environment.DIRECTORY_MOVIES}/$ALBUM_NAME")
                put(MediaStore.Video.Media.IS_PENDING, 1)
            }
        }

        val uri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, contentValues)
        if (uri == null) {
            Log.e(TAG, "Failed to insert MediaStore record for ${file.name}")
            return@withContext null
        }

        try {
            resolver.openOutputStream(uri)?.use { out ->
                file.inputStream().use { input ->
                    input.copyTo(out)
                }
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                contentValues.clear()
                contentValues.put(MediaStore.Video.Media.IS_PENDING, 0)
                resolver.update(uri, contentValues, null, null)
            }

            Log.i(TAG, "Saved ${file.name} to MediaStore: $uri")
            return@withContext uri
        } catch (e: Exception) {
            Log.e(TAG, "Failed copying to MediaStore URI: ${e.message}", e)
            resolver.delete(uri, null, null)
            return@withContext null
        }
    }

    suspend fun loadDualRecordings(): List<DualRecordingGroup> = withContext(Dispatchers.IO) {
        val resolver = context.contentResolver
        val projection = arrayOf(
            MediaStore.Video.Media._ID,
            MediaStore.Video.Media.DISPLAY_NAME,
            MediaStore.Video.Media.DURATION,
            MediaStore.Video.Media.SIZE,
            MediaStore.Video.Media.WIDTH,
            MediaStore.Video.Media.HEIGHT,
            MediaStore.Video.Media.DATE_ADDED
        )

        val selection = "${MediaStore.Video.Media.DISPLAY_NAME} LIKE ?"
        val selectionArgs = arrayOf("DuoCapture_%")
        val sortOrder = "${MediaStore.Video.Media.DATE_ADDED} DESC"

        val fileList = mutableListOf<VideoFileInfo>()

        resolver.query(
            MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
            projection,
            selection,
            selectionArgs,
            sortOrder
        )?.use { cursor ->
            val idCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media._ID)
            val nameCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.DISPLAY_NAME)
            val durCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.DURATION)
            val sizeCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.SIZE)
            val wCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.WIDTH)
            val hCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.HEIGHT)

            while (cursor.moveToNext()) {
                val id = cursor.getLong(idCol)
                val name = cursor.getString(nameCol)
                val dur = cursor.getLong(durCol)
                val size = cursor.getLong(sizeCol)
                val w = cursor.getInt(wCol)
                val h = cursor.getInt(hCol)
                val isVert = name.contains("VERTICAL", ignoreCase = true)
                val uri = Uri.withAppendedPath(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, id.toString())

                fileList.add(
                    VideoFileInfo(
                        uri = uri,
                        path = "",
                        filename = name,
                        width = w,
                        height = h,
                        durationMs = dur,
                        sizeBytes = size,
                        isVertical = isVert
                    )
                )
            }
        }

        // Group pairs by timestamp key: DuoCapture_YYYYMMDD_HHMMSS
        val groupedMap = mutableMapOf<String, Pair<VideoFileInfo?, VideoFileInfo?>>()
        for (item in fileList) {
            val key = item.filename.substringBeforeLast("_")
            val existing = groupedMap[key] ?: Pair(null, null)
            if (item.isVertical) {
                groupedMap[key] = Pair(item, existing.second)
            } else {
                groupedMap[key] = Pair(existing.first, item)
            }
        }

        val result = mutableListOf<DualRecordingGroup>()
        for ((key, pair) in groupedMap) {
            val rep = pair.first ?: pair.second ?: continue
            val dateStr = try {
                val rawDate = key.removePrefix("DuoCapture_")
                val parsed = dateFormat.parse(rawDate)
                if (parsed != null) displayFormat.format(parsed) else key
            } catch (e: Exception) {
                key
            }

            result.add(
                DualRecordingGroup(
                    id = key,
                    timestamp = System.currentTimeMillis(),
                    dateFormatted = dateStr,
                    durationMs = rep.durationMs,
                    verticalFile = pair.first,
                    horizontalFile = pair.second,
                    thumbnailUri = rep.uri
                )
            )
        }

        result
    }

    suspend fun deleteVideo(uri: Uri): Boolean = withContext(Dispatchers.IO) {
        try {
            val deleted = context.contentResolver.delete(uri, null, null)
            deleted > 0
        } catch (e: Exception) {
            Log.e(TAG, "Failed deleting video: ${e.message}")
            false
        }
    }

    fun createShareIntent(uris: List<Uri>): Intent {
        return Intent().apply {
            if (uris.size == 1) {
                action = Intent.ACTION_SEND
                putExtra(Intent.EXTRA_STREAM, uris[0])
                type = "video/mp4"
            } else {
                action = Intent.ACTION_SEND_MULTIPLE
                putParcelableArrayListExtra(Intent.EXTRA_STREAM, ArrayList(uris))
                type = "video/mp4"
            }
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
    }
}
