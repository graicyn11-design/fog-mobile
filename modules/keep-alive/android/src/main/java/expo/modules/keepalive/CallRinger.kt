package expo.modules.keepalive

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.Ringtone
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.core.app.NotificationCompat

/**
 * Rings for an incoming Flackle call, like a phone call:
 * - app open: the phone's ringtone (looping) and vibration, while the app shows its call card;
 * - app in the background or closed: a ringing call notification with Decline and Answer, which
 *   also lights up the screen.
 * Follows the phone's ring mode (silent, vibrate) automatically.
 */
object CallRinger {
  const val CHANNEL_ID = "calls_v1"
  const val NOTIFICATION_ID = 4712
  const val ACTION_DECLINE = "expo.modules.keepalive.DECLINE_CALL"
  const val EXTRA_CONVERSATION = "conversationId"

  /** Set while the JS side is running; gets ("decline", conversationId). */
  @Volatile
  var listener: ((String, String) -> Unit)? = null

  private var ringtone: Ringtone? = null
  private var vibrator: Vibrator? = null

  private val ringAttributes: AudioAttributes =
    AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()

  private val pattern = longArrayOf(0, 900, 700)

  fun ring(context: Context, title: String, text: String, conversationId: String, timeoutMs: Long, inApp: Boolean) {
    stop(context)
    if (inApp) playInApp(context) else notify(context, title, text, conversationId, timeoutMs)
  }

  fun stop(context: Context) {
    try { ringtone?.stop() } catch (e: Exception) {}
    ringtone = null
    try { vibrator?.cancel() } catch (e: Exception) {}
    vibrator = null
    try {
      (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(NOTIFICATION_ID)
    } catch (e: Exception) {}
  }

  private fun playInApp(context: Context) {
    val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    val mode = audio.ringerMode
    if (mode == AudioManager.RINGER_MODE_NORMAL) {
      try {
        ringtone = RingtoneManager.getRingtone(context, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE))?.apply {
          audioAttributes = ringAttributes
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) isLooping = true
          play()
        }
      } catch (e: Exception) {}
    }
    if (mode != AudioManager.RINGER_MODE_SILENT) {
      try {
        val v =
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
          else context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) v.vibrate(VibrationEffect.createWaveform(pattern, 0))
        else v.vibrate(pattern, 0)
        vibrator = v
      } catch (e: Exception) {}
    }
  }

  private fun ensureChannel(context: Context, manager: NotificationManager) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || manager.getNotificationChannel(CHANNEL_ID) != null) return
    val channel = NotificationChannel(CHANNEL_ID, "Incoming calls", NotificationManager.IMPORTANCE_HIGH)
    channel.description = "Rings when someone calls you on Flackle."
    channel.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE), ringAttributes)
    channel.enableVibration(true)
    channel.vibrationPattern = pattern
    channel.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    manager.createNotificationChannel(channel)
  }

  private fun openIntent(context: Context, url: String, requestCode: Int): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
      .setPackage(context.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(context, requestCode, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  private fun notify(context: Context, title: String, text: String, conversationId: String, timeoutMs: Long) {
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    ensureChannel(context, manager)
    val scheme = "flackle://voice/dm/" + Uri.encode(conversationId)
    val open = openIntent(context, scheme, 41)
    val answer = openIntent(context, "$scheme?answer=1", 42)
    val decline = PendingIntent.getBroadcast(
      context,
      43,
      Intent(context, CallActionReceiver::class.java).setAction(ACTION_DECLINE).putExtra(EXTRA_CONVERSATION, conversationId),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )
    var icon = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
    if (icon == 0) icon = context.applicationInfo.icon
    val notification = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(icon)
      .setContentTitle(title)
      .setContentText(text)
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE), AudioManager.STREAM_RING)
      .setVibrate(pattern)
      .setOngoing(true)
      .setAutoCancel(true)
      .setContentIntent(open)
      .setFullScreenIntent(open, true)
      .addAction(0, "Decline", decline)
      .addAction(0, "Answer", answer)
      .setTimeoutAfter(if (timeoutMs > 0) timeoutMs else 45_000L)
      .build()
    // Keep ringing until it's answered, declined or the call stops.
    notification.flags = notification.flags or Notification.FLAG_INSISTENT
    try {
      manager.notify(NOTIFICATION_ID, notification)
    } catch (e: SecurityException) {
      // Notifications are off for the app.
    }
  }
}

/** Decline on the call notification: stop ringing and let the app tell Flackle. */
class CallActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != CallRinger.ACTION_DECLINE) return
    val id = intent.getStringExtra(CallRinger.EXTRA_CONVERSATION) ?: return
    CallRinger.stop(context)
    CallRinger.listener?.invoke("decline", id)
  }
}
