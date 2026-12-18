package dev.phasor.mobile.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

object PhasorColors {
    val PorcelainCanvas = Color(0xFFF6F8FC)
    val CardWhite = Color(0xFFFFFFFF)
    val HairlineBorder = Color(0xFFE2E8F0)
    val InkPrimary = Color(0xFF111827)
    val InkSecondary = Color(0xFF4B5563)
    val InkMuted = Color(0xFF94A3B8)

    // Material 3 Expressive Tonal Surfaces
    val M3SurfaceContainer = Color(0xFFEDF2FA)
    val M3SurfaceContainerHigh = Color(0xFFE3EAF6)
    val M3Primary = Color(0xFF0B57D0)
    val M3PrimaryContainer = Color(0xFFD3E3FD)
    val M3OnPrimaryContainer = Color(0xFF041E49)
    val M3SecondaryContainer = Color(0xFFC2E7FF)
    val M3OutlineSoft = Color(0xFFDCE3EE)

    val SkyAccent = Color(0xFF0B57D0)
    val SkySoft = Color(0xFFE8F0FE)
    val Emerald = Color(0xFF137333)
    val EmeraldSoft = Color(0xFFE6F4EA)
    val Amber = Color(0xFFB06000)
    val AmberSoft = Color(0xFFFEF7E0)
    val Rose = Color(0xFFC5221F)
    val RoseSoft = Color(0xFFFCE8E6)
    val Violet = Color(0xFF7627BB)
    val VioletSoft = Color(0xFFF3E8FD)

    val DiffAddBg = Color(0xFFE6F4EA)
    val DiffAddText = Color(0xFF137333)
    val DiffDelBg = Color(0xFFFCE8E6)
    val DiffDelText = Color(0xFFC5221F)
    val DiffHunkBg = Color(0xFFE8F0FE)
    val DiffHunkText = Color(0xFF0B57D0)
}

private val PhasorLightColors = lightColorScheme(
    primary = PhasorColors.M3Primary,
    onPrimary = Color.White,
    primaryContainer = PhasorColors.M3PrimaryContainer,
    onPrimaryContainer = PhasorColors.M3OnPrimaryContainer,
    secondary = PhasorColors.InkPrimary,
    onSecondary = Color.White,
    secondaryContainer = PhasorColors.M3SecondaryContainer,
    onSecondaryContainer = PhasorColors.M3OnPrimaryContainer,
    background = PhasorColors.PorcelainCanvas,
    onBackground = PhasorColors.InkPrimary,
    surface = PhasorColors.CardWhite,
    onSurface = PhasorColors.InkPrimary,
    surfaceVariant = PhasorColors.M3SurfaceContainer,
    onSurfaceVariant = PhasorColors.InkSecondary,
    outline = PhasorColors.M3OutlineSoft,
    outlineVariant = PhasorColors.HairlineBorder,
    error = PhasorColors.Rose,
    onError = Color.White
)

private val PhasorTypography = Typography(
    titleLarge = TextStyle(
        fontWeight = FontWeight.Bold,
        fontSize = 22.sp,
        lineHeight = 28.sp,
        letterSpacing = (-0.2).sp,
        color = PhasorColors.InkPrimary
    ),
    titleMedium = TextStyle(
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.5.sp,
        lineHeight = 21.sp,
        color = PhasorColors.InkPrimary
    ),
    bodyMedium = TextStyle(
        fontSize = 14.5.sp,
        lineHeight = 21.sp,
        color = PhasorColors.InkPrimary
    ),
    bodySmall = TextStyle(
        fontSize = 12.5.sp,
        lineHeight = 17.5.sp,
        color = PhasorColors.InkSecondary
    ),
    labelMedium = TextStyle(
        fontWeight = FontWeight.SemiBold,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        color = PhasorColors.InkPrimary
    ),
    labelSmall = TextStyle(
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.Medium,
        fontSize = 11.sp,
        lineHeight = 14.sp
    )
)

@Composable
fun PhasorTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = PhasorLightColors,
        typography = PhasorTypography,
        content = content
    )
}
