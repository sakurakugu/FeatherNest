package com.sakurakugu.feathernest.push;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.drawable.Drawable;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import com.sakurakugu.feathernest.R;
import org.json.JSONException;
import org.json.JSONObject;

final class PhoneNotifications {
    static final int SERVICE_ID = 1;
    private static final String SERVICE = "push_connection";
    private static final String MESSAGES = "push_messages";
    private final Context context;
    private final NotificationManager manager;
    private final PendingIntent openApp;

    PhoneNotifications(Context context) {
        this.context = context;
        manager = context.getSystemService(NotificationManager.class);
        Intent launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        openApp = PendingIntent.getActivity(context, 0, launch, PendingIntent.FLAG_IMMUTABLE);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel service = new NotificationChannel(SERVICE, "后台连接", NotificationManager.IMPORTANCE_LOW);
            service.setSound(null, null);
            service.setShowBadge(false);
            manager.createNotificationChannel(service);
            manager.createNotificationChannel(new NotificationChannel(MESSAGES, "消息提醒", NotificationManager.IMPORTANCE_HIGH));
        }
    }

    Notification status(String text) {
        return new NotificationCompat.Builder(context, SERVICE)
            // Android 12 起可能延迟显示前台服务通知，首次连接和后续状态更新都要求立即显示。
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setSmallIcon(R.drawable.ic_push_bell)
            .setContentTitle("栖羽")
            .setContentText(text)
            .setContentIntent(openApp)
            .setOngoing(true)
            .setSilent(true)
            .setShowWhen(false)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build();
    }

    void updateStatus(String text) {
        manager.notify(SERVICE_ID, status(text));
    }

    // 部分系统会将小图标替换为应用图标，卡片右侧再显示一份彩色分类图标。
    private Bitmap largeIcon(int resource, int color) {
        int size = Math.round(48 * context.getResources().getDisplayMetrics().density);
        Bitmap bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setColor(color);
        canvas.drawCircle(size / 2f, size / 2f, size / 2f, paint);
        Drawable icon = context.getDrawable(resource);
        int inset = size / 5;
        icon.setBounds(inset, inset, size - inset, size - inset);
        icon.draw(canvas);
        return bitmap;
    }

    boolean canShow() {
        if (!manager.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT < 26) return true;
        NotificationChannel channel = manager.getNotificationChannel(MESSAGES);
        return channel != null && channel.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    void show(String id, JSONObject message) throws JSONException {
        int resource;
        int color;
        String category = message.getString("icon");
        String symbol;
        switch (category) {
            case "todo":
                resource = R.drawable.ic_push_todo;
                color = 0xff168463;
                symbol = "\u2713 ";
                break;
            case "alert":
                resource = R.drawable.ic_push_alert;
                color = 0xffc43c36;
                symbol = "\u26a0 ";
                break;
            case "chat":
                resource = R.drawable.ic_push_chat;
                color = 0xff326ad3;
                symbol = "\u270e ";
                break;
            case "server":
                resource = R.drawable.ic_push_server;
                color = 0xff7055b6;
                symbol = "\u25a4 ";
                break;
            case "mail":
                resource = R.drawable.ic_push_mail;
                color = 0xff0c8199;
                symbol = "\u2709 ";
                break;
            default:
                resource = R.drawable.ic_push_bell;
                color = 0xffbe701b;
                symbol = "\u2666 ";
                break;
        }
        String content = message.getString("content");
        Notification notification = new NotificationCompat.Builder(context, MESSAGES)
            .setSmallIcon(resource)
            .setLargeIcon(largeIcon(resource, color))
            .setColor(color)
            // 小米等系统会在折叠时隐藏大小图标，标题仍保留分类标记。
            .setGroup("push_" + category)
            .setContentTitle(symbol + message.getString("title"))
            .setContentText(content)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(content))
            .setContentIntent(openApp)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setOnlyAlertOnce(true)
            .setAutoCancel(true)
            .build();
        manager.notify(id, 2, notification);
    }
}
