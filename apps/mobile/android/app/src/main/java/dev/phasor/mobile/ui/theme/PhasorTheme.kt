package dev.phasor.mobile.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

object PhasorColors {
    var isDark by mutableStateOf(false)
        internal set

    val PorcelainCanvas: Color
        get() = if (isDark) Color(0xFF0B0F17) else Color(0xFFF6F8FC)
    val CardWhite: Color
        get() = if (isDark) Color(0xFF141B26) else Color(0xFFFFFFFF)
    val HairlineBorder: Color
        get() = if (isDark) Color(0xFF233044) else Color(0xFFE2E8F0)
    val InkPrimary: Color
        get() = if (isDark) Color(0xFFF1F5F9) else Color(0xFF111827)
    val InkSecondary: Color
        get() = if (isDark) Color(0xFF94A3B8) else Color(0xFF4B5563)
    val InkMuted: Color
        get() = if (isDark) Color(0xFF64748B) else Color(0xFF94A3B8)

    // Material 3 Expressive Tonal Surfaces
    val M3SurfaceContainer: Color
        get() = if (isDark) Color(0xFF1B2433) else Color(0xFFEDF2FA)
    val M3SurfaceContainerHigh: Color
        get() = if (isDark) Color(0xFF243044) else Color(0xFFE3EAF6)
    val M3Primary: Color
        get() = if (isDark) Color(0xFF60A5FA) else Color(0xFF0B57D0)
    val M3PrimaryContainer: Color
        get() = if (isDark) Color(0xFF1E3A5F) else Color(0xFFD3E3FD)
    val M3OnPrimaryContainer: Color
        get() = if (isDark) Color(0xFFDBEAFE) else Color(0xFF041E49)
    val M3SecondaryContainer: Color
        get() = if (isDark) Color(0xFF1D3557) else Color(0xFFC2E7FF)
    val M3OutlineSoft: Color
        get() = if (isDark) Color(0xFF273449) else Color(0xFFDCE3EE)

    val SkyAccent: Color
        get() = if (isDark) Color(0xFF38BDF8) else Color(0xFF0B57D0)
    val SkySoft: Color
        get() = if (isDark) Color(0xFF13283F) else Color(0xFFE8F0FE)
    val Emerald: Color
        get() = if (isDark) Color(0xFF34D399) else Color(0xFF137333)
    val EmeraldSoft: Color
        get() = if (isDark) Color(0xFF0F2E22) else Color(0xFFE6F4EA)
    val Amber: Color
        get() = if (isDark) Color(0xFFFBBF24) else Color(0xFFB06000)
    val AmberSoft: Color
        get() = if (isDark) Color(0xFF33250B) else Color(0xFFFEF7E0)
    val Rose: Color
        get() = if (isDark) Color(0xFFF87171) else Color(0xFFC5221F)
    val RoseSoft: Color
        get() = if (isDark) Color(0xFF361519) else Color(0xFFFCE8E6)
    val Violet: Color
        get() = if (isDark) Color(0xFFC084FC) else Color(0xFF7627BB)
    val VioletSoft: Color
        get() = if (isDark) Color(0xFF2A1740) else Color(0xFFF3E8FD)

    val DiffAddBg: Color
        get() = if (isDark) Color(0xFF0F2E22) else Color(0xFFE6F4EA)
    val DiffAddText: Color
        get() = if (isDark) Color(0xFF6EE7B7) else Color(0xFF137333)
    val DiffDelBg: Color
        get() = if (isDark) Color(0xFF361519) else Color(0xFFFCE8E6)
    val DiffDelText: Color
        get() = if (isDark) Color(0xFFFCA5A5) else Color(0xFFC5221F)
    val DiffHunkBg: Color
        get() = if (isDark) Color(0xFF162A45) else Color(0xFFE8F0FE)
    val DiffHunkText: Color
        get() = if (isDark) Color(0xFF93C5FD) else Color(0xFF0B57D0)
}

private val PhasorLightColors = lightColorScheme(
    primary = Color(0xFF0B57D0),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFD3E3FD),
    onPrimaryContainer = Color(0xFF041E49),
    secondary = Color(0xFF111827),
    onSecondary = Color.White,
    secondaryContainer = Color(0xFFC2E7FF),
    onSecondaryContainer = Color(0xFF041E49),
    background = Color(0xFFF6F8FC),
    onBackground = Color(0xFF111827),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF111827),
    surfaceVariant = Color(0xFFEDF2FA),
    onSurfaceVariant = Color(0xFF4B5563),
    outline = Color(0xFFDCE3EE),
    outlineVariant = Color(0xFFE2E8F0),
    error = Color(0xFFC5221F),
    onError = Color.White
)

private val PhasorDarkColors = darkColorScheme(
    primary = Color(0xFF60A5FA),
    onPrimary = Color(0xFF041E49),
    primaryContainer = Color(0xFF1E3A5F),
    onPrimaryContainer = Color(0xFFDBEAFE),
    secondary = Color(0xFFE2E8F0),
    onSecondary = Color(0xFF0F172A),
    secondaryContainer = Color(0xFF1D3557),
    onSecondaryContainer = Color(0xFFDBEAFE),
    background = Color(0xFF0B0F17),
    onBackground = Color(0xFFF1F5F9),
    surface = Color(0xFF141B26),
    onSurface = Color(0xFFF1F5F9),
    surfaceVariant = Color(0xFF1B2433),
    onSurfaceVariant = Color(0xFF94A3B8),
    outline = Color(0xFF273449),
    outlineVariant = Color(0xFF233044),
    error = Color(0xFFF87171),
    onError = Color(0xFF450A0A)
)

@Composable
private fun buildPhasorTypography(inkPrimary: Color, inkSecondary: Color) = Typography(
    titleLarge = TextStyle(
        fontWeight = FontWeight.Bold,
        fontSize = 22.sp,
        lineHeight = 28.sp,
        letterSpacing = (-0.2).sp,
        color = inkPrimary
    ),
    titleMedium = TextStyle(
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.5.sp,
        lineHeight = 21.sp,
        color = inkPrimary
    ),
    bodyMedium = TextStyle(
        fontSize = 14.5.sp,
        lineHeight = 21.sp,
        color = inkPrimary
    ),
    bodySmall = TextStyle(
        fontSize = 12.5.sp,
        lineHeight = 17.5.sp,
        color = inkSecondary
    ),
    labelMedium = TextStyle(
        fontWeight = FontWeight.SemiBold,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        color = inkPrimary
    ),
    labelSmall = TextStyle(
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 14.sp
    )
)

@Composable
fun PhasorTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit
) {
    PhasorColors.isDark = darkTheme
    SideEffect {
        PhasorColors.isDark = darkTheme
    }
    MaterialTheme(
        colorScheme = if (darkTheme) PhasorDarkColors else PhasorLightColors,
        typography = buildPhasorTypography(
            inkPrimary = PhasorColors.InkPrimary,
            inkSecondary = PhasorColors.InkSecondary
        ),
        content = content
    )
}
