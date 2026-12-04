package expo.modules.keepalive

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.provider.Settings
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * start(): runs KeepAliveService and a never-ending headless JS task. React Native pauses JS
 * timers when the app is in the background unless a headless task is running, and Flackle's
 * connection needs its heartbeat and reconnect timers, so the task keeps them going.
 * stop(): stops the service. The JS side ends its task itself (keepAlive.ts), which tells React
 * Native the task is done.
 */
private const val SCREEN_REQUEST = 4712

class KeepAliveModule : Module() {
  private var taskId: Int? = null
  private var screenPromise: Promise? = null

  private fun startKeepAliveTask(context: Context) {
    val react = context as? ReactContext ?: return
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

  private fun screenStarted(ok: Boolean) {
    val p = screenPromise ?: return
    screenPromise = null
    if (ok) p.resolve(mapOf("url" to ScreenCapture.url(), "width" to ScreenCapture.width, "height" to ScreenCapture.height, "fps" to ScreenCapture.FPS))
    else p.reject("E_SCREEN", "Screen sharing couldn't start", null)
  }

  override fun definition() = ModuleDefinition {
    Name("KeepAlive")

    Events("onCallAction", "onScreenShare")

    OnCreate {
      CallRinger.listener = { action, conversationId ->
        try {
          sendEvent("onCallAction", mapOf("action" to action, "conversationId" to conversationId))
        } catch (e: Exception) {
        }
      }
      ScreenCapture.listener = { state ->
        try {
          appContext.reactContext?.let { it.stopService(Intent(it, ScreenShareService::class.java)) }
          sendEvent("onScreenShare", mapOf("state" to state))
        } catch (e: Exception) {
        }
      }
    }

    OnDestroy {
      CallRinger.listener = null
      ScreenCapture.listener = null
    }

    // Remembered so the connection comes back by itself after Android closes the app or the
    // phone restarts (see KeepAliveService and BootReceiver).
    Function("setWanted") { on: Boolean ->
      val context = appContext.reactContext ?: return@Function false
      KeepAlivePrefs.setWanted(context, on)
      true
    }

    // Keeps JS timers running in the background without starting the service (used when the
    // service started Flackle's JavaScript by itself).
    Function("startTask") {
      val context = appContext.reactContext ?: return@Function false
      startKeepAliveTask(context)
      true
    }

    // ---- sharing your screen (Android 5+) ----
    AsyncFunction("startScreenShare") { promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("E_SCREEN", "Open the app to share your screen", null)
        return@AsyncFunction
      }
      screenPromise?.reject("E_SCREEN", "Replaced", null)
      screenPromise = promise
      val mpm = activity.getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
      activity.runOnUiThread {
        try {
          activity.startActivityForResult(mpm.createScreenCaptureIntent(), SCREEN_REQUEST)
        } catch (e: Exception) {
          screenStarted(false)
        }
      }
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode != SCREEN_REQUEST) return@OnActivityResult
      val context = appContext.reactContext
      val data = payload.data
      if (payload.resultCode != Activity.RESULT_OK || data == null || context == null) {
        screenStarted(false)
        return@OnActivityResult
      }
      ScreenShareService.onStarted = { ok -> screenStarted(ok) }
      val intent = Intent(context, ScreenShareService::class.java)
        .putExtra(ScreenShareService.EXTRA_CODE, payload.resultCode)
        .putExtra(ScreenShareService.EXTRA_DATA, data)
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent) else context.startService(intent)
      } catch (e: Exception) {
        ScreenShareService.onStarted = null
        screenStarted(false)
      }
    }

    Function("stopScreenShare") {
      val context = appContext.reactContext ?: return@Function false
      ScreenCapture.end(false)
      context.stopService(Intent(context, ScreenShareService::class.java))
      true
    }

    Function("isScreenSharing") {
      ScreenCapture.isRunning
    }

    // Where the call page reads frames while sharing is on (after the page reloaded), or null.
    Function("screenInfo") {
      if (!ScreenCapture.isRunning) return@Function null
      mapOf("url" to ScreenCapture.url(), "width" to ScreenCapture.width, "height" to ScreenCapture.height, "fps" to ScreenCapture.FPS)
    }

    // Keeps the call page's process as important as the app while you're in other apps, so
    // Android doesn't close it (which would end screen sharing and drop the call for a moment).
    Function("boostWebViews") {
      val activity = appContext.currentActivity ?: return@Function false
      activity.runOnUiThread {
        fun walk(v: View) {
          if (v is WebView && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
              v.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
            } catch (e: Exception) {
            }
          }
          if (v is ViewGroup) for (i in 0 until v.childCount) walk(v.getChildAt(i))
        }
        try {
          walk(activity.window.decorView)
        } catch (e: Exception) {
        }
      }
      true
    }

    // Opens Android's settings for the quiet background-connection notification, where it can
    // be switched off (the connection keeps working).
    Function("openConnectionNotificationSettings") {
      val context = appContext.reactContext ?: return@Function false
      val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
          .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
          .putExtra(Settings.EXTRA_CHANNEL_ID, KeepAliveService.CHANNEL_ID)
      } else {
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).setData(android.net.Uri.parse("package:" + context.packageName))
      }
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      try {
        context.startActivity(intent)
        true
      } catch (e: Exception) {
        false
      }
    }

    // ---- where call sound plays ----
    Function("setAudioRoute") { route: String ->
      val context = appContext.reactContext ?: return@Function false
      AudioRoute.set(context, route)
    }

    Function("audioRoutes") {
      val context = appContext.reactContext ?: return@Function emptyList<String>()
      AudioRoute.available(context)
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
      startKeepAliveTask(context)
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
