import SwiftUI
import UIKit

enum PhasorPorcelain {
    private static func dynamic(light: UIColor, dark: UIColor) -> Color {
        Color(UIColor { traits in
            traits.userInterfaceStyle == .dark ? dark : light
        })
    }

    static let canvas = dynamic(
        light: UIColor(red: 0.961, green: 0.965, blue: 0.973, alpha: 1.0), // #F5F6F8
        dark: UIColor(red: 0.043, green: 0.059, blue: 0.090, alpha: 1.0)   // #0B0F17
    )

    static let card = dynamic(
        light: .white,
        dark: UIColor(red: 0.078, green: 0.106, blue: 0.149, alpha: 1.0)   // #141B26
    )

    static let surfaceMuted = dynamic(
        light: UIColor(red: 0.945, green: 0.957, blue: 0.976, alpha: 1.0), // #F1F4F9
        dark: UIColor(red: 0.106, green: 0.141, blue: 0.200, alpha: 1.0)   // #1B2433
    )

    static let hairline = dynamic(
        light: UIColor(red: 0.886, green: 0.910, blue: 0.941, alpha: 1.0), // #E2E8F0
        dark: UIColor(red: 0.153, green: 0.204, blue: 0.286, alpha: 1.0)   // #273449
    )

    static let glassStroke = dynamic(
        light: UIColor.white.withAlphaComponent(0.75),
        dark: UIColor.white.withAlphaComponent(0.14)
    )

    static let inkPrimary = dynamic(
        light: UIColor(red: 0.067, green: 0.094, blue: 0.153, alpha: 1.0), // #111827
        dark: UIColor(red: 0.945, green: 0.961, blue: 0.976, alpha: 1.0)   // #F1F5F9
    )

    static let inkSecondary = dynamic(
        light: UIColor(red: 0.294, green: 0.333, blue: 0.388, alpha: 1.0), // #4B5563
        dark: UIColor(red: 0.580, green: 0.639, blue: 0.722, alpha: 1.0)   // #94A3B8
    )

    static let inkMuted = dynamic(
        light: UIColor(red: 0.580, green: 0.639, blue: 0.722, alpha: 1.0), // #94A3B8
        dark: UIColor(red: 0.392, green: 0.455, blue: 0.545, alpha: 1.0)   // #64748B
    )

    // Apple HIG Accent Palette
    static let appleBlue = dynamic(
        light: UIColor(red: 0.000, green: 0.478, blue: 1.000, alpha: 1.0), // #007AFF
        dark: UIColor(red: 0.376, green: 0.647, blue: 0.980, alpha: 1.0)   // #60A5FA
    )

    static let appleBlueSoft = dynamic(
        light: UIColor(red: 0.918, green: 0.957, blue: 1.000, alpha: 1.0),
        dark: UIColor(red: 0.118, green: 0.227, blue: 0.373, alpha: 1.0)
    )

    static let applePurple = dynamic(
        light: UIColor(red: 0.686, green: 0.322, blue: 0.871, alpha: 1.0), // #AF52DE
        dark: UIColor(red: 0.753, green: 0.518, blue: 0.988, alpha: 1.0)
    )

    static let applePurpleSoft = dynamic(
        light: UIColor(red: 0.965, green: 0.929, blue: 0.992, alpha: 1.0),
        dark: UIColor(red: 0.165, green: 0.090, blue: 0.251, alpha: 1.0)
    )

    static let sky = appleBlue
    static let skySoft = appleBlueSoft

    static let emerald = dynamic(
        light: UIColor(red: 0.020, green: 0.588, blue: 0.412, alpha: 1.0), // #059669
        dark: UIColor(red: 0.204, green: 0.827, blue: 0.600, alpha: 1.0)
    )

    static let emeraldSoft = dynamic(
        light: UIColor(red: 0.925, green: 0.992, blue: 0.961, alpha: 1.0),
        dark: UIColor(red: 0.059, green: 0.180, blue: 0.133, alpha: 1.0)
    )

    static let amber = dynamic(
        light: UIColor(red: 0.851, green: 0.467, blue: 0.024, alpha: 1.0), // #D97706
        dark: UIColor(red: 0.984, green: 0.749, blue: 0.141, alpha: 1.0)
    )

    static let amberSoft = dynamic(
        light: UIColor(red: 1.000, green: 0.980, blue: 0.918, alpha: 1.0),
        dark: UIColor(red: 0.200, green: 0.145, blue: 0.043, alpha: 1.0)
    )

    static let rose = dynamic(
        light: UIColor(red: 0.882, green: 0.114, blue: 0.282, alpha: 1.0), // #E11D48
        dark: UIColor(red: 0.973, green: 0.443, blue: 0.443, alpha: 1.0)
    )

    static let roseSoft = dynamic(
        light: UIColor(red: 1.000, green: 0.945, blue: 0.949, alpha: 1.0),
        dark: UIColor(red: 0.212, green: 0.082, blue: 0.098, alpha: 1.0)
    )
}
