use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::VecDeque;
use std::env;
use std::io::{self, BufRead, Write};
use std::mem::size_of;
use std::path::Path;
use windows::core::{BSTR, Interface, PWSTR};
use windows::Win32::Foundation::{BOOL, CloseHandle, HANDLE, HWND, LPARAM, POINT, RECT};
use windows::Win32::Graphics::Gdi::{
    BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC, GetDIBits,
    ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HDC, SRCCOPY,
};
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED,
};
use windows::Win32::System::DataExchange::{
    CloseClipboard, EmptyClipboard, GetClipboardData, OpenClipboard, SetClipboardData,
};
use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
    PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::Accessibility::{
    CUIAutomation, IUIAutomation, IUIAutomationElement, IUIAutomationInvokePattern,
    IUIAutomationSelectionItemPattern, IUIAutomationTogglePattern, IUIAutomationTreeWalker,
    IUIAutomationValuePattern, UIA_InvokePatternId, UIA_SelectionItemPatternId,
    UIA_TogglePatternId, UIA_ValuePatternId,
};
use windows::Win32::UI::HiDpi::{
    SetProcessDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, INPUT_MOUSE, KEYBDINPUT, KEYEVENTF_KEYUP,
    KEYEVENTF_UNICODE, MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP, MOUSEEVENTF_MIDDLEDOWN,
    MOUSEEVENTF_MIDDLEUP, MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP, MOUSEEVENTF_WHEEL,
    MOUSEINPUT, VIRTUAL_KEY, VK_BACK, VK_CONTROL, VK_DELETE, VK_DOWN, VK_END, VK_ESCAPE, VK_HOME,
    VK_LEFT, VK_LWIN, VK_MENU, VK_NEXT, VK_PRIOR, VK_RETURN, VK_RIGHT, VK_SHIFT, VK_SPACE, VK_TAB,
    VK_UP,
};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetForegroundWindow, GetSystemMetrics, GetWindowRect, GetWindowTextLengthW,
    GetWindowTextW, GetWindowThreadProcessId, IsIconic, IsWindowVisible,
    SetCursorPos, SetForegroundWindow, SetProcessDPIAware, ShowWindow,
    SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN, SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN, SW_RESTORE,
};

#[link(name = "user32")]
extern "system" {
    fn PrintWindow(hwnd: HWND, hdc_blt: HDC, n_flags: u32) -> BOOL;
}

#[derive(Deserialize)]
struct RequestMsg {
    id: String,
    op: String,
    #[serde(default)]
    params: Value,
}

#[derive(Serialize)]
struct Bounds {
    x: i32,
    y: i32,
    width: i32,
    height: i32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WindowInfo {
    hwnd: isize,
    pid: u32,
    process_name: String,
    title: String,
    bounds: Bounds,
    is_foreground: bool,
    is_minimized: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct UiNodeInfo {
    #[serde(rename = "ref")]
    ref_id: String,
    role: String,
    name: String,
    bounds: Bounds,
}

fn process_name_from_pid(pid: u32) -> String {
    unsafe {
        let Ok(handle) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) else {
            return String::new();
        };
        let mut buf = vec![0u16; 512];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(
            handle,
            PROCESS_NAME_WIN32,
            PWSTR(buf.as_mut_ptr()),
            &mut len,
        )
        .is_ok();
        let _ = CloseHandle(handle);
        if !ok || len == 0 {
            return String::new();
        }
        let full = String::from_utf16_lossy(&buf[..len as usize]);
        Path::new(&full)
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_default()
    }
}

fn get_window_title(hwnd: HWND) -> String {
    unsafe {
        let len = GetWindowTextLengthW(hwnd);
        if len <= 0 {
            return String::new();
        }
        let mut buf = vec![0u16; (len as usize) + 1];
        let copied = GetWindowTextW(hwnd, &mut buf);
        if copied <= 0 {
            return String::new();
        }
        String::from_utf16_lossy(&buf[..copied as usize])
    }
}

struct EnumState {
    include_minimized: bool,
    fg_hwnd: isize,
    items: Vec<WindowInfo>,
}

unsafe extern "system" fn enum_windows_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let state = &mut *(lparam.0 as *mut EnumState);
    if !IsWindowVisible(hwnd).as_bool() {
        return BOOL(1);
    }
    let minimized = IsIconic(hwnd).as_bool();
    if minimized && !state.include_minimized {
        return BOOL(1);
    }
    let title = get_window_title(hwnd);
    if title.trim().is_empty() {
        return BOOL(1);
    }
    let mut rect = RECT::default();
    if GetWindowRect(hwnd, &mut rect).is_err() {
        return BOOL(1);
    }
    let width = rect.right - rect.left;
    let height = rect.bottom - rect.top;
    if !minimized && (width <= 2 || height <= 2) {
        return BOOL(1);
    }
    let mut pid: u32 = 0;
    GetWindowThreadProcessId(hwnd, Some(&mut pid));
    let process_name = process_name_from_pid(pid);
    let hwnd_val = hwnd.0 as isize;

    state.items.push(WindowInfo {
        hwnd: hwnd_val,
        pid,
        process_name,
        title,
        bounds: Bounds {
            x: rect.left,
            y: rect.top,
            width,
            height,
        },
        is_foreground: hwnd_val == state.fg_hwnd,
        is_minimized: minimized,
    });
    BOOL(1)
}

fn list_windows(include_minimized: bool) -> Vec<WindowInfo> {
    unsafe {
        let fg = GetForegroundWindow().0 as isize;
        let mut state = EnumState {
            include_minimized,
            fg_hwnd: fg,
            items: Vec::new(),
        };
        let _ = EnumWindows(
            Some(enum_windows_cb),
            LPARAM((&mut state as *mut EnumState) as isize),
        );
        state.items
    }
}

fn focus_window(hwnd_val: isize) -> bool {
    unsafe {
        let hwnd = HWND(hwnd_val);
        if IsIconic(hwnd).as_bool() {
            let _ = ShowWindow(hwnd, SW_RESTORE);
        }
        SetForegroundWindow(hwnd).as_bool()
    }
}

fn create_uia() -> Result<IUIAutomation, String> {
    unsafe {
        CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER)
            .map_err(|e| format!("Failed to create CUIAutomation: {e}"))
    }
}

fn control_type_label(id: u32) -> &'static str {
    match id {
        50000 => "Button",
        50001 => "Calendar",
        50002 => "CheckBox",
        50003 => "ComboBox",
        50004 => "Edit",
        50005 => "Hyperlink",
        50006 => "Image",
        50007 => "ListItem",
        50008 => "List",
        50009 => "Menu",
        50010 => "MenuBar",
        50011 => "MenuItem",
        50012 => "ProgressBar",
        50013 => "RadioButton",
        50014 => "ScrollBar",
        50015 => "Slider",
        50016 => "Spinner",
        50017 => "StatusBar",
        50018 => "Tab",
        50019 => "TabItem",
        50020 => "Text",
        50021 => "ToolBar",
        50022 => "ToolTip",
        50023 => "Tree",
        50024 => "TreeItem",
        50025 => "Custom",
        50026 => "Group",
        50027 => "Thumb",
        50028 => "DataGrid",
        50029 => "DataItem",
        50030 => "Document",
        50031 => "SplitButton",
        50032 => "Window",
        50033 => "Pane",
        50034 => "Header",
        50035 => "HeaderItem",
        50036 => "Table",
        50037 => "TitleBar",
        50038 => "Separator",
        _ => "Control",
    }
}

fn get_ui_tree(hwnd_val: isize, max_depth: usize, max_nodes: usize) -> Result<Value, String> {
    let uia = create_uia()?;
    unsafe {
        let hwnd = HWND(hwnd_val);
        let root: IUIAutomationElement = uia
            .ElementFromHandle(hwnd)
            .map_err(|e| format!("ElementFromHandle failed: {e}"))?;
        let walker: IUIAutomationTreeWalker = uia
            .ControlViewWalker()
            .map_err(|e| format!("ControlViewWalker failed: {e}"))?;

        let window_title = root
            .CurrentName()
            .map(|b| b.to_string())
            .unwrap_or_else(|_| get_window_title(hwnd));

        let mut lines: Vec<String> = Vec::new();
        let mut nodes: Vec<UiNodeInfo> = Vec::new();
        let mut queue: VecDeque<(IUIAutomationElement, usize)> = VecDeque::new();
        queue.push_back((root, 0));

        let capped_nodes = max_nodes.clamp(10, 1000);
        let capped_depth = max_depth.clamp(1, 12);

        while let Some((el, depth)) = queue.pop_front() {
            if nodes.len() >= capped_nodes {
                break;
            }
            let ct = el.CurrentControlType().map(|c| c.0 as u32).unwrap_or(50025);
            let role = control_type_label(ct).to_string();
            let raw_name = el.CurrentName().map(|b| b.to_string()).unwrap_or_default();
            let clean_name = raw_name.replace(['\r', '\n'], " ").trim().to_string();
            let rect = el.CurrentBoundingRectangle().unwrap_or_default();
            let width = (rect.right - rect.left).max(0);
            let height = (rect.bottom - rect.top).max(0);

            let ref_id = format!("u{}", nodes.len() + 1);
            let indent = "  ".repeat(depth);
            let cx = rect.left + width / 2;
            let cy = rect.top + height / 2;
            lines.push(format!(
                "{indent}[{ref_id}] {role} \"{clean_name}\" (x={cx}, y={cy}, {width}x{height})"
            ));
            nodes.push(UiNodeInfo {
                ref_id,
                role,
                name: clean_name,
                bounds: Bounds {
                    x: rect.left,
                    y: rect.top,
                    width,
                    height,
                },
            });

            if depth < capped_depth {
                if let Ok(mut child) = walker.GetFirstChildElement(&el) {
                    loop {
                        queue.push_back((child.clone(), depth + 1));
                        match walker.GetNextSiblingElement(&child) {
                            Ok(next) => child = next,
                            Err(_) => break,
                        }
                    }
                }
            }
        }

        Ok(json!({
            "hwnd": hwnd_val,
            "windowTitle": window_title,
            "nodeCount": nodes.len(),
            "treeText": lines.join("\n"),
            "nodes": nodes
        }))
    }
}

fn invoke_at_point(x: i32, y: i32) -> Result<bool, String> {
    let uia = create_uia()?;
    unsafe {
        let el = uia
            .ElementFromPoint(POINT { x, y })
            .map_err(|e| format!("ElementFromPoint failed: {e}"))?;
        if let Ok(pattern_unk) = el.GetCurrentPattern(UIA_InvokePatternId) {
            if let Ok(invoke) = pattern_unk.cast::<IUIAutomationInvokePattern>() {
                if invoke.Invoke().is_ok() {
                    return Ok(true);
                }
            }
        }
        if let Ok(pattern_unk) = el.GetCurrentPattern(UIA_TogglePatternId) {
            if let Ok(toggle) = pattern_unk.cast::<IUIAutomationTogglePattern>() {
                if toggle.Toggle().is_ok() {
                    return Ok(true);
                }
            }
        }
        if let Ok(pattern_unk) = el.GetCurrentPattern(UIA_SelectionItemPatternId) {
            if let Ok(sel) = pattern_unk.cast::<IUIAutomationSelectionItemPattern>() {
                if sel.Select().is_ok() {
                    return Ok(true);
                }
            }
        }
        Ok(false)
    }
}

fn set_value_at_point(x: i32, y: i32, value: &str) -> Result<bool, String> {
    let uia = create_uia()?;
    unsafe {
        let el = uia
            .ElementFromPoint(POINT { x, y })
            .map_err(|e| format!("ElementFromPoint failed: {e}"))?;
        let pattern_unk = el
            .GetCurrentPattern(UIA_ValuePatternId)
            .map_err(|_| "No ValuePattern".to_string())?;
        let val_pat: IUIAutomationValuePattern = pattern_unk
            .cast()
            .map_err(|_| "Cast ValuePattern failed".to_string())?;
        if val_pat.CurrentIsReadOnly().map(|b| b.as_bool()).unwrap_or(false) {
            return Ok(false);
        }
        let bstr = BSTR::from(value);
        val_pat
            .SetValue(&bstr)
            .map_err(|e| format!("SetValue failed: {e}"))?;
        Ok(true)
    }
}

const CF_UNICODETEXT: u32 = 13;

fn clipboard_get() -> Result<String, String> {
    unsafe {
        OpenClipboard(HWND(0)).map_err(|e| format!("OpenClipboard failed: {e}"))?;
        let result = (|| {
            let handle = GetClipboardData(CF_UNICODETEXT)
                .map_err(|_| "Clipboard does not contain text".to_string())?;
            let ptr = GlobalLock(windows::Win32::Foundation::HGLOBAL(handle.0 as *mut _)) as *const u16;
            if ptr.is_null() {
                return Ok(String::new());
            }
            let mut len = 0usize;
            while *ptr.add(len) != 0 && len < 262_144 {
                len += 1;
            }
            let slice = std::slice::from_raw_parts(ptr, len);
            let text = String::from_utf16_lossy(slice);
            let _ = GlobalUnlock(windows::Win32::Foundation::HGLOBAL(handle.0 as *mut _));
            Ok(text)
        })();
        let _ = CloseClipboard();
        result
    }
}

fn clipboard_set(text: &str) -> Result<bool, String> {
    let utf16: Vec<u16> = text.encode_utf16().chain(std::iter::once(0)).collect();
    let byte_len = utf16.len() * size_of::<u16>();
    unsafe {
        OpenClipboard(HWND(0)).map_err(|e| format!("OpenClipboard failed: {e}"))?;
        let res = (|| {
            let _ = EmptyClipboard();
            let hmem = GlobalAlloc(GMEM_MOVEABLE, byte_len)
                .map_err(|e| format!("GlobalAlloc failed: {e}"))?;
            let dst = GlobalLock(hmem) as *mut u16;
            if dst.is_null() {
                return Err("GlobalLock failed".to_string());
            }
            std::ptr::copy_nonoverlapping(utf16.as_ptr(), dst, utf16.len());
            let _ = GlobalUnlock(hmem);
            SetClipboardData(CF_UNICODETEXT, HANDLE(hmem.0 as isize))
                .map_err(|e| format!("SetClipboardData failed: {e}"))?;
            Ok(true)
        })();
        let _ = CloseClipboard();
        res
    }
}

fn mouse_drag(from_x: i32, from_y: i32, to_x: i32, to_y: i32, steps: u32) -> bool {
    let step_count = steps.clamp(4, 60);
    unsafe {
        let _ = SetCursorPos(from_x, from_y);
        let down = [INPUT {
            r#type: INPUT_MOUSE,
            Anonymous: INPUT_0 {
                mi: MOUSEINPUT {
                    dwFlags: MOUSEEVENTF_LEFTDOWN,
                    ..Default::default()
                },
            },
        }];
        if SendInput(&down, size_of::<INPUT>() as i32) == 0 {
            return false;
        }
        for i in 1..=step_count {
            let t = (i as f64) / (step_count as f64);
            let cx = from_x + ((to_x - from_x) as f64 * t).round() as i32;
            let cy = from_y + ((to_y - from_y) as f64 * t).round() as i32;
            let _ = SetCursorPos(cx, cy);
            std::thread::sleep(std::time::Duration::from_millis(8));
        }
        let up = [INPUT {
            r#type: INPUT_MOUSE,
            Anonymous: INPUT_0 {
                mi: MOUSEINPUT {
                    dwFlags: MOUSEEVENTF_LEFTUP,
                    ..Default::default()
                },
            },
        }];
        SendInput(&up, size_of::<INPUT>() as i32) > 0
    }
}

fn encode_bgra_to_png_base64(bgra: &[u8], width: u32, height: u32) -> Result<String, String> {
    let mut rgba = vec![0u8; bgra.len()];
    for (src, dst) in bgra.chunks_exact(4).zip(rgba.chunks_exact_mut(4)) {
        dst[0] = src[2];
        dst[1] = src[1];
        dst[2] = src[0];
        dst[3] = 255;
    }

    let mut png_bytes: Vec<u8> = Vec::with_capacity((width * height) as usize / 4);
    {
        let mut encoder = png::Encoder::new(&mut png_bytes, width, height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        encoder.set_compression(png::Compression::Fast);
        let mut writer = encoder
            .write_header()
            .map_err(|e| format!("PNG header failed: {e}"))?;
        writer
            .write_image_data(&rgba)
            .map_err(|e| format!("PNG write failed: {e}"))?;
    }
    Ok(BASE64.encode(&png_bytes))
}

fn capture_screenshot(hwnd_opt: Option<isize>, region: Option<(i32, i32, i32, i32)>) -> Result<Value, String> {
    unsafe {
        let (x, y, width, height, target_hwnd) = if let Some(hwnd_val) = hwnd_opt {
            let hwnd = HWND(hwnd_val);
            let mut rect = RECT::default();
            GetWindowRect(hwnd, &mut rect).map_err(|e| format!("GetWindowRect failed: {e}"))?;
            let w = (rect.right - rect.left).max(1);
            let h = (rect.bottom - rect.top).max(1);
            (rect.left, rect.top, w, h, Some(hwnd))
        } else if let Some((rx, ry, rw, rh)) = region {
            (rx, ry, rw.max(1), rh.max(1), None)
        } else {
            let sx = GetSystemMetrics(SM_XVIRTUALSCREEN);
            let sy = GetSystemMetrics(SM_YVIRTUALSCREEN);
            let sw = GetSystemMetrics(SM_CXVIRTUALSCREEN).max(1);
            let sh = GetSystemMetrics(SM_CYVIRTUALSCREEN).max(1);
            (sx, sy, sw, sh, None)
        };

        let screen_dc = GetDC(HWND::default());
        if screen_dc.is_invalid() {
            return Err("GetDC failed".to_string());
        }
        let mem_dc = CreateCompatibleDC(screen_dc);
        let bitmap = CreateCompatibleBitmap(screen_dc, width, height);
        let old_obj = SelectObject(mem_dc, bitmap);

        let mut captured = false;
        if let Some(hwnd) = target_hwnd {
            // PW_RENDERFULLCONTENT (2) captures hardware-accelerated / background windows cleanly.
            captured = PrintWindow(hwnd, mem_dc, 2).as_bool();
        }
        if !captured {
            let _ = BitBlt(mem_dc, 0, 0, width, height, screen_dc, x, y, SRCCOPY);
        }

        let mut bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width,
                biHeight: -height, // top-down DIB
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };

        let mut bgra = vec![0u8; (width as usize) * (height as usize) * 4];
        let lines = GetDIBits(
            mem_dc,
            bitmap,
            0,
            height as u32,
            Some(bgra.as_mut_ptr() as *mut _),
            &mut bmi,
            DIB_RGB_COLORS,
        );

        SelectObject(mem_dc, old_obj);
        let _ = DeleteObject(bitmap);
        let _ = DeleteDC(mem_dc);
        ReleaseDC(HWND::default(), screen_dc);

        if lines == 0 {
            return Err("GetDIBits returned 0 scanlines".to_string());
        }

        let base64 = encode_bgra_to_png_base64(&bgra, width as u32, height as u32)?;
        Ok(json!({
            "base64": base64,
            "width": width,
            "height": height,
            "scaleFactor": 1
        }))
    }
}

fn mouse_click(x: i32, y: i32, button: &str, click_count: u32) -> bool {
    unsafe {
        let _ = SetCursorPos(x, y);
        let (down_flag, up_flag) = match button {
            "right" => (MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP),
            "middle" => (MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP),
            _ => (MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP),
        };
        let count = click_count.clamp(1, 3);
        let mut inputs = Vec::with_capacity((count * 2) as usize);
        for _ in 0..count {
            inputs.push(INPUT {
                r#type: INPUT_MOUSE,
                Anonymous: INPUT_0 {
                    mi: MOUSEINPUT {
                        dwFlags: down_flag,
                        ..Default::default()
                    },
                },
            });
            inputs.push(INPUT {
                r#type: INPUT_MOUSE,
                Anonymous: INPUT_0 {
                    mi: MOUSEINPUT {
                        dwFlags: up_flag,
                        ..Default::default()
                    },
                },
            });
        }
        SendInput(&inputs, size_of::<INPUT>() as i32) > 0
    }
}

fn type_unicode_text(text: &str) -> bool {
    unsafe {
        let mut inputs: Vec<INPUT> = Vec::with_capacity(text.len() * 2);
        for code_unit in text.encode_utf16() {
            inputs.push(INPUT {
                r#type: INPUT_KEYBOARD,
                Anonymous: INPUT_0 {
                    ki: KEYBDINPUT {
                        wVk: VIRTUAL_KEY(0),
                        wScan: code_unit,
                        dwFlags: KEYEVENTF_UNICODE,
                        ..Default::default()
                    },
                },
            });
            inputs.push(INPUT {
                r#type: INPUT_KEYBOARD,
                Anonymous: INPUT_0 {
                    ki: KEYBDINPUT {
                        wVk: VIRTUAL_KEY(0),
                        wScan: code_unit,
                        dwFlags: KEYEVENTF_UNICODE | KEYEVENTF_KEYUP,
                        ..Default::default()
                    },
                },
            });
        }
        if inputs.is_empty() {
            return true;
        }
        SendInput(&inputs, size_of::<INPUT>() as i32) > 0
    }
}

fn key_name_to_vk(name: &str) -> Option<VIRTUAL_KEY> {
    let lower = name.trim().to_lowercase();
    match lower.as_str() {
        "ctrl" | "control" => Some(VK_CONTROL),
        "shift" => Some(VK_SHIFT),
        "alt" | "option" => Some(VK_MENU),
        "win" | "meta" | "cmd" | "super" => Some(VK_LWIN),
        "enter" | "return" => Some(VK_RETURN),
        "tab" => Some(VK_TAB),
        "esc" | "escape" => Some(VK_ESCAPE),
        "space" => Some(VK_SPACE),
        "backspace" => Some(VK_BACK),
        "delete" | "del" => Some(VK_DELETE),
        "up" | "arrowup" => Some(VK_UP),
        "down" | "arrowdown" => Some(VK_DOWN),
        "left" | "arrowleft" => Some(VK_LEFT),
        "right" | "arrowright" => Some(VK_RIGHT),
        "home" => Some(VK_HOME),
        "end" => Some(VK_END),
        "pageup" => Some(VK_PRIOR),
        "pagedown" => Some(VK_NEXT),
        _ if lower.len() == 1 => {
            let b = lower.as_bytes()[0];
            if b.is_ascii_alphanumeric() {
                Some(VIRTUAL_KEY(b.to_ascii_uppercase() as u16))
            } else {
                None
            }
        }
        _ => None,
    }
}

fn send_hotkey(keys: &[String]) -> bool {
    let vks: Vec<VIRTUAL_KEY> = keys.iter().filter_map(|k| key_name_to_vk(k)).collect();
    if vks.is_empty() {
        return false;
    }
    unsafe {
        let mut inputs = Vec::with_capacity(vks.len() * 2);
        for &vk in &vks {
            inputs.push(INPUT {
                r#type: INPUT_KEYBOARD,
                Anonymous: INPUT_0 {
                    ki: KEYBDINPUT {
                        wVk: vk,
                        ..Default::default()
                    },
                },
            });
        }
        for &vk in vks.iter().rev() {
            inputs.push(INPUT {
                r#type: INPUT_KEYBOARD,
                Anonymous: INPUT_0 {
                    ki: KEYBDINPUT {
                        wVk: vk,
                        dwFlags: KEYEVENTF_KEYUP,
                        ..Default::default()
                    },
                },
            });
        }
        SendInput(&inputs, size_of::<INPUT>() as i32) > 0
    }
}

fn mouse_scroll(x: i32, y: i32, delta_y: i32) -> bool {
    unsafe {
        let _ = SetCursorPos(x, y);
        let input = [INPUT {
            r#type: INPUT_MOUSE,
            Anonymous: INPUT_0 {
                mi: MOUSEINPUT {
                    mouseData: delta_y as u32,
                    dwFlags: MOUSEEVENTF_WHEEL,
                    ..Default::default()
                },
            },
        }];
        SendInput(&input, size_of::<INPUT>() as i32) > 0
    }
}

fn handle_request(req: RequestMsg) -> Value {
    let result: Result<Value, String> = match req.op.as_str() {
        "listWindows" => {
            let include_min = req
                .params
                .get("includeMinimized")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            Ok(json!(list_windows(include_min)))
        }
        "focusWindow" => {
            let hwnd = req.params.get("hwnd").and_then(Value::as_i64).unwrap_or(0) as isize;
            Ok(json!(focus_window(hwnd)))
        }
        "getUiTree" => {
            let hwnd = req.params.get("hwnd").and_then(Value::as_i64).unwrap_or(0) as isize;
            let max_depth = req
                .params
                .get("maxDepth")
                .and_then(Value::as_u64)
                .unwrap_or(5) as usize;
            let max_nodes = req
                .params
                .get("maxNodes")
                .and_then(Value::as_u64)
                .unwrap_or(250) as usize;
            get_ui_tree(hwnd, max_depth, max_nodes)
        }
        "invokeAtPoint" => {
            let x = req.params.get("x").and_then(Value::as_i64).unwrap_or(0) as i32;
            let y = req.params.get("y").and_then(Value::as_i64).unwrap_or(0) as i32;
            Ok(json!(invoke_at_point(x, y).unwrap_or(false)))
        }
        "setValueAtPoint" => {
            let x = req.params.get("x").and_then(Value::as_i64).unwrap_or(0) as i32;
            let y = req.params.get("y").and_then(Value::as_i64).unwrap_or(0) as i32;
            let value = req.params.get("value").and_then(Value::as_str).unwrap_or("");
            Ok(json!(set_value_at_point(x, y, value).unwrap_or(false)))
        }
        "drag" => {
            let from_x = req.params.get("fromX").and_then(Value::as_i64).unwrap_or(0) as i32;
            let from_y = req.params.get("fromY").and_then(Value::as_i64).unwrap_or(0) as i32;
            let to_x = req.params.get("toX").and_then(Value::as_i64).unwrap_or(0) as i32;
            let to_y = req.params.get("toY").and_then(Value::as_i64).unwrap_or(0) as i32;
            let steps = req.params.get("steps").and_then(Value::as_u64).unwrap_or(16) as u32;
            Ok(json!(mouse_drag(from_x, from_y, to_x, to_y, steps)))
        }
        "clipboardGet" => clipboard_get().map(|text| json!({ "text": text })),
        "clipboardSet" => {
            let text = req.params.get("text").and_then(Value::as_str).unwrap_or("");
            clipboard_set(text).map(|ok| json!({ "ok": ok }))
        }
        "screenshot" => {
            let hwnd = req
                .params
                .get("hwnd")
                .and_then(Value::as_i64)
                .map(|v| v as isize);
            let region = req.params.get("region").and_then(|r| {
                Some((
                    r.get("x")?.as_i64()? as i32,
                    r.get("y")?.as_i64()? as i32,
                    r.get("width")?.as_i64()? as i32,
                    r.get("height")?.as_i64()? as i32,
                ))
            });
            capture_screenshot(hwnd, region)
        }
        "click" => {
            let x = req.params.get("x").and_then(Value::as_i64).unwrap_or(0) as i32;
            let y = req.params.get("y").and_then(Value::as_i64).unwrap_or(0) as i32;
            let button = req
                .params
                .get("button")
                .and_then(Value::as_str)
                .unwrap_or("left");
            let count = req
                .params
                .get("clickCount")
                .and_then(Value::as_u64)
                .unwrap_or(1) as u32;
            Ok(json!(mouse_click(x, y, button, count)))
        }
        "type" => {
            let text = req.params.get("text").and_then(Value::as_str).unwrap_or("");
            Ok(json!(type_unicode_text(text)))
        }
        "hotkey" => {
            let keys: Vec<String> = req
                .params
                .get("keys")
                .and_then(Value::as_array)
                .map(|arr| {
                    arr.iter()
                        .filter_map(|v| v.as_str().map(String::from))
                        .collect()
                })
                .unwrap_or_default();
            Ok(json!(send_hotkey(&keys)))
        }
        "scroll" => {
            let x = req.params.get("x").and_then(Value::as_i64).unwrap_or(0) as i32;
            let y = req.params.get("y").and_then(Value::as_i64).unwrap_or(0) as i32;
            let delta_y = req
                .params
                .get("deltaY")
                .and_then(Value::as_i64)
                .unwrap_or(0) as i32;
            Ok(json!(mouse_scroll(x, y, delta_y)))
        }
        other => Err(format!("Unsupported op: {other}")),
    };

    match result {
        Ok(res) => json!({ "id": req.id, "ok": true, "result": res }),
        Err(err) => json!({ "id": req.id, "ok": false, "error": err }),
    }
}

fn main() {
    unsafe {
        if SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2).is_err() {
            let _ = SetProcessDPIAware();
        }
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }

    if env::args().any(|a| a == "--smoke-test") {
        let windows = list_windows(false);
        println!(
            "{}",
            json!({
                "ok": true,
                "driver": "native-rust-win32",
                "windowCount": windows.len(),
                "sample": windows.into_iter().take(5).collect::<Vec<_>>()
            })
        );
        return;
    }

    let stdin = io::stdin();
    let stdout = io::stdout();
    let mut out = io::BufWriter::new(stdout.lock());

    for line in stdin.lock().lines() {
        let Ok(raw) = line else { break };
        if raw.trim().is_empty() {
            continue;
        }
        let response = match serde_json::from_str::<RequestMsg>(&raw) {
            Ok(req) => handle_request(req),
            Err(err) => json!({ "id": "", "ok": false, "error": format!("Invalid JSON: {err}") }),
        };
        if let Ok(text) = serde_json::to_string(&response) {
            if writeln!(out, "{text}").is_err() || out.flush().is_err() {
                break;
            }
        }
    }
}
