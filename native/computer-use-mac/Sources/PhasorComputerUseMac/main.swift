import AppKit
import ApplicationServices
import CoreGraphics
import Foundation

struct RequestMsg: Decodable {
    let id: String
    let op: String
    let params: [String: AnyCodable]?
}

struct AnyCodable: Codable {
    let value: Any

    init(_ value: Any) {
        self.value = value
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if let v = try? container.decode(Bool.self) {
            value = v
        } else if let v = try? container.decode(Int.self) {
            value = v
        } else if let v = try? container.decode(Double.self) {
            value = v
        } else if let v = try? container.decode(String.self) {
            value = v
        } else if let v = try? container.decode([AnyCodable].self) {
            value = v.map(\.value)
        } else if let v = try? container.decode([String: AnyCodable].self) {
            value = v.mapValues(\.value)
        } else {
            value = NSNull()
        }
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        switch value {
        case let v as Bool: try container.encode(v)
        case let v as Int: try container.encode(v)
        case let v as Double: try container.encode(v)
        case let v as String: try container.encode(v)
        case let v as [Any]: try container.encode(v.map(AnyCodable.init))
        case let v as [String: Any]: try container.encode(v.mapValues(AnyCodable.init))
        default: try container.encodeNil()
        }
    }
}

func checkPermissions() -> [String: Any] {
    let accessibility = AXIsProcessTrusted()
    let screenRecording = CGPreflightScreenCaptureAccess()
    return [
        "accessibilityGranted": accessibility,
        "screenRecordingGranted": screenRecording,
        "driver": "macos-swift"
    ]
}

func listWindows(includeMinimized: Bool) -> [[String: Any]] {
    let options: CGWindowListOption = includeMinimized
        ? [.excludeDesktopElements]
        : [.optionOnScreenOnly, .excludeDesktopElements]
    guard let list = CGWindowListCopyWindowInfo(options, kCGNullWindowID) as? [[String: Any]] else {
        return []
    }
    let frontPid = NSWorkspace.shared.frontmostApplication?.processIdentifier ?? -1
    var results: [[String: Any]] = []

    for win in list {
        let layer = win[kCGWindowLayer as String] as? Int ?? 0
        if layer != 0 { continue }
        let wid = win[kCGWindowNumber as String] as? Int ?? 0
        let pid = win[kCGWindowOwnerPID as String] as? Int32 ?? 0
        let owner = win[kCGWindowOwnerName as String] as? String ?? ""
        let name = win[kCGWindowName as String] as? String ?? ""
        let title = name.isEmpty ? owner : name
        if title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { continue }

        let boundsDict = win[kCGWindowBounds as String] as? [String: Any] ?? [:]
        let x = Int((boundsDict["X"] as? Double) ?? 0)
        let y = Int((boundsDict["Y"] as? Double) ?? 0)
        let w = Int((boundsDict["Width"] as? Double) ?? 0)
        let h = Int((boundsDict["Height"] as? Double) ?? 0)
        if w <= 2 || h <= 2 { continue }

        let onScreen = (win[kCGWindowIsOnscreen as String] as? Bool) ?? true
        results.append([
            "hwnd": wid,
            "pid": Int(pid),
            "processName": owner,
            "title": title,
            "bounds": ["x": x, "y": y, "width": w, "height": h],
            "isForeground": pid == frontPid,
            "isMinimized": !onScreen
        ])
    }
    return results
}

func pidForWindow(_ wid: Int) -> pid_t? {
    for win in listWindows(includeMinimized: true) {
        if (win["hwnd"] as? Int) == wid, let pid = win["pid"] as? Int {
            return pid_t(pid)
        }
    }
    return nil
}

func focusWindow(_ wid: Int) -> Bool {
    guard let pid = pidForWindow(wid),
          let app = NSRunningApplication(processIdentifier: pid) else {
        return false
    }
    return app.activate(options: [.activateIgnoringOtherApps])
}

func axString(_ el: AXUIElement, _ attr: CFString) -> String {
    var value: CFTypeRef?
    guard AXUIElementCopyAttributeValue(el, attr, &value) == .success, let v = value else {
        return ""
    }
    return (v as? String) ?? ""
}

func axBounds(_ el: AXUIElement) -> (Int, Int, Int, Int) {
    var posRef: CFTypeRef?
    var sizeRef: CFTypeRef?
    var pos = CGPoint.zero
    var size = CGSize.zero
    if AXUIElementCopyAttributeValue(el, kAXPositionAttribute as CFString, &posRef) == .success,
       let p = posRef, CFGetTypeID(p) == AXValueGetTypeID() {
        AXValueGetValue(p as! AXValue, .cgPoint, &pos)
    }
    if AXUIElementCopyAttributeValue(el, kAXSizeAttribute as CFString, &sizeRef) == .success,
       let s = sizeRef, CFGetTypeID(s) == AXValueGetTypeID() {
        AXValueGetValue(s as! AXValue, .cgSize, &size)
    }
    return (Int(pos.x), Int(pos.y), max(0, Int(size.width)), max(0, Int(size.height)))
}

func getUiTree(wid: Int, maxDepth: Int, maxNodes: Int) -> [String: Any] {
    guard AXIsProcessTrusted(), let pid = pidForWindow(wid) else {
        return [
            "hwnd": wid,
            "windowTitle": "",
            "nodeCount": 0,
            "treeText": "Accessibility permission required on macOS (System Settings -> Privacy & Security -> Accessibility).",
            "nodes": []
        ]
    }

    let appEl = AXUIElementCreateApplication(pid)
    var windowsRef: CFTypeRef?
    var root: AXUIElement = appEl
    if AXUIElementCopyAttributeValue(appEl, kAXWindowsAttribute as CFString, &windowsRef) == .success,
       let wins = windowsRef as? [AXUIElement], let first = wins.first {
        root = first
    }

    let windowTitle = axString(root, kAXTitleAttribute as CFString)
    var lines: [String] = []
    var nodes: [[String: Any]] = []
    var queue: [(AXUIElement, Int)] = [(root, 0)]
    let cappedDepth = max(1, min(12, maxDepth))
    let cappedNodes = max(10, min(1000, maxNodes))

    while !queue.isEmpty && nodes.count < cappedNodes {
        let (el, depth) = queue.removeFirst()
        let roleRaw = axString(el, kAXRoleAttribute as CFString)
        let role = roleRaw.hasPrefix("AX") ? String(roleRaw.dropFirst(2)) : (roleRaw.isEmpty ? "Control" : roleRaw)
        let title = axString(el, kAXTitleAttribute as CFString)
        let desc = axString(el, kAXDescriptionAttribute as CFString)
        let label = (title.isEmpty ? desc : title).replacingOccurrences(of: "\n", with: " ").trimmingCharacters(in: .whitespaces)
        let (x, y, w, h) = axBounds(el)
        let cx = x + w / 2
        let cy = y + h / 2
        let refId = "u\(nodes.count + 1)"
        let indent = String(repeating: "  ", count: depth)
        lines.append("\(indent)[\(refId)] \(role) \"\(label)\" (x=\(cx), y=\(cy), \(w)x\(h))")
        nodes.append([
            "ref": refId,
            "role": role,
            "name": label,
            "bounds": ["x": x, "y": y, "width": w, "height": h]
        ])

        if depth < cappedDepth {
            var childrenRef: CFTypeRef?
            if AXUIElementCopyAttributeValue(el, kAXChildrenAttribute as CFString, &childrenRef) == .success,
               let children = childrenRef as? [AXUIElement] {
                for child in children {
                    queue.append((child, depth + 1))
                }
            }
        }
    }

    return [
        "hwnd": wid,
        "windowTitle": windowTitle,
        "nodeCount": nodes.count,
        "treeText": lines.joined(separator: "\n"),
        "nodes": nodes
    ]
}

func invokeAtPoint(x: Int, y: Int) -> Bool {
    guard AXIsProcessTrusted() else { return false }
    let sysWide = AXUIElementCreateSystemWide()
    var el: AXUIElement?
    guard AXUIElementCopyElementAtPosition(sysWide, Float(x), Float(y), &el) == .success,
          let target = el else {
        return false
    }
    return AXUIElementPerformAction(target, kAXPressAction as CFString) == .success
}

func captureScreenshot(wid: Int?, region: [String: Any]?) -> [String: Any]? {
    let cgImage: CGImage?
    if let wid = wid {
        cgImage = CGWindowListCreateImage(
            .null,
            .optionIncludingWindow,
            CGWindowID(wid),
            [.boundsIgnoreFraming, .bestResolution]
        )
    } else if let r = region {
        let rect = CGRect(
            x: (r["x"] as? Double) ?? Double((r["x"] as? Int) ?? 0),
            y: (r["y"] as? Double) ?? Double((r["y"] as? Int) ?? 0),
            width: (r["width"] as? Double) ?? Double((r["width"] as? Int) ?? 1),
            height: (r["height"] as? Double) ?? Double((r["height"] as? Int) ?? 1)
        )
        cgImage = CGWindowListCreateImage(rect, .optionOnScreenOnly, kCGNullWindowID, [.bestResolution])
    } else {
        cgImage = CGWindowListCreateImage(.infinite, .optionOnScreenOnly, kCGNullWindowID, [.bestResolution])
    }

    guard let image = cgImage else { return nil }
    let rep = NSBitmapImageRep(cgImage: image)
    guard let pngData = rep.representation(using: .png, properties: [:]) else { return nil }
    return [
        "base64": pngData.base64EncodedString(),
        "width": image.width,
        "height": image.height,
        "scaleFactor": 1
    ]
}

func sendMouseClick(x: Int, y: Int, button: String, clickCount: Int) -> Bool {
    let pt = CGPoint(x: x, y: y)
    let (downType, upType, cgBtn): (CGEventType, CGEventType, CGMouseButton) = {
        switch button {
        case "right": return (.rightMouseDown, .rightMouseUp, .right)
        case "middle": return (.otherMouseDown, .otherMouseUp, .center)
        default: return (.leftMouseDown, .leftMouseUp, .left)
        }
    }()

    for idx in 1...max(1, min(3, clickCount)) {
        guard let down = CGEvent(mouseEventSource: nil, mouseType: downType, mouseCursorPosition: pt, mouseButton: cgBtn),
              let up = CGEvent(mouseEventSource: nil, mouseType: upType, mouseCursorPosition: pt, mouseButton: cgBtn) else {
            return false
        }
        down.setIntegerValueField(.mouseEventClickState, value: Int64(idx))
        up.setIntegerValueField(.mouseEventClickState, value: Int64(idx))
        down.post(tap: .cghidEventTap)
        up.post(tap: .cghidEventTap)
    }
    return true
}

func sendUnicodeText(_ text: String) -> Bool {
    let utf16 = Array(text.utf16)
    guard !utf16.isEmpty else { return true }
    guard let down = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: true),
          let up = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: false) else {
        return false
    }
    down.keyboardSetUnicodeString(stringLength: utf16.count, unicodeString: utf16)
    up.keyboardSetUnicodeString(stringLength: utf16.count, unicodeString: utf16)
    down.post(tap: .cghidEventTap)
    up.post(tap: .cghidEventTap)
    return true
}

func sendScroll(x: Int, y: Int, deltaY: Int) -> Bool {
    if let move = CGEvent(mouseEventSource: nil, mouseType: .mouseMoved, mouseCursorPosition: CGPoint(x: x, y: y), mouseButton: .left) {
        move.post(tap: .cghidEventTap)
    }
    guard let ev = CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 1, wheel1: Int32(deltaY), wheel2: 0, wheel3: 0) else {
        return false
    }
    ev.post(tap: .cghidEventTap)
    return true
}

func emitJson(_ obj: [String: Any]) {
    if let data = try? JSONSerialization.data(withJSONObject: obj),
       let text = String(data: data, encoding: .utf8) {
        FileHandle.standardOutput.write(Data((text + "\n").utf8))
    }
}

if CommandLine.arguments.contains("--check-permissions") {
    emitJson(checkPermissions())
    exit(0)
}

while let line = readLine() {
    let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
    if trimmed.isEmpty { continue }
    guard let data = trimmed.data(using: .utf8),
          let req = try? JSONDecoder().decode(RequestMsg.self, from: data) else {
        emitJson(["id": "", "ok": false, "error": "Invalid JSON request"])
        continue
    }

    let p = req.params?.mapValues(\.value) ?? [:]
    switch req.op {
    case "checkPermissions":
        emitJson(["id": req.id, "ok": true, "result": checkPermissions()])
    case "listWindows":
        let includeMin = (p["includeMinimized"] as? Bool) ?? false
        emitJson(["id": req.id, "ok": true, "result": listWindows(includeMinimized: includeMin)])
    case "focusWindow":
        let hwnd = (p["hwnd"] as? Int) ?? 0
        emitJson(["id": req.id, "ok": true, "result": focusWindow(hwnd)])
    case "getUiTree":
        let hwnd = (p["hwnd"] as? Int) ?? 0
        let maxDepth = (p["maxDepth"] as? Int) ?? 5
        let maxNodes = (p["maxNodes"] as? Int) ?? 250
        emitJson(["id": req.id, "ok": true, "result": getUiTree(wid: hwnd, maxDepth: maxDepth, maxNodes: maxNodes)])
    case "invokeAtPoint":
        let x = (p["x"] as? Int) ?? 0
        let y = (p["y"] as? Int) ?? 0
        emitJson(["id": req.id, "ok": true, "result": invokeAtPoint(x: x, y: y)])
    case "screenshot":
        let hwnd = p["hwnd"] as? Int
        let region = p["region"] as? [String: Any]
        if let shot = captureScreenshot(wid: hwnd, region: region) {
            emitJson(["id": req.id, "ok": true, "result": shot])
        } else {
            emitJson(["id": req.id, "ok": false, "error": "Screen capture failed (check Screen Recording permission)"])
        }
    case "click":
        let x = (p["x"] as? Int) ?? 0
        let y = (p["y"] as? Int) ?? 0
        let button = (p["button"] as? String) ?? "left"
        let count = (p["clickCount"] as? Int) ?? 1
        emitJson(["id": req.id, "ok": true, "result": sendMouseClick(x: x, y: y, button: button, clickCount: count)])
    case "type":
        let text = (p["text"] as? String) ?? ""
        emitJson(["id": req.id, "ok": true, "result": sendUnicodeText(text)])
    case "scroll":
        let x = (p["x"] as? Int) ?? 0
        let y = (p["y"] as? Int) ?? 0
        let deltaY = (p["deltaY"] as? Int) ?? 120
        emitJson(["id": req.id, "ok": true, "result": sendScroll(x: x, y: y, deltaY: deltaY)])
    default:
        emitJson(["id": req.id, "ok": false, "error": "Unsupported op: \(req.op)"])
    }
}
