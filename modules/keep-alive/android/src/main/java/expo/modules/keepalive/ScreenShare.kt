package expo.modules.keepalive

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.Looper
import android.util.DisplayMetrics
import android.view.WindowManager
import androidx.core.app.NotificationCompat
import java.io.ByteArrayOutputStream
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.security.SecureRandom
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Sharing your phone's screen in a Flackle call.
 *
 * Android's screen capture (MediaProjection) draws the screen into an ImageReader; each frame is
 * turned into a JPEG and served on this phone only (127.0.0.1, behind a random secret path) to the
 * call page, which draws the frames into a canvas and shares that as its screen. Android shows its
 * own "sharing your screen" indicator, plus this app's notification with a Stop button.
 */
object ScreenCapture {
  @Volatile var listener: ((String) -> Unit)? = null
  private val frame = AtomicReference<ByteArray?>(null)
  private var projection: MediaProjection? = null
  private var display: VirtualDisplay? = null
  private var reader: ImageReader? = null
  private var thread: HandlerThread? = null
  private var server: ServerSocket? = null
  private var token: String = ""
  @Volatile private var running = false
  private var lastFrameAt = 0L
  var width = 0
    private set
  var height = 0
    private set
  const val FPS = 12

  val isRunning: Boolean get() = running

  fun url(): String = "http://127.0.0.1:${server?.localPort ?: 0}/$token/frame.jpg"

  fun begin(context: Context, resultCode: Int, data: Intent): Boolean {
    end(false)
    val mpm = context.getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
    val p = mpm.getMediaProjection(resultCode, data) ?: return false
    projection = p

    val wm = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
    val metrics = DisplayMetrics()
    wm.defaultDisplay.getRealMetrics(metrics)
    // At most 1280 pixels on the long side: sharp enough to read, light enough to send.
    val scale = minOf(1f, 1280f / max(metrics.widthPixels, metrics.heightPixels))
    width = ((metrics.widthPixels * scale).roundToInt() / 2) * 2
    height = ((metrics.heightPixels * scale).roundToInt() / 2) * 2

    val t = HandlerThread("FlackleScreenShare").also { it.start() }
    thread = t
    val handler = Handler(t.looper)
    p.registerCallback(object : MediaProjection.Callback() {
      override fun onStop() {
        end(true)
      }
    }, Handler(Looper.getMainLooper()))

    val r = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2)
    reader = r
    r.setOnImageAvailableListener({ ir ->
      val image = try { ir.acquireLatestImage() } catch (e: Exception) { null } ?: return@setOnImageAvailableListener
      try {
        val now = System.currentTimeMillis()
        if (now - lastFrameAt < 1000L / FPS) return@setOnImageAvailableListener
        lastFrameAt = now
        val plane = image.planes[0]
        val pixelStride = plane.pixelStride
        val rowPadding = plane.rowStride - pixelStride * width
        val full = Bitmap.createBitmap(width + rowPadding / pixelStride, height, Bitmap.Config.ARGB_8888)
        full.copyPixelsFromBuffer(plane.buffer)
        val bmp = if (full.width != width) Bitmap.createBitmap(full, 0, 0, width, height).also { full.recycle() } else full
        val out = ByteArrayOutputStream(64 * 1024)
        bmp.compress(Bitmap.CompressFormat.JPEG, 60, out)
        bmp.recycle()
        frame.set(out.toByteArray())
      } catch (e: Exception) {
      } finally {
        image.close()
      }
    }, handler)

    display = p.createVirtualDisplay("FlackleScreenShare", width, height, metrics.densityDpi, DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, r.surface, null, handler)

    val bytes = ByteArray(18)
    SecureRandom().nextBytes(bytes)
    token = bytes.joinToString("") { "%02x".format(it) }
    startServer()
    running = true
    return true
  }

  fun end(notify: Boolean) {
    val was = running
    running = false
    try { display?.release() } catch (e: Exception) {}
    display = null
    try { reader?.close() } catch (e: Exception) {}
    reader = null
    try { projection?.stop() } catch (e: Exception) {}
    projection = null
    thread?.quitSafely()
    thread = null
    frame.set(null)
    // The page asks a few more times and gets "gone", then stops sharing; close the server after.
    val s = server
    server = null
    Thread {
      try { Thread.sleep(3000) } catch (e: Exception) {}
      try { s?.close() } catch (e: Exception) {}
    }.start()
    if (was && notify) listener?.invoke("stopped")
  }

  private fun startServer() {
    val s = ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"))
    server = s
    Thread {
      while (!s.isClosed) {
        val c = try { s.accept() } catch (e: Exception) { break }
        Thread { serve(c) }.start()
      }
    }.apply { isDaemon = true }.start()
  }

  private fun serve(c: Socket) {
    c.use { sock ->
      try {
        sock.soTimeout = 5000
        val input = sock.getInputStream().bufferedReader()
        val line = input.readLine() ?: return
        // Read (and ignore) the headers.
        while (true) {
          val h = input.readLine() ?: break
          if (h.isEmpty()) break
        }
        val parts = line.split(" ")
        val method = parts.getOrNull(0) ?: ""
        val path = (parts.getOrNull(1) ?: "").substringBefore("?")
        val cors = "Access-Control-Allow-Origin: *\r\nAccess-Control-Allow-Private-Network: true\r\nAccess-Control-Allow-Methods: GET, OPTIONS\r\nAccess-Control-Allow-Headers: *\r\nCache-Control: no-store\r\nConnection: close\r\n"
        val out = sock.getOutputStream()
        if (method == "OPTIONS") {
          out.write("HTTP/1.1 204 No Content\r\n${cors}Content-Length: 0\r\n\r\n".toByteArray())
        } else if (path != "/$token/frame.jpg") {
          out.write("HTTP/1.1 404 Not Found\r\n${cors}Content-Length: 0\r\n\r\n".toByteArray())
        } else if (!running) {
          out.write("HTTP/1.1 410 Gone\r\n${cors}Content-Length: 0\r\n\r\n".toByteArray())
        } else {
          val f = frame.get()
          if (f == null) {
            out.write("HTTP/1.1 204 No Content\r\n${cors}Content-Length: 0\r\n\r\n".toByteArray())
          } else {
            out.write("HTTP/1.1 200 OK\r\n${cors}Content-Type: image/jpeg\r\nContent-Length: ${f.size}\r\n\r\n".toByteArray())
            out.write(f)
          }
        }
        out.flush()
      } catch (e: Exception) {
      }
    }
  }
}

/** Keeps screen capture allowed (Android requires a foreground service for it). */
class ScreenShareService : Service() {
  companion object {
    const val EXTRA_CODE = "code"
    const val EXTRA_DATA = "data"
    const val ACTION_STOP = "expo.modules.keepalive.STOP_SCREEN_SHARE"
    const val CHANNEL_ID = "screen_share"
    const val NOTIFICATION_ID = 4713
    @Volatile var onStarted: ((Boolean) -> Unit)? = null
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == ACTION_STOP) {
      ScreenCapture.end(true)
      stopSelf()
      return START_NOT_STICKY
    }
    val notification = buildNotification()
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION)
      } else {
        startForeground(NOTIFICATION_ID, notification)
      }
    } catch (e: Exception) {
      onStarted?.invoke(false)
      onStarted = null
      stopSelf()
      return START_NOT_STICKY
    }
    val code = intent?.getIntExtra(EXTRA_CODE, 0) ?: 0
    @Suppress("DEPRECATION")
    val data: Intent? = if (Build.VERSION.SDK_INT >= 33) intent?.getParcelableExtra(EXTRA_DATA, Intent::class.java) else intent?.getParcelableExtra(EXTRA_DATA)
    val ok = try {
      data != null && ScreenCapture.begin(this, code, data)
    } catch (e: Exception) {
      false
    }
    onStarted?.invoke(ok)
    onStarted = null
    if (!ok) stopSelf()
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    ScreenCapture.end(true)
    super.onDestroy()
  }

  private fun buildNotification(): Notification {
    val manager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.getNotificationChannel(CHANNEL_ID) == null) {
      val channel = NotificationChannel(CHANNEL_ID, "Screen sharing", NotificationManager.IMPORTANCE_LOW)
      channel.description = "Shown while you share your screen in a call."
      manager.createNotificationChannel(channel)
    }
    val stop = PendingIntent.getService(this, 1, Intent(this, ScreenShareService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    val launch = packageManager.getLaunchIntentForPackage(packageName)
    val open = if (launch != null) PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT) else null
    var icon = resources.getIdentifier("notification_icon", "drawable", packageName)
    if (icon == 0) icon = applicationInfo.icon
    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setContentTitle("Sharing your screen")
      .setContentText("Everyone in the call can see your screen.")
      .setSmallIcon(icon)
      .setOngoing(true)
      .setContentIntent(open)
      .addAction(0, "Stop sharing", stop)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .build()
  }
}
