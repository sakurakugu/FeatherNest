package com.sakurakugu.feathernest.push;

import android.app.Service;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

public final class PhonePushService extends Service {
    private static final String TAG = "PhonePush";
    private static final int INITIAL_RETRY_SECONDS = 2;
    private static final int MAX_RETRY_SECONDS = 300;
    private static final int INITIAL_HEARTBEAT_SECONDS = 120;
    private static final int HEARTBEAT_STEP_SECONDS = 60;
    private static final String HEARTBEAT_PREFIX = ": keepalive ";
    private final Handler main = new Handler(Looper.getMainLooper());
    private PhoneNotifications notifications;
    private SharedPreferences progress;
    private ConnectivityManager connectivity;
    private Network network;
    private String url;
    private String token;
    private String key;
    private int lastStartId;
    private String status = "正在连接消息服务";
    private volatile Subscription active;

    // 网络切换与服务启停统一在主线程处理，旧网络迟到的断开事件不能取消新连接。
    private final ConnectivityManager.NetworkCallback networkCallback = new ConnectivityManager.NetworkCallback() {
        @Override
        public void onAvailable(Network available) {
            main.post(() -> {
                if (available.equals(network)) return;
                network = available;
                Log.i(TAG, "默认网络可用，重新订阅推送");
                reconnect();
            });
        }

        @Override
        public void onLost(Network lost) {
            main.post(() -> {
                if (!lost.equals(network)) return;
                network = null;
                Log.i(TAG, "默认网络断开，暂停推送重试");
                reconnect();
            });
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        progress = getSharedPreferences("phone_push_progress", MODE_PRIVATE);
        notifications = new PhoneNotifications(this);
        startForeground(PhoneNotifications.SERVICE_ID, notifications.status(status));
        Log.i(TAG, "推送前台服务已启动，已请求立即显示连接状态");
        connectivity = getSystemService(ConnectivityManager.class);
        connectivity.registerDefaultNetworkCallback(networkCallback);
        network = connectivity.getActiveNetwork();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String url = intent == null ? null : intent.getStringExtra("url");
        String token = intent == null ? null : intent.getStringExtra("token");
        String key = intent == null ? null : intent.getStringExtra("key");
        if (url == null || token == null || key == null) {
            this.token = null;
            disconnect();
            stopSelf();
            return START_NOT_STICKY;
        }
        if (lastStartId != 0) {
            // 每次应用回前台都会同步开关，只让系统保留最后一次启动请求。
            stopSelf(lastStartId);
        }
        lastStartId = startId;
        if (!url.equals(this.url) || !token.equals(this.token) || !key.equals(this.key)) {
            this.url = url;
            this.token = token;
            this.key = key;
            reconnect();
        }
        return START_REDELIVER_INTENT;
    }

    private void setStatus(String text) {
        if (text.equals(status)) return;
        status = text;
        notifications.updateStatus(text);
    }

    private void reconnect() {
        disconnect();
        if (token == null) return;
        if (network == null) {
            setStatus("网络已断开，等待恢复");
            return;
        }
        setStatus("正在连接消息服务");
        active = new Subscription(url, token, key, heartbeatLimit(connectivity.getNetworkCapabilities(network)));
        active.start();
    }

    private static int heartbeatLimit(NetworkCapabilities capabilities) {
        if (capabilities == null) return INITIAL_HEARTBEAT_SECONDS;
        if (capabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) return 180;
        if (capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) return 300;
        return INITIAL_HEARTBEAT_SECONDS;
    }

    private void disconnect() {
        Subscription previous = active;
        active = null;
        if (previous != null) {
            previous.interrupt();
            HttpURLConnection connection = previous.connection;
            if (connection != null) new Thread(connection::disconnect).start();
        }
    }

    @Override
    public void onDestroy() {
        connectivity.unregisterNetworkCallback(networkCallback);
        token = null;
        disconnect();
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }

    private final class Subscription extends Thread {
        private final String url;
        private final String token;
        private final String key;
        private final int networkLimit;
        private int heartbeatLimit;
        private int intervalSeconds;
        private int heartbeatsAtLimit;
        private volatile HttpURLConnection connection;
        private int retrySeconds = INITIAL_RETRY_SECONDS;

        Subscription(String url, String token, String key, int networkLimit) {
            super("PhonePushStream");
            this.url = url;
            this.token = token;
            this.key = key;
            this.networkLimit = networkLimit;
            this.heartbeatLimit = networkLimit;
        }

        private void updateStatus(String text) {
            main.post(() -> {
                if (active == this) setStatus(text);
            });
        }

        private void saveCursor(String id) {
            // 与网络切换串行处理；游标只前进不后退，旧连接晚到的保存不会覆盖新进度。
            main.post(() -> {
                if (cursorValue(id) <= cursorValue(progress.getString(key, null))) return;
                // 同步落盘，避免服务被系统停止时丢掉最后进度导致重连后重复提醒。
                progress.edit().putString(key, id).commit();
            });
        }

        private long cursorValue(String id) {
            if (id == null) return -1;
            try {
                int dash = id.indexOf('-');
                if (dash <= 0) return -1;
                return Long.parseLong(id.substring(0, dash)) * 1000L + Long.parseLong(id.substring(dash + 1));
            } catch (NumberFormatException error) {
                return -1;
            }
        }

        @Override
        public void run() {
            while (active == this) {
                intervalSeconds = 0;
                heartbeatsAtLimit = 0;
                boolean timedOut = false;
                try {
                    if (!receive()) return;
                } catch (IOException | JSONException error) {
                    timedOut = error instanceof SocketTimeoutException;
                    if (active == this) Log.w(TAG, "推送连接中断：" + error.getClass().getSimpleName());
                } finally {
                    if (connection != null) connection.disconnect();
                    connection = null;
                }
                if (active != this) return;
                // 仅已握手的连接参与调整。新间隔不稳时回退一档，稳定后在自然重连时解除限制。
                if (intervalSeconds > 0) {
                    heartbeatLimit = !timedOut && heartbeatsAtLimit >= 2
                            ? networkLimit : Math.max(INITIAL_HEARTBEAT_SECONDS, intervalSeconds - HEARTBEAT_STEP_SECONDS);
                }
                updateStatus("连接中断，等待重试");
                Log.i(TAG, "推送将在 " + retrySeconds + " 秒后重试，心跳上限 " + heartbeatLimit + " 秒");
                try {
                    Thread.sleep(retrySeconds * 1000L);
                } catch (InterruptedException stopped) {
                    return;
                }
                retrySeconds = Math.min(retrySeconds * 2, MAX_RETRY_SECONDS);
            }
        }

        private void onHeartbeat(String line) throws IOException {
            int next;
            try {
                next = Integer.parseInt(line.substring(HEARTBEAT_PREFIX.length()));
            } catch (NumberFormatException error) {
                throw new IOException("心跳间隔格式错误", error);
            }
            if (next < INITIAL_HEARTBEAT_SECONDS || next > heartbeatLimit || next % HEARTBEAT_STEP_SECONDS != 0) {
                throw new IOException("心跳间隔超出范围");
            }
            if (intervalSeconds == heartbeatLimit) heartbeatsAtLimit++;
            if (next != intervalSeconds) Log.i(TAG, "推送心跳调整为 " + next + " 秒");
            intervalSeconds = next;
            retrySeconds = INITIAL_RETRY_SECONDS;
        }

        // 串行通知先领取再显示，防止迟到的消息在多台手机上同时弹出。
        private boolean claim(String ticket) throws IOException {
            if (!notifications.canShow()) return false;
            String id = java.util.UUID.fromString(ticket).toString();
            HttpURLConnection request = (HttpURLConnection) new URL(new URL(url), "claim/" + id).openConnection();
            try {
                request.setInstanceFollowRedirects(false);
                request.setConnectTimeout(3000);
                request.setReadTimeout(5000);
                request.setRequestMethod("POST");
                request.setRequestProperty("Authorization", "Bearer " + token);
                return request.getResponseCode() == 204;
            } finally {
                request.disconnect();
            }
        }

        // 仅在订阅仍可重试时返回 true。
        private boolean receive() throws IOException, JSONException {
            connection = (HttpURLConnection) new URL(url).openConnection();
            if (active != this) return false;
            connection.setConnectTimeout(15000);
            // 同一连接内服务端逐步延长心跳，按本次协商的上限额外预留一分钟。
            connection.setReadTimeout((heartbeatLimit + 60) * 1000);
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setRequestProperty("Accept", "text/event-stream");
            connection.setRequestProperty("Accept-Encoding", "identity");
            connection.setRequestProperty("X-Phone-Claim", "1");
            connection.setRequestProperty("X-Phone-Heartbeat-Max", Integer.toString(heartbeatLimit));
            connection.setRequestProperty("Authorization", "Bearer " + token);
            String cursor = progress.getString(key, null);
            if (cursor != null) connection.setRequestProperty("Last-Event-ID", cursor);
            int code = connection.getResponseCode();
            if (active != this) return false;
            if (code == 401 || code == 403) {
                Log.i(TAG, "手机会话已失效，停止接收");
                main.post(() -> {
                    if (active == this) {
                        PhonePushService.this.token = null;
                        stopSelf();
                    }
                });
                return false;
            }
            String type = connection.getContentType();
            if (code != 200 || type == null || !type.startsWith("text/event-stream")) {
                Log.w(TAG, "订阅失败，响应码：" + code);
                return true;
            }
            try (BufferedReader input = new BufferedReader(new InputStreamReader(
                    connection.getInputStream(), StandardCharsets.UTF_8))) {
                long connectedAt = SystemClock.elapsedRealtime();
                String id = null;
                String line;
                while (active == this && (line = input.readLine()) != null) {
                    // 首帧只是握手。收到心跳或持续收消息满一个心跳周期后，才恢复最短重试间隔。
                    if (line.startsWith(HEARTBEAT_PREFIX)) {
                        onHeartbeat(line);
                    } else if (line.startsWith("id: ")) {
                        id = line.substring(4);
                    } else if (line.startsWith("data: ") && id != null) {
                        JSONObject data = new JSONObject(line.substring(6));
                        if (active != this) return false;
                        if (data.length() == 0) {
                            intervalSeconds = INITIAL_HEARTBEAT_SECONDS;
                            updateStatus("正在接收消息");
                            Log.i(TAG, "手机推送已连接，心跳上限 " + heartbeatLimit + " 秒");
                        } else if (data.has("ticket") && !claim(data.getString("ticket"))) {
                            Log.i(TAG, "手机通知未领取，跳过显示");
                        } else {
                            notifications.show(id, data);
                            if (SystemClock.elapsedRealtime() - connectedAt >= intervalSeconds * 1000L) {
                                retrySeconds = INITIAL_RETRY_SECONDS;
                            }
                            Log.i(TAG, "已显示通知：" + data.getString("icon"));
                        }
                        if (!id.equals(cursor)) {
                            saveCursor(id);
                            cursor = id;
                        }
                        id = null;
                    }
                }
            }
            return true;
        }
    }
}
