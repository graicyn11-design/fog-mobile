package expo.modules.keepalive

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/**
 * Starts Flackle's JavaScript without the app on screen: it signs in with the saved session and
 * opens the live connection, so messages and calls notify even after Android (or a restart)
 * closed the app. The JS side registers the "FlackleBoot" task (src/lib/boot.ts).
 */
class FlackleBootService : HeadlessJsTaskService() {
  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig =
    HeadlessJsTaskConfig("FlackleBoot", Arguments.createMap(), 0, true)
}

object KeepAlivePrefs {
  private const val FILE = "flackle_keep_alive"
  private const val WANTED = "wanted"

  fun setWanted(context: Context, on: Boolean) {
    context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().putBoolean(WANTED, on).apply()
  }

  fun wanted(context: Context): Boolean =
    context.getSharedPreferences(FILE, Context.MODE_PRIVATE).getBoolean(WANTED, false)
}

/** After the phone restarts (or the app updates), start the background connection again. */
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    val action = intent?.action ?: return
    if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED && action != "android.intent.action.QUICKBOOT_POWERON") return
    if (!KeepAlivePrefs.wanted(context)) return
    val start = Intent(context, KeepAliveService::class.java).putExtra(KeepAliveService.EXTRA_BOOT, true)
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(start) else context.startService(start)
    } catch (e: Exception) {
      // Some phones don't allow it; the app starts it again when opened.
    }
  }
}
