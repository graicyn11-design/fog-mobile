package expo.modules.keepalive

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import com.facebook.react.HeadlessJsTaskService

/**
 * A foreground service with a quiet "Connected" notification. While it runs, Android keeps the
 * app's process at foreground priority, so Flackle's live connection (and the notifications it
 * raises) keeps working with the app in the background or swiped away.
 */
class KeepAliveService : Service() {
  companion object {
    const val EXTRA_TITLE = "title"
    const val EXTRA_TEXT = "text"
    /** Started by the system or after a restart: start Flackle's JavaScript too. */
    const val EXTRA_BOOT = "boot"
    const val CHANNEL_ID = "connection"
    const val NOTIFICATION_ID = 4711

    @Volatile
    var running = false
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val title = intent?.getStringExtra(EXTRA_TITLE) ?: "Flackle"
    val text = intent?.getStringExtra(EXTRA_TEXT) ?: ""
    val notification = buildNotification(title, text)
    try {
      if (Build.VERSION.SDK_INT >= 34) {
        startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING)
      } else {
        startForeground(NOTIFICATION_ID, notification)
      }
    } catch (e: Exception) {
      // Android didn't allow it right now (some restarts in the background): the app starts it
      // again when it's opened.
      stopSelf()
      return START_NOT_STICKY
    }
    running = true
    // Started without the app (Android restarted the service after closing the app, or the phone
    // restarted): start Flackle's JavaScript so the live connection comes back.
    val fromSystem = intent == null || intent.getBooleanExtra(EXTRA_BOOT, false)
    if (fromSystem) {
      if (!KeepAlivePrefs.wanted(this)) {
        stopSelf()
        return START_NOT_STICKY
      }
      try {
        HeadlessJsTaskService.acquireWakeLockNow(this)
        startService(Intent(this, FlackleBootService::class.java))
      } catch (e: Exception) {
      }
    }
    // If Android closes the app anyway, it brings this service back (and with it the connection).
    return if (KeepAlivePrefs.wanted(this)) START_STICKY else START_NOT_STICKY
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    // Swiped away from recent apps: keep running so messages still notify.
    super.onTaskRemoved(rootIntent)
  }

  override fun onDestroy() {
    running = false
    super.onDestroy()
  }

  private fun buildNotification(title: String, text: String): Notification {
    val manager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.getNotificationChannel(CHANNEL_ID) == null) {
      val channel = NotificationChannel(CHANNEL_ID, "Background connection", NotificationManager.IMPORTANCE_MIN)
      channel.description = "Lets new messages arrive right away. Turn this off to hide it; messages still arrive."
      channel.setShowBadge(false)
      manager.createNotificationChannel(channel)
    }
    val launch = packageManager.getLaunchIntentForPackage(packageName)
    val pending =
      if (launch != null) PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
      else null
    var icon = resources.getIdentifier("notification_icon", "drawable", packageName)
    if (icon == 0) icon = applicationInfo.icon
    val builder = NotificationCompat.Builder(this, CHANNEL_ID)
      .setContentTitle(title)
      .setSmallIcon(icon)
      // Android 13 and later let you swipe it away; the connection keeps working.
      .setOngoing(false)
      .setShowWhen(false)
      .setSilent(true)
      .setPriority(NotificationCompat.PRIORITY_MIN)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setContentIntent(pending)
    if (text.isNotEmpty()) builder.setContentText(text)
    return builder.build()
  }
}
