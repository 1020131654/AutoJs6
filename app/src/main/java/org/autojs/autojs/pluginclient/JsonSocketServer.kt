package org.autojs.autojs.pluginclient

import android.util.Log
import androidx.annotation.MainThread
import androidx.annotation.WorkerThread
import com.google.gson.JsonElement
import java.io.IOException
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket

class JsonSocketServer(service: DevPluginService?, port: Int) : JsonSocket(service) {

    private var mSocket: Socket? = null

    init {
        try {
            setStateConnecting()
            if (!isServerSocketSetUp) {
                // 绑定到 0.0.0.0 以支持局域网访问
                serverSocket = ServerSocket(port, 50, InetAddress.getByName("0.0.0.0"))
            }
        } catch (e: IOException) {
            Log.e(TAG, "Failed to start server", e)
        }
    }

    override fun isSocketReady(): Boolean {
        val s = mSocket ?: return false
        return s.isConnected && !s.isClosed
    }

    private val isServerSocketSetUp
        get() = serverSocket != null && !serverSocket!!.isClosed

    override fun getSocket() = mSocket

    override fun setSocket(socket: Socket) = also { mSocket = socket }

    @Throws(IOException::class)
    override fun switchOff() {
        serverSocket?.close()
        serverSocket = null
        close()
        setStateDisconnected()
        isServerSocketNormallyClosed = true
    }

    @Throws(IOException::class)
    override fun close() {
        mSocket?.close()
        mSocket = null
    }

    override fun monitorMessage() = also { super.monitorMessage(mSocket, this) }

    @MainThread
    override fun onSocketData(element: JsonElement) {
        try {
            if (!element.isJsonObject) {
                onSocketError(Exception("Not a JSON object"))
                return
            }
            val obj = element.asJsonObject
            val typeElement = obj["type"]
            if (typeElement == null || !typeElement.isJsonPrimitive) {
                return
            }
            val type = typeElement.asString
            when (type) {
                TYPE_HELLO -> setStateConnected()
                TYPE_BYTES_COMMAND -> {
                    val md5 = obj["md5"].asString
                    val bytes = sBytes.remove(md5)
                    if (bytes != null) {
                        handleBytes(obj, bytes)
                    } else {
                        sRequiredBytesCommands[md5] = obj
                    }
                }
                else -> service.responseHandler.handle(obj)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error handling socket data", e)
        }
    }

    @WorkerThread
    override fun onSocketData(bytes: Bytes) {
        val command = sRequiredBytesCommands.remove(bytes.md5)
        if (command != null) {
            handleBytes(command, bytes)
        } else {
            sBytes[bytes.md5] = bytes
        }
    }

    @MainThread
    override fun onSocketError(e: Throwable) {
        Log.w(TAG, "Socket error", e)
        try {
            close()
        } catch (ex: Exception) {
            Log.e(TAG, "Error closing socket", ex)
        }
        service.onServerClientDisconnected(this)
    }

    override fun setStateConnected() = also { setState(cxnState, DevPluginService.State.CONNECTED) }

    private fun setStateConnecting() = also { setState(cxnState, DevPluginService.State.CONNECTING) }

    private fun setStateDisconnected() = also { setState(cxnState, DevPluginService.State.DISCONNECTED) }

    companion object {
        private const val TAG = "JsonSocketServer"
        val cxnState = io.reactivex.subjects.BehaviorSubject.createDefault(
            DevPluginService.State(DevPluginService.State.DISCONNECTED)
        )
        var isServerSocketNormallyClosed = true
        var serverSocket: ServerSocket? = null
    }
}