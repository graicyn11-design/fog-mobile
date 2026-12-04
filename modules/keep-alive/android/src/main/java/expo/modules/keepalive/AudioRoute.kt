package expo.modules.keepalive

import android.content.Context
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build

/** Where call sound plays: the loudspeaker, the earpiece, Bluetooth, or Android's choice. */
object AudioRoute {
  private fun manager(context: Context) = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager

  private fun matches(route: String, type: Int): Boolean = when (route) {
    "speaker" -> type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
    "earpiece" -> type == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE
    "bluetooth" -> type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO || (Build.VERSION.SDK_INT >= 31 && (type == AudioDeviceInfo.TYPE_BLE_HEADSET || type == AudioDeviceInfo.TYPE_BLE_SPEAKER))
    "wired" -> type == AudioDeviceInfo.TYPE_WIRED_HEADSET || type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES || type == AudioDeviceInfo.TYPE_USB_HEADSET
    else -> false
  }

  fun set(context: Context, route: String): Boolean {
    val am = manager(context)
    return try {
      if (Build.VERSION.SDK_INT >= 31) {
        if (route == "auto") {
          am.clearCommunicationDevice()
          true
        } else {
          val dev = am.availableCommunicationDevices.firstOrNull { matches(route, it.type) } ?: return false
          am.setCommunicationDevice(dev)
        }
      } else {
        when (route) {
          "speaker" -> { am.stopBluetoothSco(); am.isBluetoothScoOn = false; am.isSpeakerphoneOn = true }
          "earpiece", "wired" -> { am.stopBluetoothSco(); am.isBluetoothScoOn = false; am.isSpeakerphoneOn = false }
          "bluetooth" -> { am.isSpeakerphoneOn = false; am.startBluetoothSco(); am.isBluetoothScoOn = true }
          else -> { am.stopBluetoothSco(); am.isBluetoothScoOn = false; am.isSpeakerphoneOn = false }
        }
        true
      }
    } catch (e: Exception) {
      false
    }
  }

  /** The routes this phone has right now (speaker, earpiece, bluetooth, wired). */
  fun available(context: Context): List<String> {
    val am = manager(context)
    val types: List<Int> = if (Build.VERSION.SDK_INT >= 31) am.availableCommunicationDevices.map { it.type }
      else am.getDevices(AudioManager.GET_DEVICES_OUTPUTS).map { it.type }
    return listOf("speaker", "earpiece", "bluetooth", "wired").filter { r -> types.any { matches(r, it) } }
  }
}
