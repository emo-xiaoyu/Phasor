package dev.phasor.mobile.widgets

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews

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
        }
    }

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val running = prefs.getInt(KEY_RUNNING, 0)
        val approvals = prefs.getInt(KEY_APPROVALS, 0)
        val summary = prefs.getString(KEY_SUMMARY, "All agents idle") ?: "All agents idle"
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
            val views = RemoteViews(context.packageName, android.R.layout.simple_list_item_2)
            val title = if (approvals > 0) {
                "Phasor · $running active · $approvals approval"
            } else {
                "Phasor · $running active agent(s)"
            }
            views.setTextViewText(android.R.id.text1, title)
            views.setTextViewText(android.R.id.text2, summary)
            views.setOnClickPendingIntent(android.R.id.text1, pendingIntent)
            appWidgetManager.updateAppWidget(widgetId, views)
        }
    }
}
