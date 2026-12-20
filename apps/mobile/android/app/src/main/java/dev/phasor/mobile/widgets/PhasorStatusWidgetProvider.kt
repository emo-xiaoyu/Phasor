package dev.phasor.mobile.widgets

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews
import dev.phasor.mobile.R

class PhasorStatusWidgetProvider : AppWidgetProvider() {
    companion object {
        const val PREFS_NAME = "phasor_widget_state"
        const val KEY_RUNNING = "runningTasks"
        const val KEY_APPROVALS = "pendingApprovals"
        const val KEY_SUMMARY = "summary"
        const val KEY_APPROVAL_ID = "pendingApprovalId"

        fun updateSnapshot(
            context: Context,
            runningTasks: Int,
            pendingApprovals: Int,
            summary: String,
            pendingApprovalId: String?
        ) {
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putInt(KEY_RUNNING, runningTasks)
                .putInt(KEY_APPROVALS, pendingApprovals)
                .putString(KEY_SUMMARY, summary)
                .putString(KEY_APPROVAL_ID, pendingApprovalId ?: "")
                .apply()

            runCatching {
                val manager = AppWidgetManager.getInstance(context)
                val ids = manager.getAppWidgetIds(
                    ComponentName(context, PhasorStatusWidgetProvider::class.java)
                )
                if (ids.isNotEmpty()) {
                    renderWidgets(context, manager, ids)
                }
            }
        }

        private fun renderWidgets(
            context: Context,
            appWidgetManager: AppWidgetManager,
            appWidgetIds: IntArray
        ) {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val running = prefs.getInt(KEY_RUNNING, 0)
            val approvals = prefs.getInt(KEY_APPROVALS, 0)
            val summary = prefs.getString(KEY_SUMMARY, "桌面端在线 · 暂无运行中任务") ?: "桌面端在线 · 暂无运行中任务"
            val approvalId = prefs.getString(KEY_APPROVAL_ID, "") ?: ""

            val deepLink = if (approvalId.isNotBlank()) {
                Uri.parse("phasor://approval/$approvalId")
            } else {
                Uri.parse("phasor://bot")
            }

            val launchIntent = Intent(Intent.ACTION_VIEW, deepLink).apply {
                setPackage(context.packageName)
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }

            val pendingIntent = PendingIntent.getActivity(
                context,
                0,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            for (widgetId in appWidgetIds) {
                val views = RemoteViews(context.packageName, R.layout.widget_phasor_status)
                val statusLine = if (approvals > 0) {
                    "$running 运行中 · $approvals 待审批"
                } else {
                    "$running 运行中 · 无待办审批"
                }
                views.setTextViewText(R.id.widget_title, "Phasor Workbench")
                views.setTextViewText(R.id.widget_status_line, statusLine)
                views.setTextViewText(R.id.widget_summary, summary)
                views.setOnClickPendingIntent(R.id.widget_root, pendingIntent)
                appWidgetManager.updateAppWidget(widgetId, views)
            }
        }
    }

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        renderWidgets(context, appWidgetManager, appWidgetIds)
    }
}
