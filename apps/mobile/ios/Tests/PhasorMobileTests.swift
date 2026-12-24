import XCTest
@testable import PhasorMobile

final class PhasorMobileTests: XCTestCase {
    func testPairingURIParserHandlesHttpsLanAndDeepLink() {
        let cf = PairingURIParser.parse("https://phasor.example.com/?pair=482910")
        XCTAssertEqual(cf?.baseUrl, "https://phasor.example.com")
        XCTAssertEqual(cf?.pairingCode, "482910")

        let lan = PairingURIParser.parse("http://192.168.8.27:4318/?pair=123-456")
        XCTAssertEqual(lan?.baseUrl, "http://192.168.8.27:4318")
        XCTAssertEqual(lan?.pairingCode, "123456")

        let deep = PairingURIParser.parse("phasor://pair?url=https%3A%2F%2Fpc.tail123.ts.net&code=998-112")
        XCTAssertEqual(deep?.baseUrl, "https://pc.tail123.ts.net")
        XCTAssertEqual(deep?.pairingCode, "998112")

        XCTAssertNil(PairingURIParser.parse("invalid-uri"))
        XCTAssertTrue(PairingURIParser.isValidPairingCode("123-456"))
    }

    func testTaskModelDecodingIgnoresUnknownFields() throws {
        let json = """
        {
          "id": "task_42",
          "title": "Build Native Mobile",
          "status": "running",
          "activeAgentId": "claude",
          "branchName": "phasor/native-mobile",
          "futureServerField": true
        }
        """.data(using: .utf8)!

        let task = try JSONDecoder().decode(TaskItem.self, from: json)
        XCTAssertEqual(task.id, "task_42")
        XCTAssertEqual(task.status, "running")
        XCTAssertEqual(task.activeAgentId, "claude")
    }

    func testEventNodeMetaAndApprovalOptionDecoding() throws {
        let nodeJson = """
        {
          "id": "node_10",
          "taskId": "task_42",
          "runId": "run_1",
          "type": "delegation",
          "agentId": "antigravity",
          "title": "内联委派给 Claude",
          "content": "完成接口检查",
          "meta": {
            "delegatedRunId": "run_child_7",
            "targetAgentId": "claude",
            "acpKind": "read",
            "nestedIgnored": { "a": 1 }
          }
        }
        """.data(using: .utf8)!
        let node = try JSONDecoder().decode(EventNode.self, from: nodeJson)
        XCTAssertEqual(node.metaStrings["delegatedRunId"], "run_child_7")
        XCTAssertEqual(node.metaStrings["targetAgentId"], "claude")
        XCTAssertEqual(node.metaStrings["acpKind"], "read")

        let optJson = """
        { "optionId": "allow_once", "label": "允许一次", "kind": "allow_once" }
        """.data(using: .utf8)!
        let opt = try JSONDecoder().decode(ApprovalOption.self, from: optJson)
        XCTAssertEqual(opt.id, "allow_once")
    }

    func testSemVerUpdateComparison() {
        XCTAssertTrue(AppUpdateChecker.isNewerVersion("v4.0.1", than: "4.0.0"))
        XCTAssertTrue(AppUpdateChecker.isNewerVersion("4.1.0", than: "4.0.9"))
        XCTAssertTrue(AppUpdateChecker.isNewerVersion("5.0.0", than: "4.9.9"))
        XCTAssertFalse(AppUpdateChecker.isNewerVersion("4.0.0", than: "4.0.0"))
        XCTAssertFalse(AppUpdateChecker.isNewerVersion("v3.0.1", than: "4.0.0"))
    }

    func testVoiceMarkdownSanitizer() {
        let raw = """
        ## 完成修复
        已更新 `ComposerBox.tsx` 和 [语音文档](https://example.com/docs)。
        ```ts
        const secret = 123
        ```
        请查看 **全部变更**。
        """
        let clean = VoiceTextSanitizer.stripMarkdown(raw)
        XCTAssertTrue(clean.contains("完成修复"))
        XCTAssertTrue(clean.contains("ComposerBox.tsx"))
        XCTAssertTrue(clean.contains("语音文档"))
        XCTAssertTrue(clean.contains("代码块已省略"))
        XCTAssertFalse(clean.contains("```"))
        XCTAssertFalse(clean.contains("https://"))
    }

    func testMultiQuestionAndPluginMarketplaceSinglePassDecoding() throws {
        let wsJson = """
        {
          "event": "question.requested",
          "payload": {
            "id": "q_99",
            "taskId": "task_42",
            "title": "部署前确认",
            "status": "pending",
            "questions": [
              {
                "id": "env",
                "question": "目标环境？",
                "multiSelect": false,
                "options": [{ "label": "Production", "recommended": true }]
              },
              {
                "id": "notify",
                "question": "通知渠道？",
                "multiSelect": true,
                "options": [{ "label": "Feishu", "recommended": true }]
              }
            ]
          }
        }
        """.data(using: .utf8)!

        let incoming = try JSONDecoder().decode(IncomingWsEvent.self, from: wsJson)
        if case .questionRequested(let q) = incoming {
            XCTAssertEqual(q.questions.count, 2)
            XCTAssertEqual(q.questions[1].id, "notify")
        } else {
            XCTFail("Expected questionRequested event")
        }

        let regJson = """
        {
          "registryVersion": 1,
          "plugins": [
            {
              "id": "linear-sync",
              "version": "1.0.0",
              "name": { "zh": "Linear 同步", "en": "Linear Sync" },
              "description": { "zh": "同步工单", "en": "Sync issues" },
              "author": { "name": "Phasor" },
              "verified": true,
              "permissions": ["tasks:write"]
            }
          ]
        }
        """.data(using: .utf8)!
        let reg = try JSONDecoder().decode(MobileMarketplaceRegistry.self, from: regJson)
        XCTAssertEqual(reg.plugins.first?.name.pick(), "Linear 同步")
        XCTAssertEqual(reg.plugins.first?.author.name, "Phasor")
    }

    func testBrowserHudAndOriginApprovalEventDecoding() throws {
        let activityJson = """
        {
          "event": "browser.activity_changed",
          "payload": {
            "taskId": "task_42",
            "status": "waiting_origin",
            "agentId": "claude",
            "actionLabel": "Navigate to billing portal",
            "stepCount": 3
          }
        }
        """.data(using: .utf8)!
        let activityEvent = try JSONDecoder().decode(IncomingWsEvent.self, from: activityJson)
        if case .browserActivityChanged(let state) = activityEvent {
            XCTAssertTrue(state.isActive)
            XCTAssertEqual(state.stepCount, 3)
            XCTAssertEqual(state.actionLabel, "Navigate to billing portal")
        } else {
            XCTFail("Expected browserActivityChanged event")
        }

        let originJson = """
        {
          "event": "browser.origin_approval_requested",
          "payload": {
            "requestId": "req_browser_1",
            "taskId": "task_42",
            "origin": "https://console.cloud.google.com",
            "url": "https://console.cloud.google.com/billing",
            "reason": "External origin access requires user confirmation"
          }
        }
        """.data(using: .utf8)!
        let originEvent = try JSONDecoder().decode(IncomingWsEvent.self, from: originJson)
        if case .browserOriginApprovalRequested(let req) = originEvent {
            XCTAssertEqual(req.requestId, "req_browser_1")
            XCTAssertEqual(req.origin, "https://console.cloud.google.com")
        } else {
            XCTFail("Expected browserOriginApprovalRequested event")
        }
    }
}
