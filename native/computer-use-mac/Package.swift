// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "PhasorComputerUseMac",
    platforms: [.macOS(.v13)],
    products: [
        .executable(name: "phasor-computer-use-mac", targets: ["PhasorComputerUseMac"])
    ],
    targets: [
        .executableTarget(
            name: "PhasorComputerUseMac",
            path: "Sources/PhasorComputerUseMac"
        )
    ]
)
