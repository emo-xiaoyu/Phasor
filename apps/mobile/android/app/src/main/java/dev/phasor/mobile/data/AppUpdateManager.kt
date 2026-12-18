package dev.phasor.mobile.data

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.util.concurrent.TimeUnit

data class AppUpdateInfo(
    val version: String,
    val tagName: String,
    val releaseUrl: String,
    val apkDownloadUrl: String?,
    val apkSizeBytes: Long,
    val releaseNotes: String
)

enum class ApkInstallOutcome {
    LAUNCHED,
    NEEDS_UNKNOWN_SOURCES_PERMISSION
}

@Serializable
private data class GitHubReleaseAsset(
    val name: String = "",
    @SerialName("browser_download_url")
    val browserDownloadUrl: String = "",
    val size: Long = 0L
)

@Serializable
private data class GitHubReleaseResponse(
    @SerialName("tag_name")
    val tagName: String = "",
    @SerialName("html_url")
    val htmlUrl: String = "",
    val body: String = "",
    val draft: Boolean = false,
    val prerelease: Boolean = false,
    val assets: List<GitHubReleaseAsset> = emptyList()
)

object AppVersionComparator {
    fun normalize(raw: String): String =
        raw.trim().removePrefix("v").removePrefix("V").substringBefore('-').substringBefore('+')

    fun isNewerVersion(candidate: String, current: String): Boolean {
        val cParts = normalize(candidate).split('.').map { it.toIntOrNull() ?: 0 }
        val curParts = normalize(current).split('.').map { it.toIntOrNull() ?: 0 }
        val maxLen = maxOf(cParts.size, curParts.size, 3)
        for (i in 0 until maxLen) {
            val a = cParts.getOrElse(i) { 0 }
            val b = curParts.getOrElse(i) { 0 }
            if (a != b) return a > b
        }
        return false
    }

    fun pickAndroidApkUrl(assets: List<Pair<String, String>>): String? {
        val exact = assets.firstOrNull { (name, _) ->
            name.lowercase().endsWith("-android.apk")
        }
        if (exact != null) return exact.second
        return assets.firstOrNull { (name, _) ->
            name.lowercase().endsWith(".apk")
        }?.second
    }
}

class AppUpdateManager(
    private val httpClient: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .followRedirects(true)
        .build()
) {
    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
    }

    companion object {
        const val LATEST_RELEASE_API = "https://api.github.com/repos/emo-xiaoyu/Phasor/releases/latest"
        const val RELEASES_PAGE_URL = "https://github.com/emo-xiaoyu/Phasor/releases"
    }

    suspend fun checkLatestRelease(currentVersion: String): AppUpdateInfo? = withContext(Dispatchers.IO) {
        val req = Request.Builder()
            .url(LATEST_RELEASE_API)
            .header("Accept", "application/vnd.github+json")
            .header("User-Agent", "Phasor-Android/$currentVersion")
            .get()
            .build()

        httpClient.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) {
                throw IOException("检查更新失败 (HTTP ${resp.code})")
            }
            val raw = resp.body?.string().orEmpty()
            val release = json.decodeFromString<GitHubReleaseResponse>(raw)
            if (release.draft || release.prerelease || release.tagName.isBlank()) {
                return@withContext null
            }
            val normalizedVersion = AppVersionComparator.normalize(release.tagName)
            if (!AppVersionComparator.isNewerVersion(normalizedVersion, currentVersion)) {
                return@withContext null
            }

            val apkAsset = release.assets.firstOrNull {
                it.name.lowercase().endsWith("-android.apk")
            } ?: release.assets.firstOrNull {
                it.name.lowercase().endsWith(".apk")
            }

            AppUpdateInfo(
                version = normalizedVersion,
                tagName = release.tagName,
                releaseUrl = release.htmlUrl.ifBlank { RELEASES_PAGE_URL },
                apkDownloadUrl = apkAsset?.browserDownloadUrl?.takeIf { it.isNotBlank() },
                apkSizeBytes = apkAsset?.size ?: 0L,
                releaseNotes = extractBriefNotes(release.body)
            )
        }
    }

    suspend fun downloadApk(
        context: Context,
        info: AppUpdateInfo,
        onProgress: (Float) -> Unit
    ): File = withContext(Dispatchers.IO) {
        val url = info.apkDownloadUrl ?: throw IOException("该版本暂未提供 Android APK 下载链接")
        val updatesDir = File(context.cacheDir, "updates").apply { mkdirs() }
        // Clean older cached APKs before downloading
        updatesDir.listFiles()?.forEach { file ->
            if (file.name.endsWith(".apk") && !file.name.contains(info.version)) {
                file.delete()
            }
        }
        val target = File(updatesDir, "Phasor-${info.version}-android.apk")
        val temp = File(updatesDir, "Phasor-${info.version}-android.apk.part")

        val req = Request.Builder()
            .url(url)
            .header("User-Agent", "Phasor-Android-Updater")
            .get()
            .build()

        httpClient.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) {
                throw IOException("下载更新失败 (HTTP ${resp.code})")
            }
            val body = resp.body ?: throw IOException("响应体为空")
            val total = body.contentLength().takeIf { it > 0L } ?: info.apkSizeBytes
            var downloaded = 0L

            body.byteStream().use { input ->
                FileOutputStream(temp).use { output ->
                    val buffer = ByteArray(16 * 1024)
                    while (true) {
                        val read = input.read(buffer)
                        if (read < 0) break
                        output.write(buffer, 0, read)
                        downloaded += read
                        if (total > 0L) {
                            onProgress((downloaded.toFloat() / total.toFloat()).coerceIn(0f, 1f))
                        }
                    }
                    output.flush()
                }
            }
        }

        if (target.exists()) target.delete()
        if (!temp.renameTo(target)) {
            temp.copyTo(target, overwrite = true)
            temp.delete()
        }
        onProgress(1f)
        target
    }

    fun installApk(context: Context, apkFile: File): ApkInstallOutcome {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            !context.packageManager.canRequestPackageInstalls()
        ) {
            val settingsIntent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}")
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(settingsIntent)
            return ApkInstallOutcome.NEEDS_UNKNOWN_SOURCES_PERMISSION
        }

        val apkUri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            apkFile
        )
        val installIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(apkUri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(installIntent)
        return ApkInstallOutcome.LAUNCHED
    }

    private fun extractBriefNotes(body: String): String {
        val clean = body.trim()
        if (clean.isEmpty()) return "包含新特性、性能优化与问题修复。"
        val zhSection = clean.substringAfter("## 中文发布说明", "").trim()
        val source = if (zhSection.isNotEmpty()) zhSection else clean
        return source
            .lineSequence()
            .filter { it.isNotBlank() && !it.startsWith("|") && !it.startsWith(">") }
            .take(8)
            .joinToString("\n")
            .take(420)
    }
}
