package dev.phasor.mobile

import dev.phasor.mobile.data.AppVersionComparator
import dev.phasor.mobile.data.PairingUriParser
import dev.phasor.mobile.data.VoiceTextSanitizer
import dev.phasor.mobile.model.TaskItem
import dev.phasor.mobile.model.WsEnvelope
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.decodeFromJsonElement
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PhasorModelsTest {
    private val json = Json { ignoreUnknownKeys = true }

    @Test
    fun parsesHttpsLanAndDeepLinkPairingUris() {
        val cf = PairingUriParser.parse("https://phasor.example.com/?pair=482910")
        assertNotNull(cf)
        assertEquals("https://phasor.example.com", cf?.baseUrl)
        assertEquals("482910", cf?.pairingCode)

        val lan = PairingUriParser.parse("http://192.168.8.27:4318/?pair=123-456")
        assertNotNull(lan)
        assertEquals("http://192.168.8.27:4318", lan?.baseUrl)
        assertEquals("123456", lan?.pairingCode)

        val deep = PairingUriParser.parse(
            "phasor://pair?url=https%3A%2F%2Fpc.tail123.ts.net&code=998-112"
        )
        assertNotNull(deep)
        assertEquals("https://pc.tail123.ts.net", deep?.baseUrl)
        assertEquals("998112", deep?.pairingCode)

        assertNull(PairingUriParser.parse("not-a-uri"))
        assertTrue(PairingUriParser.isValidPairingCode("123-456"))
    }

    @Test
    fun decodesDaemonTaskAndWsEnvelopeIgnoringUnknownFields() {
        val raw = """
            {
              "event": "task.updated",
              "payload": {
                "id": "task_1",
                "title": "Fix OAuth",
                "status": "running",
                "activeAgentId": "claude",
                "branchName": "phasor/fix-oauth",
                "futureField": 123
              }
            }
        """.trimIndent()

        val env = json.decodeFromString<WsEnvelope>(raw)
        assertEquals("task.updated", env.event)
        val task = json.decodeFromJsonElement<TaskItem>(env.payload)
        assertEquals("task_1", task.id)
        assertEquals("running", task.status)
        assertEquals("claude", task.activeAgentId)
    }

    @Test
    fun decodesSubTopicAndDelegationEventMetadata() {
        val rawTask = """
            {
              "id": "sub_1",
              "title": "样式审查",
              "status": "running",
              "activeAgentId": "antigravity",
              "activeModel": "gemini-3-pro",
              "parentTaskId": "task_1",
              "subTopicKind": "worker"
            }
        """.trimIndent()
        val task = json.decodeFromString<TaskItem>(rawTask)
        assertEquals("task_1", task.parentTaskId)
        assertEquals("worker", task.subTopicKind)

        val rawNode = """
            {
              "id": "node_9",
              "taskId": "task_1",
              "runId": "run_1",
              "type": "delegation",
              "agentId": "claude",
              "title": "委派给 Codex",
              "content": "正在分析 Diff",
              "meta": {
                "delegatedRunId": "run_child_2",
                "targetAgentId": "codex",
                "status": "running"
              }
            }
        """.trimIndent()
        val node = json.decodeFromString<dev.phasor.mobile.model.EventNode>(rawNode)
        assertEquals("delegation", node.type)
        assertEquals("run_child_2", node.meta["delegatedRunId"]?.toString()?.trim('"'))
    }

    @Test
    fun comparesSemVerAndSelectsAndroidReleaseApk() {
        assertTrue(AppVersionComparator.isNewerVersion("v4.0.1", "4.0.0"))
        assertTrue(AppVersionComparator.isNewerVersion("4.1.0", "4.0.9"))
        assertTrue(AppVersionComparator.isNewerVersion("5.0.0", "4.9.9"))
        assertEquals(false, AppVersionComparator.isNewerVersion("4.0.0", "4.0.0"))
        assertEquals(false, AppVersionComparator.isNewerVersion("v3.0.1", "4.0.0"))

        val picked = AppVersionComparator.pickAndroidApkUrl(
            listOf(
                "Phasor-4.0.1-win-x64-setup.exe" to "https://example.com/win.exe",
                "Phasor-4.0.1-android.apk" to "https://example.com/android.apk",
                "Phasor-4.0.1-ios-unsigned.ipa" to "https://example.com/ios.ipa"
            )
        )
        assertEquals("https://example.com/android.apk", picked)
    }

    @Test
    fun stripsMarkdownForTtsReadAloud() {
        val raw = "## 总结\n已修复 `AuthGuard` 并将 **v4.0.0** 推送至 [GitHub](https://github.com/emo-xiaoyu/Phasor)\n```kotlin\nval x = 1\n```"
        val clean = VoiceTextSanitizer.stripMarkdown(raw)
        assertTrue(clean.contains("总结"))
        assertTrue(clean.contains("AuthGuard"))
        assertTrue(clean.contains("代码块已省略"))
        assertEquals(false, clean.contains("https://"))
    }

    @Test
    fun decodesMultiQuestionHitlAndMarketplacePluginModels() {
        val rawQuestion = """
            {
              "id": "q_multi_1",
              "taskId": "task_1",
              "title": "插件架构确认",
              "status": "pending",
              "questions": [
                {
                  "id": "isolation",
                  "header": "隔离模型",
                  "question": "请选择插件运行时隔离方式",
                  "multiSelect": false,
                  "options": [
                    { "label": "Worker Thread", "recommended": true },
                    { "label": "In-Process", "recommended": false }
                  ]
                },
                {
                  "id": "slots",
                  "header": "扩展槽位",
                  "question": "需要启用哪些扩展槽位？",
                  "multiSelect": true,
                  "options": [
                    { "label": "MCP Tools", "recommended": true },
                    { "label": "Inspector UI", "recommended": true }
                  ]
                }
              ]
            }
        """.trimIndent()
        val req = json.decodeFromString<dev.phasor.mobile.model.UserQuestionRequest>(rawQuestion)
        assertEquals(2, req.questions.size)
        assertEquals("isolation", req.questions[0].id)
        assertEquals(true, req.questions[1].multiSelect)

        val rawRegistry = """
            {
              "registryVersion": 1,
              "updatedAt": "2026-12-20T00:00:00Z",
              "plugins": [
                {
                  "id": "github-issues",
                  "version": "1.0.0",
                  "name": { "zh": "GitHub Issues 连接器", "en": "GitHub Issues" },
                  "description": { "zh": "同步仓库 Issue", "en": "Sync issues" },
                  "author": { "name": "Phasor Official", "github": "emo-xiaoyu" },
                  "verified": true,
                  "categories": ["task-source"],
                  "permissions": ["tasks:write", "network:api.github.com"]
                }
              ]
            }
        """.trimIndent()
        val registry = json.decodeFromString<dev.phasor.mobile.model.MobileMarketplaceRegistry>(rawRegistry)
        assertEquals(1, registry.plugins.size)
        assertEquals("Phasor Official", registry.plugins[0].author.name)
        assertEquals("GitHub Issues 连接器", registry.plugins[0].name.pick(preferZh = true))
        assertEquals("GitHub Issues", registry.plugins[0].name.pick(preferZh = false))
    }

    @Test
    fun decodesBrowserHudAndOriginApprovalEvents() {
        val activityRaw = """
            {
              "event": "browser.activity_changed",
              "payload": {
                "taskId": "task_1",
                "status": "running",
                "agentId": "claude",
                "actionLabel": "Click Checkout Button",
                "stepCount": 4,
                "updatedAt": "2026-12-23T10:00:00Z"
              }
            }
        """.trimIndent()
        val activityEnv = json.decodeFromString<WsEnvelope>(activityRaw)
        assertEquals("browser.activity_changed", activityEnv.event)
        val activity = json.decodeFromJsonElement<dev.phasor.mobile.model.BrowserActivityState>(activityEnv.payload)
        assertTrue(activity.isActive)
        assertEquals(4, activity.stepCount)
        assertEquals("Click Checkout Button", activity.actionLabel)

        val originRaw = """
            {
              "event": "browser.origin_approval_requested",
              "payload": {
                "requestId": "orig_1",
                "taskId": "task_1",
                "origin": "https://dashboard.stripe.com",
                "url": "https://dashboard.stripe.com/payments",
                "reason": "Navigating to external origin"
              }
            }
        """.trimIndent()
        val originEnv = json.decodeFromString<WsEnvelope>(originRaw)
        val req = json.decodeFromJsonElement<dev.phasor.mobile.model.BrowserOriginApprovalRequest>(originEnv.payload)
        assertEquals("orig_1", req.requestId)
        assertEquals("https://dashboard.stripe.com", req.origin)
    }
}
