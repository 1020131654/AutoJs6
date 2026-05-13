package org.autojs.autojs.pluginclient

import android.content.Context
import androidx.annotation.AnyThread
import io.reactivex.Observable
import io.reactivex.schedulers.Schedulers
import io.reactivex.subjects.BehaviorSubject
import io.reactivex.subjects.Subject
import org.autojs.autojs.annotation.ScriptInterface
import org.autojs.autojs.core.pref.Pref
import org.autojs.autojs.pluginclient.JsonSocket.HANDSHAKE_TIMEOUT
import org.autojs.autojs.runtime.ScriptRuntime
import org.autojs.autojs.util.ThreadUtils
import java.io.File
import java.io.IOException
import java.net.ServerSocket
import java.net.SocketException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean

/**
 * 开发插件服务
 */
class DevPluginService(val context: Context) {

    class State @JvmOverloads constructor(private val state: Int, val exception: Throwable? = null) {
        fun isDisconnected() = state == DISCONNECTED
        fun isConnecting() = state == CONNECTING
        fun isConnected() = state == CONNECTED

        companion object {
            const val DISCONNECTED = 0
            const val CONNECTING = 1
            const val CONNECTED = 2
        }
    }

    object Port {
        const val PC_SERVER = 6347
        const val AJ_SERVER = 7347
    }

    val responseHandler = DevPluginResponseHandler(context, File(context.cacheDir, "remote_project"))

    val serverConnectionCount = BehaviorSubject.createDefault(0)
    val clientConnectionIpAddress = BehaviorSubject.createDefault(Pref.getServerAddress())

    @get:ScriptInterface
    @Volatile
    var jsonSocketClient: JsonSocketClient? = null
        private set

    @get:ScriptInterface
    @Volatile
    var jsonSocketServer: JsonSocketServer? = null
        private set

    val isJsonSocketClientConnected
        get() = jsonSocketClient?.isSocketReady == true

    val isServerSocketConnected
        get() = mServerSocket?.isClosed == false

    var isClientSocketNormallyClosed
        get() = JsonSocketClient.isClientSocketNormallyClosed
        set(state) {
            JsonSocketClient.isClientSocketNormallyClosed = state
        }

    var isServerSocketNormallyClosed
        get() = JsonSocketServer.isServerSocketNormallyClosed
        set(state) {
            JsonSocketServer.isServerSocketNormallyClosed = state
        }

    @Volatile
    private var mServerSocket: ServerSocket? = null

    private val mServerConnections = ConcurrentHashMap.newKeySet<JsonSocketServer>()

    private val mEnableLocalServerStarted = AtomicBoolean(false)

    fun disconnectJsonSocketClient() {
        try {
            jsonSocketClient?.switchOff()
        } catch (e: IOException) {
            e.printStackTrace()
        }
    }

    fun disconnectJsonSocketServer() {
        try {
            mServerConnections.toList().forEach { runCatching { it.close() } }
            mServerConnections.clear()
            serverConnectionCount.onNext(0)
            jsonSocketServer?.switchOff()
            JsonSocketServer.cxnState.onNext(State(State.DISCONNECTED))
        } catch (e: IOException) {
            e.printStackTrace()
        }
    }

    @AnyThread
    fun connectToRemoteServer(
        context: Context,
        host: String,
        ignoreExceptions: Boolean = false,
    ): Observable<JsonSocketClient> {
        if (isJsonSocketClientConnected) {
            return Observable.just(jsonSocketClient)
        }

        try {
            val endpoint = parseRemoteEndpoint(host, Port.PC_SERVER)
            val ip = endpoint.host
            val port = endpoint.port

            clientConnectionIpAddress.onNext("$ip ...")

            return Observable
                .just(JsonSocketClient(this, context, ip, port))
                .observeOn(Schedulers.newThread())
                .doOnNext { client ->
                    try {
                        this.jsonSocketClient = client
                        JsonSocketClient.activeInstanceId = client.instanceId

                        if (ThreadUtils.wait({ client.isSocketReady }, HANDSHAKE_TIMEOUT)) {
                            client
                                .subscribeMessage()
                                .monitorMessage()
                                .sayHello()
                        } else {
                            if (client.isExtensionVersionCheckFailed || client.hasErrorMessageOnHello) {
                                JsonSocketClient.addIntoHistory(ip)
                                client.switchOff()
                                return@doOnNext
                            }
                            if (!ignoreExceptions) {
                                client.onHandshakeTimeout()
                            } else {
                                client.switchOff()
                            }
                        }
                    } catch (e: IOException) {
                        if (!ignoreExceptions) {
                            client.onSocketError(e)
                        } else {
                            client.switchOff()
                        }
                    }
                }
        } catch (e: Exception) {
            e.printStackTrace()
            if (!ignoreExceptions) {
                ScriptRuntime.popException(e.message)
            }
        }
        return Observable.empty()
    }

    private fun parseRemoteEndpoint(input: String, defaultPort: Int): RemoteEndpoint {
        val s = input.trim()
        if (s.startsWith("[") && s.contains("]")) {
            val end = s.indexOf(']')
            val hostPart = s.substring(1, end)
            val rest = s.substring(end + 1)
            if (rest.startsWith(":") && rest.length > 1) {
                val port = rest.substring(1).toInt()
                return RemoteEndpoint(hostPart, port)
            }
            return RemoteEndpoint(hostPart, defaultPort)
        }
        val colonCount = s.count { it == ':' }
        if (colonCount == 1) {
            val i = s.lastIndexOf(':')
            val hostPart = s.substring(0, i)
            val portPart = s.substring(i + 1)
            val port = portPart.toInt()
            return RemoteEndpoint(hostPart, port)
        }
        return RemoteEndpoint(s, defaultPort)
    }

    private data class RemoteEndpoint(val host: String, val port: Int)

    @AnyThread
    fun enableLocalServer(): Observable<JsonSocketServer> {
        return Observable
            .create<JsonSocketServer> { emitter ->
                if (!mEnableLocalServerStarted.compareAndSet(false, true)) {
                    jsonSocketServer?.let { emitter.onNext(it) }
                    emitter.onComplete()
                    return@create
                }

                JsonSocketServer(this, Port.AJ_SERVER).also {
                    this.jsonSocketServer = it
                    it.setStateConnected()
                    emitter.onNext(it)
                }

                try {
                    while (true) {
                        val ss = JsonSocketServer.serverSocket
                        mServerSocket = ss
                        if (ss == null || ss.isClosed) break
                        try {
                            val acceptedSocket = ss.accept()
                            val conn = JsonSocketServer(this, Port.AJ_SERVER).apply {
                                setSocket(acceptedSocket)
                                subscribeMessage()
                                monitorMessage()
                                sayHello()
                            }
                            mServerConnections.add(conn)
                            serverConnectionCount.onNext(mServerConnections.size)
                            emitter.onNext(conn)
                        } catch (e: SocketException) {
                            if ((e.message ?: "").contains("Socket closed", true)) {
                                break
                            }
                            emitter.onError(e)
                            return@create
                        }
                    }
                    emitter.onComplete()
                } finally {
                    mEnableLocalServerStarted.set(false)
                }
            }
            .subscribeOn(Schedulers.io())
    }

    internal fun onServerClientDisconnected(conn: JsonSocketServer) {
        mServerConnections.remove(conn)
        serverConnectionCount.onNext(mServerConnections.size)
    }

    @AnyThread
    fun print(log: String?) {
        jsonSocketClient?.writeLog(log)
        mServerConnections.forEach { it.writeLog(log) }
    }

    companion object {
        const val TYPE_HELLO = "hello"
        const val TYPE_COMMAND = "command"
        const val TYPE_BYTES_COMMAND = "bytes_command"

        fun setState(cxn: Subject<State?>, state: Int) {
            cxn.onNext(State(state))
        }

        fun setState(cxn: Subject<State?>, state: Int, e: Throwable?) {
            cxn.onNext(State(state, e))
        }
    }
}