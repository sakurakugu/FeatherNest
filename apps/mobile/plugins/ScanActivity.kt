package com.sakurakugu.feathernest

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/** 应用内扫码界面：支持手电筒和前后摄像头切换，识别到二维码后返回内容。 */
class ScanActivity : AppCompatActivity() {
    private lateinit var previewView: PreviewView
    private lateinit var topBar: FrameLayout
    private lateinit var bottomBar: LinearLayout
    private lateinit var torchControl: ScanControl
    private lateinit var resultOverlay: FrameLayout
    private lateinit var resultText: TextView

    private var cameraProvider: ProcessCameraProvider? = null
    private var camera: Camera? = null
    private var lensFacing = CameraSelector.LENS_FACING_BACK
    private var torchOn = false
    private var darkTheme = false
    @Volatile
    private var finished = false
    @Volatile
    private var picking = false
    @Volatile
    private var showingResult = false

    private lateinit var analysisExecutor: ExecutorService
    private val scanner by lazy {
        BarcodeScanning.getClient(
            BarcodeScannerOptions.Builder()
                .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
                .build(),
        )
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT

        darkTheme = intent?.getBooleanExtra(
            "dark",
            (resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK) ==
                android.content.res.Configuration.UI_MODE_NIGHT_YES,
        ) ?: false
        analysisExecutor = Executors.newSingleThreadExecutor()
        setContentView(buildContentView())

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            startCamera()
        } else {
            requestPermissions(arrayOf(Manifest.permission.CAMERA), 9101)
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != 9101) return
        if (grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            startCamera()
        } else {
            Toast.makeText(this, "需要相机权限才能扫码", Toast.LENGTH_SHORT).show()
            finish()
        }
    }

    private fun buildContentView(): View {
        val root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }

        previewView = PreviewView(this).apply {
            scaleType = PreviewView.ScaleType.FILL_CENTER
            implementationMode = PreviewView.ImplementationMode.COMPATIBLE
        }
        root.addView(previewView, FrameLayout.LayoutParams(MATCH, MATCH))

        root.addView(ScanOverlayView(this), FrameLayout.LayoutParams(MATCH, MATCH))

        topBar = FrameLayout(this)
        val close = ImageView(this).apply {
            setImageResource(R.drawable.ic_scan_close)
            setColorFilter(Color.WHITE)
            scaleType = ImageView.ScaleType.FIT_CENTER
            setPadding(dp(11), dp(11), dp(11), dp(11))
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(0x66000000)
            }
            contentDescription = "关闭扫码"
            setOnClickListener { finish() }
        }
        topBar.addView(
            close,
            FrameLayout.LayoutParams(dp(44), dp(44), Gravity.START or Gravity.TOP).apply {
                setMargins(dp(16), dp(12), 0, 0)
            },
        )
        val title = TextView(this).apply {
            text = "扫描二维码"
            setTextColor(Color.WHITE)
            textSize = 17f
            gravity = Gravity.CENTER
        }
        topBar.addView(
            title,
            FrameLayout.LayoutParams(WRAP, dp(44), Gravity.CENTER_HORIZONTAL or Gravity.TOP).apply {
                setMargins(0, dp(12), 0, 0)
            },
        )
        root.addView(
            topBar,
            FrameLayout.LayoutParams(MATCH, WRAP, Gravity.TOP),
        )

        bottomBar = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(0, 0, 0, dp(64))
        }
        val hint = TextView(this).apply {
            text = "将二维码放入框内，即可自动扫描"
            setTextColor(Color.WHITE)
            textSize = 14f
            gravity = Gravity.CENTER
            setShadowLayer(4f, 0f, 1f, 0x99000000.toInt())
        }
        bottomBar.addView(
            hint,
            LinearLayout.LayoutParams(WRAP, WRAP).apply { bottomMargin = dp(24) },
        )

        val controls = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
        }
        torchControl = createControl(R.drawable.ic_scan_flashlight, "手电筒") { toggleTorch() }
        val flipControl = createControl(R.drawable.ic_scan_flip, "翻转") { flipCamera() }
        val albumControl = createControl(R.drawable.ic_scan_album, "相册") { pickImage(REQUEST_ALBUM) }
        val fileControl = createControl(R.drawable.ic_scan_file, "文件") { pickImage(REQUEST_FILE) }
        controls.addView(torchControl.root)
        controls.addView(flipControl.root)
        controls.addView(albumControl.root)
        controls.addView(fileControl.root)
        bottomBar.addView(controls)
        root.addView(
            bottomBar,
            FrameLayout.LayoutParams(MATCH, WRAP, Gravity.BOTTOM),
        )

        resultOverlay = FrameLayout(this).apply {
            setBackgroundColor(0xCC000000.toInt())
            visibility = View.GONE
            isClickable = true
            isFocusable = true
        }
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(dp(20), dp(18), dp(20), dp(16))
            background = GradientDrawable().apply {
                cornerRadius = dp(20).toFloat()
                setColor(if (darkTheme) Color.parseColor("#F21C1C1C") else Color.parseColor("#F2FFFFFF"))
                setStroke(dp(1), if (darkTheme) 0x33FFFFFF else 0x1A000000)
            }
        }
        val resultTitle = TextView(this).apply {
            text = "扫描结果"
            setTextColor(if (darkTheme) Color.WHITE else Color.parseColor("#151515"))
            textSize = 17f
            gravity = Gravity.CENTER
        }
        card.addView(resultTitle)
        resultText = TextView(this).apply {
            setTextColor(if (darkTheme) Color.WHITE else Color.parseColor("#151515"))
            textSize = 15f
            setLineSpacing(0f, 1.15f)
            setTextIsSelectable(true)
            setPadding(0, dp(12), 0, dp(18))
        }
        val resultScroll = ScrollView(this).apply {
            addView(resultText)
        }
        card.addView(
            resultScroll,
            LinearLayout.LayoutParams(MATCH, WRAP),
        )
        val buttons = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
        }
        val backButton = createDialogButton("返回", false) { hideResult() }
        val copyButton = createDialogButton("复制", true) { copyResult() }
        buttons.addView(
            backButton,
            LinearLayout.LayoutParams(0, WRAP, 1f).apply { rightMargin = dp(6) },
        )
        buttons.addView(
            copyButton,
            LinearLayout.LayoutParams(0, WRAP, 1f).apply { leftMargin = dp(6) },
        )
        card.addView(buttons, LinearLayout.LayoutParams(MATCH, WRAP))
        resultOverlay.addView(
            card,
            FrameLayout.LayoutParams(MATCH, WRAP, Gravity.CENTER).apply {
                setMargins(dp(24), 0, dp(24), 0)
            },
        )
        root.addView(resultOverlay, FrameLayout.LayoutParams(MATCH, MATCH))

        ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            topBar.setPadding(0, bars.top, 0, 0)
            bottomBar.setPadding(0, 0, 0, bars.bottom + dp(28))
            insets
        }
        return root
    }

    private inner class ScanControl(
        val root: LinearLayout,
        val icon: ImageView,
        val background: GradientDrawable,
    )

    private fun createControl(iconRes: Int, label: String, onClick: () -> Unit): ScanControl {
        val circleBackground = GradientDrawable().apply {
            shape = GradientDrawable.OVAL
            setColor(0x66000000)
        }
        val circle = FrameLayout(this).apply {
            setBackground(circleBackground)
        }
        val icon = ImageView(this).apply {
            setImageResource(iconRes)
            setColorFilter(Color.WHITE)
            scaleType = ImageView.ScaleType.FIT_CENTER
        }
        circle.addView(icon, FrameLayout.LayoutParams(dp(28), dp(28), Gravity.CENTER))
        val text = TextView(this).apply {
            setText(label)
            setTextColor(Color.WHITE)
            textSize = 13f
            gravity = Gravity.CENTER
            setPadding(0, dp(8), 0, 0)
        }
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            isClickable = true
            isFocusable = true
            setPadding(dp(9), dp(6), dp(9), dp(6))
            addView(circle, LinearLayout.LayoutParams(dp(62), dp(62)))
            addView(text)
            setOnClickListener { onClick() }
        }
        return ScanControl(root, icon, circleBackground)
    }

    private fun createDialogButton(label: String, filled: Boolean, onClick: () -> Unit): TextView =
        TextView(this).apply {
            text = label
            textSize = 15f
            gravity = Gravity.CENTER
            setPadding(dp(12), dp(11), dp(12), dp(11))
            isClickable = true
            isFocusable = true
            val filledText = if (darkTheme) Color.parseColor("#111111") else Color.WHITE
            val filledBg = if (darkTheme) Color.WHITE else Color.parseColor("#151515")
            val outlinedText = if (darkTheme) Color.WHITE else Color.parseColor("#151515")
            val outlinedStroke = if (darkTheme) 0x66FFFFFF else 0x33000000
            setTextColor(if (filled) filledText else outlinedText)
            background = GradientDrawable().apply {
                cornerRadius = dp(14).toFloat()
                setColor(if (filled) filledBg else Color.TRANSPARENT)
                if (!filled) setStroke(dp(1), outlinedStroke)
            }
            setOnClickListener { onClick() }
        }

    private fun showResult(value: String) {
        showingResult = true
        picking = false
        resultText.text = value
        resultOverlay.visibility = View.VISIBLE
    }

    private fun copyResult() {
        val value = resultText.text?.toString().orEmpty()
        val clipboard = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
        if (clipboard != null) {
            clipboard.setPrimaryClip(ClipData.newPlainText("扫描结果", value))
            Toast.makeText(this, "已复制", Toast.LENGTH_SHORT).show()
        } else {
            Toast.makeText(this, "无法访问剪贴板", Toast.LENGTH_SHORT).show()
        }
    }

    private fun hideResult() {
        resultOverlay.visibility = View.GONE
        resultText.text = ""
        showingResult = false
    }

    private fun startCamera() {
        val future = ProcessCameraProvider.getInstance(this)
        future.addListener(
            {
                try {
                    cameraProvider = future.get()
                    bindCamera()
                } catch (e: Exception) {
                    Toast.makeText(this, "相机初始化失败", Toast.LENGTH_SHORT).show()
                    finish()
                }
            },
            ContextCompat.getMainExecutor(this),
        )
    }

    private fun bindCamera() {
        val provider = cameraProvider ?: return
        val selector = CameraSelector.Builder().requireLensFacing(lensFacing).build()
        val preview = Preview.Builder().build().apply {
            setSurfaceProvider(previewView.surfaceProvider)
        }
        val analysis = ImageAnalysis.Builder()
            .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
            .build()
        analysis.setAnalyzer(analysisExecutor) { image -> analyze(image) }

        try {
            provider.unbindAll()
            camera = provider.bindToLifecycle(this, selector, preview, analysis)
        } catch (e: Exception) {
            Toast.makeText(this, "无法打开摄像头", Toast.LENGTH_SHORT).show()
            finish()
            return
        }

        torchOn = false
        val hasTorch = camera?.cameraInfo?.hasFlashUnit() == true
        torchControl.root.isEnabled = hasTorch
        torchControl.root.alpha = if (hasTorch) 1f else 0.35f
        updateTorchUi()
    }

    private fun analyze(image: ImageProxy) {
        if (finished || picking || showingResult) {
            image.close()
            return
        }
        val mediaImage = image.image
        if (mediaImage == null) {
            image.close()
            return
        }
        val input = InputImage.fromMediaImage(mediaImage, image.imageInfo.rotationDegrees)
        scanner.process(input)
            .addOnSuccessListener { barcodes ->
                if (finished) return@addOnSuccessListener
                val value = barcodes.firstOrNull { !it.rawValue.isNullOrBlank() }?.rawValue
                if (!value.isNullOrBlank()) {
                    if (value.startsWith(LOGIN_QR_PREFIX)) {
                        if (!finished && !showingResult) {
                            finished = true
                            runOnUiThread { deliver(value, "camera") }
                        }
                    } else {
                        runOnUiThread {
                            if (!finished && !showingResult) showResult(value)
                        }
                    }
                }
            }
            .addOnCompleteListener { image.close() }
    }

    private fun deliver(value: String, source: String) {
        setResult(
            RESULT_OK,
            Intent()
                .putExtra("value", value)
                .putExtra("source", source),
        )
        finish()
    }

    /** 从相册或文件选择图片识别，结果只返回内容，不参与登录确认。 */
    private fun pickImage(requestCode: Int) {
        if (finished) return
        val intent = if (requestCode == REQUEST_ALBUM) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                Intent(MediaStore.ACTION_PICK_IMAGES)
            } else {
                Intent(Intent.ACTION_PICK, MediaStore.Images.Media.EXTERNAL_CONTENT_URI)
            }
        } else {
            Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = "image/*"
            }
        }
        picking = true
        try {
            startActivityForResult(intent, requestCode)
        } catch (e: Exception) {
            picking = false
            Toast.makeText(this, "无法打开图片选择器", Toast.LENGTH_SHORT).show()
        }
    }

    @Deprecated("Activity 结果回调")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != REQUEST_ALBUM && requestCode != REQUEST_FILE) return
        val uri = data?.data
        if (resultCode != RESULT_OK || uri == null) {
            picking = false
            return
        }
        decodeImage(uri, if (requestCode == REQUEST_ALBUM) "album" else "file")
    }

    private fun decodeImage(uri: Uri, source: String) {
        val image = try {
            InputImage.fromFilePath(this, uri)
        } catch (e: Exception) {
            picking = false
            Toast.makeText(this, "无法读取所选图片", Toast.LENGTH_SHORT).show()
            return
        }
        scanner.process(image)
            .addOnSuccessListener { barcodes ->
                val value = barcodes.firstOrNull { !it.rawValue.isNullOrBlank() }?.rawValue
                runOnUiThread {
                    if (value.isNullOrBlank()) {
                        picking = false
                        Toast.makeText(this, "图片中未识别到二维码", Toast.LENGTH_SHORT).show()
                    } else if (!finished) {
                        showResult(value)
                    }
                }
            }
            .addOnFailureListener {
                runOnUiThread {
                    picking = false
                    Toast.makeText(this, "图片识别失败，请重试", Toast.LENGTH_SHORT).show()
                }
            }
    }

    private fun toggleTorch() {
        val current = camera ?: return
        if (current.cameraInfo.hasFlashUnit() != true) return
        torchOn = !torchOn
        current.cameraControl.enableTorch(torchOn)
        updateTorchUi()
    }

    private fun updateTorchUi() {
        torchControl.background.setColor(if (torchOn) Color.WHITE else 0x66000000.toInt())
        torchControl.icon.setColorFilter(if (torchOn) Color.parseColor("#111111") else Color.WHITE)
    }

    private fun flipCamera() {
        lensFacing = if (lensFacing == CameraSelector.LENS_FACING_BACK) {
            CameraSelector.LENS_FACING_FRONT
        } else {
            CameraSelector.LENS_FACING_BACK
        }
        bindCamera()
    }

    @Deprecated("返回键处理")
    override fun onBackPressed() {
        if (::resultOverlay.isInitialized && showingResult) {
            hideResult()
            return
        }
        super.onBackPressed()
    }

    override fun onDestroy() {
        if (::analysisExecutor.isInitialized) analysisExecutor.shutdown()
        cameraProvider?.unbindAll()
        scanner.close()
        super.onDestroy()
    }

    private fun dp(value: Int): Int =
        (value * resources.displayMetrics.density + 0.5f).toInt()

    /** 中间扫码框与四周半透明遮罩。 */
    private class ScanOverlayView(context: Context) : View(context) {
        private val dimPaint = Paint().apply { color = 0x99000000.toInt() }
        private val framePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            style = Paint.Style.STROKE
            strokeWidth = dp(3).toFloat()
            strokeCap = Paint.Cap.ROUND
        }
        private val cornerLength = dp(28)

        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            val w = width.toFloat()
            val h = height.toFloat()
            val size = minOf(w * 0.68f, dp(280).toFloat())
            val left = (w - size) / 2f
            val top = h * 0.40f - size / 2f
            val right = left + size
            val bottom = top + size

            canvas.drawRect(0f, 0f, w, top, dimPaint)
            canvas.drawRect(0f, bottom, w, h, dimPaint)
            canvas.drawRect(0f, top, left, bottom, dimPaint)
            canvas.drawRect(right, top, w, bottom, dimPaint)

            canvas.drawLine(left, top + cornerLength, left, top + 2f, framePaint)
            canvas.drawLine(left, top, left + cornerLength, top, framePaint)
            canvas.drawLine(right - cornerLength, top, right, top, framePaint)
            canvas.drawLine(right, top, right, top + cornerLength, framePaint)
            canvas.drawLine(right, bottom - cornerLength, right, bottom, framePaint)
            canvas.drawLine(right, bottom, right - cornerLength, bottom, framePaint)
            canvas.drawLine(left + cornerLength, bottom, left, bottom, framePaint)
            canvas.drawLine(left, bottom, left, bottom - cornerLength, framePaint)
        }

        private fun dp(value: Int): Int =
            (value * resources.displayMetrics.density + 0.5f).toInt()
    }

    companion object {
        private const val MATCH = FrameLayout.LayoutParams.MATCH_PARENT
        private const val WRAP = FrameLayout.LayoutParams.WRAP_CONTENT
        private const val REQUEST_ALBUM = 9201
        private const val REQUEST_FILE = 9202
        private const val LOGIN_QR_PREFIX = "feathernest://qr-login?token="
    }
}
