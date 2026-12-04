package expo.modules.keepalive

import android.content.Intent
import android.os.Build
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * start(): runs KeepAliveService and a never-ending headless JS task. React Native pauses JS
 * timers when the app is in the background unless a headless task is running, and Flackle's
 * connection needs its heartbeat and reconnect timers, so the task keeps them going.
 * stop(): stops the service. The JS side ends its task itself (keepAlive.ts), which tells React
 * Native the task is done.
 */
class KeepAliveModule : Module() {
  private var taskId: Int? = null

  override fun definition() = ModuleDefinition {
    Name("KeepAlive")

    Events("onCallAction")

    OnCreate {
      CallRinger.listener = { action, conversationId ->
        try {
          sendEvent("onCallAction", mapOf("action" to action, "conversationId" to conversationId))
        } catch (e: Exception) {
        }
      }
    }

    OnDestroy {
      CallRinger.listener = null
    }

    // Incoming call: ring in the app (inApp) or with a call notification.
    Function("ringCall") { title: String, text: String, conversationId: String, timeoutMs: Double, inApp: Boolean ->
      val context = appContext.reactContext ?: return@Function false
      CallRinger.ring(context, title, text, conversationId, timeoutMs.toLong(), inApp)
      true
    }

    Function("stopRing") {
      val context = appContext.reactContext ?: return@Function false
      CallRinger.stop(context)
      true
    }

    Function("start") { title: String, text: String ->
      val context = appContext.reactContext ?: return@Function false
      val intent = Intent(context, KeepAliveService::class.java)
        .putExtra(KeepAliveService.EXTRA_TITLE, title)
        .putExtra(KeepAliveService.EXTRA_TEXT, text)
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent) else context.startService(intent)
      } catch (e: Exception) {
        // Android refuses to start it while the app isn't on screen; it's tried again next time.
        return@Function false
      }
      val react = context as? ReactContext
      if (react != null) {
        UiThreadUtil.runOnUiThread {
          try {
            val tasks = HeadlessJsTaskContext.getInstance(react)
            val current = taskId
            if (current == null || !tasks.isTaskRunning(current)) {
              taskId = tasks.startTask(HeadlessJsTaskConfig("FlackleKeepAlive", Arguments.createMap(), 0, true))
            }
          } catch (e: Exception) {
            // Without the task, timers pause in the background; the connection still receives.
          }
        }
      }
      true
    }

    Function("stop") {
      val context = appContext.reactContext ?: return@Function false
      taskId = null
      context.stopService(Intent(context, KeepAliveService::class.java))
      true
    }

    Function("isRunning") {
      KeepAliveService.running
    }
  }
}
