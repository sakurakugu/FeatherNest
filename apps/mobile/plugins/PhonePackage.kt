package com.sakurakugu.feathernest

import android.Manifest
import android.app.AppOpsManager
import android.app.NotificationManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Process
import android.provider.Settings
import android.util.Log
import androidx.core.content.ContextCompat
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager
import com.sakurakugu.feathernest.push.PhonePushService

class PhonePackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(PhoneModule(context))
    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

class PhoneModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    override fun getName() = "NestPhone"

    // 只在验证期间加载供应商脚本，账号、密码和会话令牌均不传入页面。
    @ReactMethod
    fun verify(origin: String, html: String, promise: Promise) {
        val activity = ctx.currentActivity ?: return promise.reject("VERIFY","请在前台验证")
        activity.runOnUiThread {
            val view = android.webkit.WebView(activity)
            val dialog = android.app.Dialog(activity, android.R.style.Theme_Material_Light_NoActionBar)
            var finished = false
            view.settings.javaScriptEnabled = true
            view.settings.domStorageEnabled = true
            view.settings.allowFileAccess = false
            view.settings.allowContentAccess = false
            view.webViewClient = object : android.webkit.WebViewClient() {
                override fun shouldOverrideUrlLoading(v: android.webkit.WebView, req: android.webkit.WebResourceRequest): Boolean {
                    if (!req.isForMainFrame) return false
                    if (!finished && req.url.scheme == "nestverify") {
                        finished = true
                        val token = req.url.getQueryParameter("token")
                        if (token.isNullOrBlank()) promise.reject("VERIFY","验证失败，请重新尝试")
                        else promise.resolve(Arguments.createMap().apply {
                            putString("captcha_token",token)
                            putString("captcha_randstr",req.url.getQueryParameter("rand"))
                        })
                        dialog.dismiss()
                    }
                    return true
                }
            }
            dialog.setOnDismissListener {
                if (!finished) promise.reject("VERIFY","已取消验证")
                view.stopLoading()
                view.destroy()
            }
            dialog.setContentView(view)
            dialog.show()
            view.loadDataWithBaseURL(origin,html,"text/html","utf-8",null)
        }
    }

    @ReactMethod
    fun push(url: String, token: String, key: String, promise: Promise) {
        try {
            val intent = Intent(ctx, PhonePushService::class.java)
            if (token.isBlank()) ctx.stopService(intent)
            else {
                if (!ctx.getSystemService(NotificationManager::class.java).areNotificationsEnabled()) {
                    promise.reject("PERMISSION", "请在系统设置中允许通知")
                    return
                }
                ContextCompat.startForegroundService(ctx, intent.putExtra("url",url).putExtra("token",token).putExtra("key",key))
            }
            promise.resolve(null)
        } catch(e: Exception) { promise.reject("PUSH", "无法切换推送服务", e) }
    }

    private var picker: Promise? = null
    private var scanPromise: Promise? = null
    private var decode = false
    private val listener = object : BaseActivityEventListener() {
        override fun onActivityResult(activity: android.app.Activity, requestCode: Int, resultCode: Int, data: Intent?) {
            if (requestCode == 6242) {
                val result = scanPromise ?: return
                scanPromise = null
                if (resultCode == android.app.Activity.RESULT_OK) {
                    result.resolve(Arguments.createMap().apply {
                        putString("value", data?.getStringExtra("value"))
                        putString("source", data?.getStringExtra("source") ?: "camera")
                    })
                } else {
                    result.resolve(null)
                }
                return
            }
            if (requestCode != 6241) return
            val result = picker ?: return
            picker = null
            val uri = data?.data
            if (uri == null || resultCode != android.app.Activity.RESULT_OK) {
                result.resolve(null)
                return
            }
            val qr = decode
            Thread {
                try {
                    if (qr) {
                        val image = com.google.mlkit.vision.common.InputImage.fromFilePath(ctx, uri)
                        val scanner = com.google.mlkit.vision.barcode.BarcodeScanning.getClient()
                        scanner.process(image).addOnSuccessListener { codes ->
                            val value = codes.firstOrNull()?.rawValue
                            if (value == null) result.reject("QR","图片中未发现二维码") else result.resolve(value)
                        }.addOnFailureListener { result.reject("QR","无法识别二维码",it) }
                          .addOnCompleteListener { scanner.close() }
                    } else {
                        val name = ctx.contentResolver.query(uri, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME),null,null,null)?.use {
                            if (it.moveToFirst()) it.getString(0) else null
                        }
                        result.resolve(Arguments.createMap().apply {
                            putString("name",name ?: "附件")
                            putString("type",ctx.contentResolver.getType(uri) ?: "application/octet-stream")
                            putString("uri",uri.toString())
                        })
                    }
                } catch(e: Exception) { result.reject("FILE","读取文件失败",e) }
            }.start()
        }
    }
    init { ctx.addActivityEventListener(listener) }
    override fun invalidate() {
        ctx.removeActivityEventListener(listener)
        super.invalidate()
    }

    @ReactMethod
    fun pick(mode: String, promise: Promise) {
        val activity = ctx.currentActivity ?: return promise.reject("FILE","请在前台选择文件")
        if (picker != null) return promise.reject("BUSY","正在选择文件")
        picker = promise
        decode = mode == "qr"
        try {
            activity.startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = if (mode == "file") "*/*" else "image/*"
            },6241)
        } catch(e: Exception) { picker = null; promise.reject("FILE","无法打开文件选择器",e) }
    }

    @ReactMethod
    fun scan(dark: Boolean, promise: Promise) {
        val activity = ctx.currentActivity ?: return promise.reject("SCAN","请在前台扫码")
        if (scanPromise != null) return promise.reject("BUSY","正在扫码")
        scanPromise = promise
        try {
            activity.startActivityForResult(
                Intent(activity, ScanActivity::class.java).putExtra("dark", dark),
                6242,
            )
        } catch(e: Exception) {
            scanPromise = null
            promise.reject("SCAN","无法打开扫码界面",e)
        }
    }

    @ReactMethod
    fun settings(promise: Promise) {
        try {
            val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            // 开发版和正式版可同时安装，优先定位到当前应用。
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                intent.data = Uri.fromParts("package", ctx.packageName, null)
            }
            try {
                ctx.startActivity(intent)
            } catch (e: ActivityNotFoundException) {
                if (intent.data == null) throw e
                Log.i("NestPhone", "系统不支持单独设置使用情况访问，打开应用列表")
                ctx.startActivity(intent.setData(null))
            }
            promise.resolve(null)
        } catch(e: Exception) { promise.reject("SETTINGS","无法打开使用情况设置",e) }
    }

    // 检查系统通知权限（Android 13+ 需要 POST_NOTIFICATIONS）。
    @ReactMethod
    fun notificationPermission(promise: Promise) {
        try {
            val granted = ctx.getSystemService(NotificationManager::class.java).areNotificationsEnabled()
            promise.resolve(granted)
        } catch(e: Exception) { promise.reject("PERMISSION","无法读取通知权限",e) }
    }

    // 打开当前应用的系统通知设置页，供用户手动开启通知权限。
    @ReactMethod
    fun notificationSettings(promise: Promise) {
        try {
            val intent = if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
            } else {
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
                    .setData(android.net.Uri.parse("package:" + ctx.packageName))
            }
            ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            promise.resolve(null)
        } catch(e: Exception) { promise.reject("SETTINGS","无法打开通知设置",e) }
    }

    @ReactMethod
    fun usage(start: Double, promise: Promise) {
        try {
            val ops = ctx.getSystemService(AppOpsManager::class.java)
            val mode = ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
            // 与系统使用统计服务一致，只有默认模式才由包权限决定，显式拒绝始终生效。
            val granted = when (mode) {
                AppOpsManager.MODE_ALLOWED -> true
                AppOpsManager.MODE_DEFAULT ->
                    ctx.checkSelfPermission(Manifest.permission.PACKAGE_USAGE_STATS) == PackageManager.PERMISSION_GRANTED
                else -> false
            }
            Log.d("NestPhone", "使用情况访问：包名=${ctx.packageName}，模式=$mode，已授权=$granted")
            if (!granted) {
                promise.resolve(null)
                return
            }
            val events = ctx.getSystemService(UsageStatsManager::class.java)
                .queryEvents(start.toLong(), System.currentTimeMillis())
                ?: error("系统使用统计暂不可用")
            val event = UsageEvents.Event()
            val result = Arguments.createArray()
            while(events.hasNextEvent()){
                events.getNextEvent(event)
                when(event.eventType){
                    UsageEvents.Event.SCREEN_INTERACTIVE, UsageEvents.Event.SCREEN_NON_INTERACTIVE, UsageEvents.Event.KEYGUARD_HIDDEN -> {
                        val row = Arguments.createMap()
                        row.putDouble("time",event.timeStamp.toDouble())
                        row.putInt("type",event.eventType)
                        result.pushMap(row)
                    }
                }
            }
            Log.d("NestPhone", "本次采集屏幕使用事件 ${result.size()} 条")
            promise.resolve(result)
        } catch(e: Exception) {
            Log.e("NestPhone", "读取屏幕使用事件失败", e)
            promise.reject("USAGE","读取屏幕使用事件失败",e)
        }
    }
}
