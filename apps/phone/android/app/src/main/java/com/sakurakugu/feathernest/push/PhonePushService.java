package com.sakurakugu.feathernest.push;

import android.app.Service;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.Log;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

public final class PhonePushService extends Service {
    private static final String TAG = "PhonePush";
    private final Handler main = new Handler(Looper.getMainLooper());
    private PhoneNotifications notifications;
    private SharedPreferences progress;
    private volatile Subscription active;

    @Override
    public void onCreate() {
        super.onCreate();
        progress = getSharedPreferences("phone_push_progress", MODE_PRIVATE);
        notifications = new PhoneNotifications(this);
        startForeground(PhoneNotifications.SERVICE_ID, notifications.status("正在连接消息服务"));
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            stopSelf();
            return START_NOT_STICKY;
        }
        String url = intent.getStringExtra("url");
        String token = intent.getStringExtra("token");
        String key = intent.getStringExtra("key");
        if (active != null) {
            // 每次应用回前台都会同步开关，只让系统保留最后一次启动请求。
            stopSelf(active.startId);
            if (active.url.equals(url) && active.token.equals(token) && active.key.equals(key)) {
                active.startId = startId;
                return START_REDELIVER_INTENT;
            }
            disconnect();
        }
        active = new Subscription(url, token, key, startId);
        active.start();
        return START_REDELIVER_INTENT;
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
        disconnect();
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }

    private final class Subscription extends Thread {
        private final String url;
        private final String token;
        private final String key;
        private int startId;
        private volatile HttpURLConnection connection;
        private int retrySeconds = 2;

        Subscription(String url, String token, String key, int startId) {
            super("PhonePushStream");
            this.url = url;
            this.token = token;
            this.key = key;
            this.startId = startId;
        }

        private void updateStatus(String text) {
            main.post(() -> {
                if (active == this) notifications.updateStatus(text);
            });
        }

        @Override
        public void run() {
            while (active == this) {
                try {
                    receive();
                } catch (IOException | JSONException error) {
                    if (active == this) Log.w(TAG, "推送连接中断：" + error.getClass().getSimpleName());
                } finally {
                    if (connection != null) connection.disconnect();
                    connection = null;
                }
                if (active != this) return;
                updateStatus("连接中断，等待重试");
                try {
                    Thread.sleep(retrySeconds * 1000L);
                } catch (InterruptedException stopped) {
                    return;
                }
                retrySeconds = Math.min(retrySeconds * 2, 120);
            }
        }

        private void receive() throws IOException, JSONException {
            connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(75000);
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setRequestProperty("Accept", "text/event-stream");
            connection.setRequestProperty("Accept-Encoding", "identity");
            connection.setRequestProperty("Authorization", "Bearer " + token);
            String cursor = progress.getString(key, null);
            if (cursor != null) connection.setRequestProperty("Last-Event-ID", cursor);
            int code = connection.getResponseCode();
            if (code == 401 || code == 403) {
                Log.i(TAG, "手机会话已失效，停止接收");
                main.post(() -> {
                    if (active == this) stopSelf();
                });
                return;
            }
            String type = connection.getContentType();
            if (code != 200 || type == null || !type.startsWith("text/event-stream")) {
                Log.w(TAG, "订阅失败，响应码：" + code);
                return;
            }
            try (BufferedReader input = new BufferedReader(new InputStreamReader(
                    connection.getInputStream(), StandardCharsets.UTF_8))) {
                String id = null;
                String line;
                while (active == this && (line = input.readLine()) != null) {
                    if (line.startsWith("id: ")) {
                        id = line.substring(4);
                    } else if (line.startsWith("data: ") && id != null) {
                        JSONObject data = new JSONObject(line.substring(6));
                        if (active != this) return;
                        if (data.length() == 0) {
                            retrySeconds = 2;
                            updateStatus("正在接收消息");
                            Log.i(TAG, "手机推送已连接");
                        } else {
                            notifications.show(id, data);
                            Log.i(TAG, "已显示通知：" + data.getString("icon"));
                        }
                        progress.edit().clear().putString(key, id).apply();
                        id = null;
                    }
                }
            }
        }
    }
}
