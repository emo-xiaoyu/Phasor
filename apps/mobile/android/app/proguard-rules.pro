# Keep Kotlin & kotlinx.serialization metadata for daemon REST/WS JSON payloads
-keepattributes *Annotation*, Signature, InnerClasses, EnclosingMethod, RuntimeVisibleAnnotations, RuntimeInvisibleAnnotations
-keep class dev.phasor.mobile.model.** { *; }
-keepclassmembers class dev.phasor.mobile.model.** {
    *** Companion;
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class dev.phasor.mobile.model.**$$serializer { *; }
-dontwarn kotlinx.serialization.**

# Keep Android app components (Activity, Service, AppWidgetProvider)
-keep public class dev.phasor.mobile.MainActivity { *; }
-keep public class dev.phasor.mobile.service.PhasorMonitorService { *; }
-keep public class dev.phasor.mobile.widgets.PhasorStatusWidgetProvider { *; }

# Keep Tink / AndroidX Security Crypto classes used by EncryptedSharedPreferences
-keep class com.google.crypto.tink.** { *; }
-dontwarn com.google.crypto.tink.**

# Suppress optional JVM-only reflection warnings from OkHttp / Okio
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn javax.annotation.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**
