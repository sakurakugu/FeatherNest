package com.sakurakugu.feathernest.plugins;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Intent;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.sakurakugu.feathernest.push.PhonePushService;

@CapacitorPlugin(name = "PhonePush", permissions = {
    @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
})
public class PhonePushPlugin extends Plugin {
    @PluginMethod
    public void getDeviceName(PluginCall call) {
        String brand = Build.BRAND.trim();
        String model = Build.MODEL.trim();
        boolean includesBrand = model.regionMatches(true, 0, brand, 0, brand.length());
        JSObject result = new JSObject();
        result.put("name", includesBrand ? model : brand + " " + model);
        call.resolve(result);
    }

    @PluginMethod
    public void checkAccess(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && call.getBoolean("request", false) && !allowed()) {
            requestPermissionForAlias("notifications", call, "permissionResult");
            return;
        }
        permissionResult(call);
    }

    private boolean allowed() {
        return getContext().getSystemService(NotificationManager.class).areNotificationsEnabled();
    }

    @PermissionCallback
    private void permissionResult(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", allowed());
        call.resolve(result);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            android.net.Uri.parse("package:" + getContext().getPackageName()));
        if (Build.VERSION.SDK_INT >= 26) {
            intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
        }
        getActivity().startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void configure(PluginCall call) {
        Intent intent = new Intent(getContext(), PhonePushService.class);
        String token = call.getString("token");
        String url = call.getString("url");
        if (token == null || url == null || !allowed()) {
            getContext().stopService(intent);
            call.resolve();
            return;
        }
        intent.putExtra("url", url).putExtra("token", token).putExtra("key", call.getString("key"));
        try {
            ContextCompat.startForegroundService(getContext(), intent);
            call.resolve();
        } catch (RuntimeException error) {
            call.reject("无法启动手机推送服务", error);
        }
    }
}
