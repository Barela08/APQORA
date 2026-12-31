import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import type { AppConfig, BuildLogEntry } from '../src/lib/types.js';
import { PERMISSION_CATALOG } from '../src/lib/types.js';
import { escapeXml } from '../src/lib/validation.js';
import { ARTIFACTS_DIR } from './store.js';
import { resolveSafeChildPath } from './security.js';

export interface GeneratedProjectResult {
  relativePath: string;
  filename: string;
  sizeBytes: number;
  sha256Checksum: string;
  generatedFiles: string[];
  logs: BuildLogEntry[];
}

function logEntry(level: BuildLogEntry['level'], stage: string, message: string): BuildLogEntry {
  return { timestamp: new Date().toISOString(), level, stage, message };
}

function sanitizeKotlinString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '');
}

interface ExtractedIconAsset {
  buffer: Buffer;
  ext: 'png' | 'jpg' | 'webp';
}

function extractValidIconAsset(iconDataUrl: string | null | undefined): ExtractedIconAsset | null {
  if (!iconDataUrl || typeof iconDataUrl !== 'string') return null;
  const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(iconDataUrl.trim());
  if (!match) return null;
  const mimeSub = match[1].toLowerCase();
  const base64Data = match[2].replace(/\s+/g, '');
  if (!base64Data || base64Data.length < 16 || base64Data.length >= 2_500_000) return null;
  try {
    const buf = Buffer.from(base64Data, 'base64');
    if (buf.length < 16) return null;
    // PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
    if (
      (mimeSub === 'png') &&
      buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
      buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
    ) {
      return { buffer: buf, ext: 'png' };
    }
    // JPEG magic bytes: FF D8 FF
    if ((mimeSub === 'jpeg' || mimeSub === 'jpg') && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return { buffer: buf, ext: 'jpg' };
    }
    // WebP magic bytes: RIFF....WEBP
    if (
      mimeSub === 'webp' &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return { buffer: buf, ext: 'webp' };
    }
    return null;
  } catch {
    return null;
  }
}

function buildManifestXml(config: AppConfig): string {
  const selectedDefs = PERMISSION_CATALOG.filter((p) => config.permissions.includes(p.id));
  const permSet = new Set<string>();
  const permissionLines: string[] = [];

  const addPerm = (name: string, extraAttrs = '') => {
    const key = `${name}|${extraAttrs}`;
    if (permSet.has(key)) return;
    permSet.add(key);
    permissionLines.push(`    <uses-permission android:name="${name}"${extraAttrs ? ' ' + extraAttrs : ''} />`);
  };

  for (const p of selectedDefs) {
    if (p.id === 'file_access') {
      addPerm(p.androidPermission, 'android:maxSdkVersion="32"');
    } else if (p.id === 'location') {
      addPerm('android.permission.ACCESS_FINE_LOCATION');
      addPerm('android.permission.ACCESS_COARSE_LOCATION');
    } else if (p.id === 'media_access') {
      addPerm('android.permission.READ_MEDIA_IMAGES');
      addPerm('android.permission.READ_MEDIA_VIDEO');
      addPerm('android.permission.READ_MEDIA_AUDIO');
      addPerm('android.permission.READ_EXTERNAL_STORAGE', 'android:maxSdkVersion="32"');
    } else if (p.id === 'microphone') {
      addPerm('android.permission.RECORD_AUDIO');
      addPerm('android.permission.MODIFY_AUDIO_SETTINGS');
    } else {
      addPerm(p.androidPermission);
    }
  }

  const hardwareFeatures: string[] = [];
  if (config.permissions.includes('camera')) {
    hardwareFeatures.push('    <uses-feature android:name="android.hardware.camera" android:required="false" />');
    hardwareFeatures.push('    <uses-feature android:name="android.hardware.camera.autofocus" android:required="false" />');
  }
  if (config.permissions.includes('microphone')) {
    hardwareFeatures.push('    <uses-feature android:name="android.hardware.microphone" android:required="false" />');
  }
  if (config.permissions.includes('location')) {
    hardwareFeatures.push('    <uses-feature android:name="android.hardware.location.gps" android:required="false" />');
  }

  const orientationAttr =
    config.orientation === 'portrait'
      ? 'portrait'
      : config.orientation === 'landscape'
      ? 'landscape'
      : 'unspecified';

  const deepLinkIntent =
    config.deepLinkScheme || config.deepLinkHost
      ? `
            <intent-filter android:autoVerify="true">
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="${escapeXml(config.deepLinkScheme || 'https')}"${
          config.deepLinkHost ? ` android:host="${escapeXml(config.deepLinkHost)}"` : ''
        } />
            </intent-filter>`
      : '';

  const hasCustomIcon = extractValidIconAsset(config.iconDataUrl) !== null;
  const notifIconRef = hasCustomIcon ? '@drawable/apqora_custom_icon' : '@drawable/ic_launcher_foreground';

  const fcmService = config.pushNotificationsEnabled
    ? `
        <service
            android:name=".ApqoraMessagingService"
            android:exported="false">
            <intent-filter>
                <action android:name="com.google.firebase.MESSAGING_EVENT" />
            </intent-filter>
        </service>`
    : '';

  const notifMetaData = `
        <meta-data
            android:name="com.google.firebase.messaging.default_notification_icon"
            android:resource="${notifIconRef}" />
        <meta-data
            android:name="com.google.firebase.messaging.default_notification_color"
            android:resource="@color/apqora_accent" />`;

  const allowCleartext = config.websiteUrl.trim().toLowerCase().startsWith('http://');

  return `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

${permissionLines.join('\n')}
${hardwareFeatures.length > 0 ? '\n' + hardwareFeatures.join('\n') : ''}

    <application
        android:allowBackup="false"
        android:hardwareAccelerated="true"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:networkSecurityConfig="@xml/network_security_config"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:supportsRtl="true"
        android:theme="@style/Theme.ApqoraApp"
        android:usesCleartextTraffic="${allowCleartext}">

        <activity
            android:name=".MainActivity"
            android:configChanges="orientation|screenSize|smallestScreenSize|keyboard|keyboardHidden|uiMode|locale|layoutDirection"
            android:exported="true"
            android:launchMode="singleTop"
            android:screenOrientation="${orientationAttr}"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>${deepLinkIntent}
        </activity>

        <provider
            android:name="androidx.core.content.FileProvider"
            android:authorities="\${applicationId}.fileprovider"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data
                android:name="android.support.FILE_PROVIDER_PATHS"
                android:resource="@xml/file_paths" />
        </provider>${notifMetaData}${fcmService}
    </application>
</manifest>
`;
}

function buildMainActivityKt(config: AppConfig): string {
  const pkg = config.packageName;
  const primaryOrigin = (() => {
    try {
      return new URL(config.websiteUrl).origin;
    } catch {
      return config.websiteUrl;
    }
  })();
  const primaryHost = (() => {
    try {
      return new URL(config.websiteUrl).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      return '';
    }
  })();
  const allowedOrigins = Array.from(
    new Set([primaryOrigin, ...config.allowedOrigins.filter(Boolean)])
  );
  const originsKotlin = allowedOrigins.map((o) => `        "${sanitizeKotlinString(o)}"`).join(',\n');

  const hasCamera = config.permissions.includes('camera');
  const hasMic = config.permissions.includes('microphone');
  const hasLocation = config.permissions.includes('location');
  const hasContacts = config.permissions.includes('contacts');
  const hasNotifications = config.permissions.includes('notifications');
  const hasMediaAccess = config.permissions.includes('media_access');
  const hasFileAccess = config.permissions.includes('file_access');

  return `package ${pkg}

import android.Manifest
import android.annotation.SuppressLint
import android.app.Dialog
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.net.http.SslError
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Message
import android.provider.Settings
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.SslErrorHandler
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout

/**
 * Generated by APQORA — A product of HackifyPro.
 * Native Android shell with real OS permission & notification bridging for the website.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var progressBar: ProgressBar
    private lateinit var swipeRefresh: SwipeRefreshLayout

    private val startUrl = "${sanitizeKotlinString(config.websiteUrl)}"
    private val primaryApexHost = "${sanitizeKotlinString(primaryHost)}"
    private val allowedOrigins = setOf(
${originsKotlin}
    )

    @Volatile
    private var currentPageUrl: String? = null
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var pendingGeoCallback: GeolocationPermissions.Callback? = null
    private var pendingGeoOrigin: String? = null
    private var pendingWebPermissionRequest: PermissionRequest? = null
    private var popupDialog: Dialog? = null
    private var popupWebView: WebView? = null

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
            ?: result.data?.data?.let { arrayOf(it) }
        filePathCallback?.onReceiveValue(uris)
        filePathCallback = null
    }

    private val runtimePermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) {
        if (${hasLocation} && (hasPermission(Manifest.permission.ACCESS_FINE_LOCATION) ||
                hasPermission(Manifest.permission.ACCESS_COARSE_LOCATION))) {
            allowedOrigins.forEach { origin ->
                try { GeolocationPermissions.getInstance().allow(origin) } catch (_: Exception) {}
            }
        }
        pendingGeoCallback?.let { cb ->
            val granted = hasPermission(Manifest.permission.ACCESS_FINE_LOCATION) ||
                hasPermission(Manifest.permission.ACCESS_COARSE_LOCATION)
            cb.invoke(pendingGeoOrigin, granted, granted)
            pendingGeoCallback = null
            pendingGeoOrigin = null
        }
        pendingWebPermissionRequest?.let { req ->
            val allowed = mutableListOf<String>()
            req.resources.forEach { res ->
                when (res) {
                    PermissionRequest.RESOURCE_VIDEO_CAPTURE ->
                        if (${hasCamera} && hasPermission(Manifest.permission.CAMERA)) allowed.add(res)
                    PermissionRequest.RESOURCE_AUDIO_CAPTURE ->
                        if (${hasMic} && hasPermission(Manifest.permission.RECORD_AUDIO)) allowed.add(res)
                    PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID -> allowed.add(res)
                }
            }
            runOnUiThread {
                if (allowed.isNotEmpty()) req.grant(allowed.toTypedArray()) else req.deny()
            }
            pendingWebPermissionRequest = null
        }
        notifyWebPermissionStateChanged()
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        webView = findViewById(R.id.apqora_webview)
        progressBar = findViewById(R.id.apqora_progress)
        swipeRefresh = findViewById(R.id.apqora_swipe_refresh)

        swipeRefresh.isEnabled = ${config.pullToRefreshEnabled}
        swipeRefresh.setOnRefreshListener {
            val current = webView.url ?: ""
            if (current.startsWith("file:///android_asset/offline.html")) {
                currentPageUrl = startUrl
                webView.loadUrl(startUrl)
            } else {
                webView.reload()
            }
        }

        configureWebView()
        setupBackNavigation()
        requestAllStartupPermissions()

        val initialUri = intent?.data?.toString()
        val launchUrl = if (initialUri != null && isAllowedNavigationUrl(initialUri)) initialUri else startUrl
        currentPageUrl = launchUrl
        if (savedInstanceState == null) {
            webView.loadUrl(launchUrl)
        } else {
            webView.restoreState(savedInstanceState)
        }
    }

    override fun onResume() {
        super.onResume()
        notifyWebPermissionStateChanged()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onPause() {
        super.onPause()
        CookieManager.getInstance().flush()
    }

    override fun onDestroy() {
        closePopupWindow()
        CookieManager.getInstance().flush()
        webView.destroy()
        super.onDestroy()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val uri = intent.data?.toString()
        if (uri != null && isAllowedNavigationUrl(uri)) {
            currentPageUrl = uri
            webView.loadUrl(uri)
        }
    }

    private fun buildCleanMobileUserAgent(base: String): String {
        return base
            .replace("; wv", "")
            .replace(Regex("Version/\\\\d+\\\\.\\\\d+\\\\s*"), "")
            .replace(Regex("\\\\s{2,}"), " ")
            .trim()
    }

    private fun closePopupWindow() {
        CookieManager.getInstance().flush()
        val pv = popupWebView
        popupWebView = null
        val dlg = popupDialog
        popupDialog = null
        try {
            if (dlg != null && dlg.isShowing) dlg.dismiss()
        } catch (_: Exception) {}
        try {
            pv?.stopLoading()
            (pv?.parent as? ViewGroup)?.removeView(pv)
            pv?.destroy()
        } catch (_: Exception) {}
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun openPopupWindow(resultMsg: Message?): Boolean {
        val msg = resultMsg ?: return false
        closePopupWindow()

        val dialog = Dialog(this, android.R.style.Theme_DeviceDefault_NoActionBar)
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.WHITE)
        }

        val density = resources.displayMetrics.density
        val header = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(Color.parseColor("#0F172A"))
            val padH = (16 * density).toInt()
            val padV = (12 * density).toInt()
            setPadding(padH, padV, padH, padV)
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        }

        val titleView = TextView(this).apply {
            text = "Sign in"
            setTextColor(Color.WHITE)
            textSize = 15f
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            maxLines = 1
        }

        val closeBtn = TextView(this).apply {
            text = "✕"
            setTextColor(Color.WHITE)
            textSize = 18f
            val pad = (8 * density).toInt()
            setPadding(pad, 0, pad, 0)
            setOnClickListener { closePopupWindow() }
        }

        header.addView(titleView)
        header.addView(closeBtn)

        val popupProgress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                (3 * density).toInt()
            )
            max = 100
            visibility = View.GONE
        }

        // Popup WebView shares CookieManager with main WebView so OAuth sessions persist,
        // and intentionally does NOT attach ApqoraNative JavascriptInterface.
        val childWebView = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                javaScriptCanOpenWindowsAutomatically = true
                setSupportMultipleWindows(true)
                useWideViewPort = true
                loadWithOverviewMode = true
                allowFileAccess = false
                allowContentAccess = true
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                userAgentString = buildCleanMobileUserAgent(userAgentString ?: "")
            }
        }

        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(childWebView, true)

        childWebView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val url = request?.url?.toString() ?: return true
                if (!url.startsWith("https://") && !url.startsWith("http://")) {
                    return try {
                        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                        true
                    } catch (_: Exception) {
                        true
                    }
                }
                if (isAllowedNavigationUrl(url) || isAllowedOAuthUrl(url)) {
                    return false
                }
                return when ("${config.externalLinkHandling}") {
                    "block" -> {
                        Toast.makeText(this@MainActivity, "External link blocked by app policy.", Toast.LENGTH_SHORT).show()
                        true
                    }
                    "system_browser" -> {
                        try {
                            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                        } catch (_: Exception) {
                            Toast.makeText(this@MainActivity, "No app available to open link.", Toast.LENGTH_SHORT).show()
                        }
                        closePopupWindow()
                        true
                    }
                    else -> false
                }
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                val host = try { Uri.parse(url ?: "").host } catch (_: Exception) { null }
                if (!host.isNullOrBlank()) titleView.text = host
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                popupProgress.visibility = View.GONE
                CookieManager.getInstance().flush()
            }

            override fun onReceivedSslError(view: WebView?, handler: SslErrorHandler?, error: SslError?) {
                handler?.cancel()
                Toast.makeText(this@MainActivity, "Secure connection failed.", Toast.LENGTH_SHORT).show()
                closePopupWindow()
            }
        }

        childWebView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                popupProgress.visibility = if (newProgress < 100) View.VISIBLE else View.GONE
                popupProgress.progress = newProgress
            }

            override fun onCloseWindow(window: WebView?) {
                closePopupWindow()
            }

            override fun onCreateWindow(
                view: WebView?,
                isDialog: Boolean,
                isUserGesture: Boolean,
                nestedMsg: Message?
            ): Boolean {
                val transport = nestedMsg?.obj as? WebView.WebViewTransport ?: return false
                transport.webView = childWebView
                nestedMsg.sendToTarget()
                return true
            }
        }

        val container = FrameLayout(this).apply {
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
            addView(childWebView)
        }

        root.addView(header)
        root.addView(popupProgress)
        root.addView(container)
        dialog.setContentView(root)
        dialog.setOnCancelListener { closePopupWindow() }
        dialog.setOnKeyListener { _, keyCode, event ->
            if (keyCode == KeyEvent.KEYCODE_BACK && event.action == KeyEvent.ACTION_UP) {
                if (childWebView.canGoBack()) {
                    childWebView.goBack()
                } else {
                    closePopupWindow()
                }
                true
            } else {
                false
            }
        }

        popupDialog = dialog
        popupWebView = childWebView
        dialog.show()

        val transport = msg.obj as? WebView.WebViewTransport ?: run {
            closePopupWindow()
            return false
        }
        transport.webView = childWebView
        msg.sendToTarget()
        return true
    }

    private fun configureWebView() {
        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(webView, true)

        if (${hasLocation} && (hasPermission(Manifest.permission.ACCESS_FINE_LOCATION) ||
                hasPermission(Manifest.permission.ACCESS_COARSE_LOCATION))) {
            allowedOrigins.forEach { origin ->
                try { GeolocationPermissions.getInstance().allow(origin) } catch (_: Exception) {}
            }
        }

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            setGeolocationEnabled(${hasLocation})
            cacheMode = WebSettings.LOAD_DEFAULT
            useWideViewPort = true
            loadWithOverviewMode = true
            javaScriptCanOpenWindowsAutomatically = true
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            textZoom = 100
            allowFileAccess = false
            allowContentAccess = true
            setSupportMultipleWindows(true)
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            mediaPlaybackRequiresUserGesture = false
            userAgentString = buildCleanMobileUserAgent(userAgentString ?: "")
        }

        // Thread-safe origin-restricted native bridge (never calls webView.url off main thread)
        webView.addJavascriptInterface(
            ApqoraBridge(
                context = this,
                allowedOrigins = allowedOrigins,
                primaryApexHost = primaryApexHost,
                shareEnabled = ${config.shareSheetEnabled},
                vibrateEnabled = ${config.permissions.includes('vibrate')},
                currentUrlProvider = { currentPageUrl },
                onRequestPermission = { kind -> runOnUiThread { requestNativePermissionByKind(kind) } },
                onOpenSettings = { runOnUiThread { openAppPermissionSettings() } }
            ),
            "ApqoraNative"
        )

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val url = request?.url?.toString() ?: return true
                if (!url.startsWith("https://") && !url.startsWith("http://")) {
                    return try {
                        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                        true
                    } catch (_: Exception) {
                        true
                    }
                }
                if (isAllowedNavigationUrl(url) || isAllowedOAuthUrl(url)) return false
                return when ("${config.externalLinkHandling}") {
                    "block" -> {
                        Toast.makeText(this@MainActivity, "External link blocked by app policy.", Toast.LENGTH_SHORT).show()
                        true
                    }
                    "system_browser" -> {
                        try {
                            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                        } catch (_: Exception) {
                            Toast.makeText(this@MainActivity, "No app available to open link.", Toast.LENGTH_SHORT).show()
                        }
                        true
                    }
                    else -> false
                }
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                currentPageUrl = url
                if (url != null && isAllowedNavigationUrl(url)) {
                    injectNativeWebBridge()
                }
            }

            override fun onReceivedSslError(view: WebView?, handler: SslErrorHandler?, error: SslError?) {
                // Fail closed on SSL errors — never proceed past invalid certificates
                handler?.cancel()
                showOfflineScreen()
            }

            override fun onReceivedError(view: WebView?, request: WebResourceRequest?, error: WebResourceError?) {
                if (request?.isForMainFrame == true) {
                    val code = error?.errorCode ?: return
                    if (code != ERROR_UNKNOWN && code != ERROR_UNSUPPORTED_SCHEME) {
                        showOfflineScreen()
                    }
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                currentPageUrl = url
                progressBar.visibility = View.GONE
                swipeRefresh.isRefreshing = false
                CookieManager.getInstance().flush()
                if (url != null && isAllowedNavigationUrl(url)) {
                    injectNativeWebBridge()
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onCreateWindow(
                view: WebView?,
                isDialog: Boolean,
                isUserGesture: Boolean,
                resultMsg: Message?
            ): Boolean {
                return openPopupWindow(resultMsg)
            }

            override fun onCloseWindow(window: WebView?) {
                closePopupWindow()
            }

            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                if ("${config.loadingIndicator}" == "progress_bar") {
                    progressBar.visibility = if (newProgress < 100) View.VISIBLE else View.GONE
                    progressBar.progress = newProgress
                } else {
                    progressBar.visibility = View.GONE
                }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                callback: ValueCallback<Array<Uri>>?,
                params: FileChooserParams?
            ): Boolean {
                if (!${config.fileUploadEnabled}) return false
                filePathCallback?.onReceiveValue(null)
                filePathCallback = callback
                return try {
                    val intent = params?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "*/*"
                    }
                    fileChooserLauncher.launch(intent)
                    true
                } catch (_: Exception) {
                    try {
                        val fallback = Intent(Intent.ACTION_GET_CONTENT).apply {
                            addCategory(Intent.CATEGORY_OPENABLE)
                            type = "*/*"
                        }
                        fileChooserLauncher.launch(Intent.createChooser(fallback, "Select file"))
                        true
                    } catch (_: Exception) {
                        filePathCallback = null
                        false
                    }
                }
            }

            override fun onGeolocationPermissionsShowPrompt(origin: String?, callback: GeolocationPermissions.Callback?) {
                if (!${hasLocation} || origin == null || !isAllowedNavigationUrl(origin)) {
                    callback?.invoke(origin, false, false)
                    return
                }
                if (hasPermission(Manifest.permission.ACCESS_FINE_LOCATION) ||
                    hasPermission(Manifest.permission.ACCESS_COARSE_LOCATION)) {
                    try { GeolocationPermissions.getInstance().allow(origin) } catch (_: Exception) {}
                    callback?.invoke(origin, true, true)
                } else {
                    pendingGeoOrigin = origin
                    pendingGeoCallback = callback
                    runtimePermissionLauncher.launch(
                        arrayOf(
                            Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION
                        )
                    )
                }
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                val req = request ?: return
                val origin = req.origin?.toString() ?: ""
                if (!isAllowedNavigationUrl(origin)) {
                    runOnUiThread { req.deny() }
                    return
                }
                val needed = mutableListOf<String>()
                req.resources.forEach { r ->
                    if (r == PermissionRequest.RESOURCE_VIDEO_CAPTURE && ${hasCamera} && !hasPermission(Manifest.permission.CAMERA)) {
                        needed.add(Manifest.permission.CAMERA)
                    }
                    if (r == PermissionRequest.RESOURCE_AUDIO_CAPTURE && ${hasMic} && !hasPermission(Manifest.permission.RECORD_AUDIO)) {
                        needed.add(Manifest.permission.RECORD_AUDIO)
                    }
                }
                if (needed.isEmpty()) {
                    val granted = req.resources.filter { r ->
                        (r == PermissionRequest.RESOURCE_VIDEO_CAPTURE && ${hasCamera} && hasPermission(Manifest.permission.CAMERA)) ||
                        (r == PermissionRequest.RESOURCE_AUDIO_CAPTURE && ${hasMic} && hasPermission(Manifest.permission.RECORD_AUDIO)) ||
                        r == PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID
                    }
                    runOnUiThread {
                        if (granted.isNotEmpty()) req.grant(granted.toTypedArray()) else req.deny()
                    }
                } else {
                    pendingWebPermissionRequest = req
                    runtimePermissionLauncher.launch(needed.toTypedArray())
                }
            }
        }

        if (${config.fileDownloadEnabled}) {
            webView.setDownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
                if (!url.startsWith("https://") && !url.startsWith("http://")) return@setDownloadListener
                try {
                    val filename = URLUtil.guessFileName(url, contentDisposition, mimeType)
                    val req = DownloadManager.Request(Uri.parse(url)).apply {
                        setMimeType(mimeType)
                        addRequestHeader("User-Agent", userAgent)
                        CookieManager.getInstance().getCookie(url)?.let { addRequestHeader("Cookie", it) }
                        setTitle(filename)
                        setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                        setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename)
                    }
                    val dm = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
                    dm.enqueue(req)
                    Toast.makeText(this, "Downloading file…", Toast.LENGTH_SHORT).show()
                } catch (_: Exception) {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                    } catch (_: Exception) {
                        Toast.makeText(this, "Unable to download file.", Toast.LENGTH_SHORT).show()
                    }
                }
            }
        }
    }

    private fun injectNativeWebBridge() {
        val js = """
            (function() {
              if (!window.ApqoraNative) return;
              function mapState(name) {
                try { return window.ApqoraNative.getPermissionState(String(name || '')); } catch (e) { return 'prompt'; }
              }
              if (window.__apqoraNativePatched) {
                if (typeof window.__apqoraOnPermissionUpdate === 'function') window.__apqoraOnPermissionUpdate();
                return;
              }
              window.__apqoraNativePatched = true;
              var listeners = [];
              var pendingNotifResolvers = [];

              function ApqoraNotification(title, options) {
                var opts = options || {};
                this.title = String(title || '');
                this.body = String(opts.body || '');
                this.icon = String(opts.icon || '');
                try { window.ApqoraNative.showNotification(this.title, this.body); } catch (e) {}
              }
              Object.defineProperty(ApqoraNotification, 'permission', {
                configurable: true,
                get: function() { return mapState('notifications'); }
              });
              ApqoraNotification.requestPermission = function(cb) {
                var state = mapState('notifications');
                if (state === 'granted') {
                  if (typeof cb === 'function') cb('granted');
                  return Promise.resolve('granted');
                }
                return new Promise(function(resolve) {
                  pendingNotifResolvers.push(function(next) {
                    if (typeof cb === 'function') cb(next);
                    resolve(next);
                  });
                  try { window.ApqoraNative.requestPermission('notifications'); } catch (e) { resolve('denied'); }
                });
              };
              window.Notification = ApqoraNotification;

              if (navigator.permissions && typeof navigator.permissions.query === 'function') {
                var origQuery = navigator.permissions.query.bind(navigator.permissions);
                navigator.permissions.query = function(desc) {
                  var name = desc && desc.name ? String(desc.name) : '';
                  if (name === 'camera' || name === 'microphone' || name === 'geolocation' || name === 'notifications') {
                    var status = {
                      name: name,
                      state: mapState(name),
                      onchange: null,
                      addEventListener: function(t, fn) { if (t === 'change' && typeof fn === 'function') listeners.push({ s: status, fn: fn }); },
                      removeEventListener: function() {}
                    };
                    listeners.push({ s: status, fn: null });
                    return Promise.resolve(status);
                  }
                  return origQuery(desc);
                };
              }

              window.__apqoraOnPermissionUpdate = function() {
                var nState = mapState('notifications');
                while (pendingNotifResolvers.length > 0) {
                  var fn = pendingNotifResolvers.shift();
                  try { fn(nState); } catch (e) {}
                }
                for (var i = 0; i < listeners.length; i++) {
                  var item = listeners[i];
                  var updated = mapState(item.s.name);
                  if (item.s.state !== updated) {
                    item.s.state = updated;
                    if (typeof item.s.onchange === 'function') { try { item.s.onchange(); } catch (e) {} }
                    if (typeof item.fn === 'function') { try { item.fn(); } catch (e) {} }
                  }
                }
              };

              if (typeof navigator.vibrate === 'function') {
                var origVib = navigator.vibrate.bind(navigator);
                navigator.vibrate = function(pattern) {
                  try {
                    var ms = Array.isArray(pattern) ? (pattern[0] || 50) : Number(pattern || 50);
                    if (window.ApqoraNative.vibrate(ms)) return true;
                  } catch (e) {}
                  return origVib(pattern);
                };
              }
            })();
        """.trimIndent()
        runOnUiThread {
            webView.evaluateJavascript(js, null)
        }
    }

    private fun notifyWebPermissionStateChanged() {
        val url = currentPageUrl ?: return
        if (!isAllowedNavigationUrl(url)) return
        runOnUiThread {
            webView.evaluateJavascript("window.__apqoraOnPermissionUpdate && window.__apqoraOnPermissionUpdate();", null)
        }
    }

    private fun requestNativePermissionByKind(kind: String) {
        val perms = mutableListOf<String>()
        when (kind) {
            "notifications" -> {
                if (${hasNotifications} && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                    !hasPermission(Manifest.permission.POST_NOTIFICATIONS)) {
                    perms.add(Manifest.permission.POST_NOTIFICATIONS)
                }
            }
            "camera" -> {
                if (${hasCamera} && !hasPermission(Manifest.permission.CAMERA)) {
                    perms.add(Manifest.permission.CAMERA)
                }
            }
            "microphone" -> {
                if (${hasMic} && !hasPermission(Manifest.permission.RECORD_AUDIO)) {
                    perms.add(Manifest.permission.RECORD_AUDIO)
                }
            }
            "geolocation", "location" -> {
                if (${hasLocation}) {
                    if (!hasPermission(Manifest.permission.ACCESS_FINE_LOCATION)) perms.add(Manifest.permission.ACCESS_FINE_LOCATION)
                    if (!hasPermission(Manifest.permission.ACCESS_COARSE_LOCATION)) perms.add(Manifest.permission.ACCESS_COARSE_LOCATION)
                }
            }
            "contacts" -> {
                if (${hasContacts} && !hasPermission(Manifest.permission.READ_CONTACTS)) {
                    perms.add(Manifest.permission.READ_CONTACTS)
                }
            }
            "media" -> {
                if (${hasMediaAccess}) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        if (!hasPermission(Manifest.permission.READ_MEDIA_IMAGES)) perms.add(Manifest.permission.READ_MEDIA_IMAGES)
                        if (!hasPermission(Manifest.permission.READ_MEDIA_VIDEO)) perms.add(Manifest.permission.READ_MEDIA_VIDEO)
                        if (!hasPermission(Manifest.permission.READ_MEDIA_AUDIO)) perms.add(Manifest.permission.READ_MEDIA_AUDIO)
                    } else if (!hasPermission(Manifest.permission.READ_EXTERNAL_STORAGE)) {
                        perms.add(Manifest.permission.READ_EXTERNAL_STORAGE)
                    }
                }
            }
        }
        if (perms.isEmpty()) {
            notifyWebPermissionStateChanged()
        } else {
            runtimePermissionLauncher.launch(perms.toTypedArray())
        }
    }

    private fun openAppPermissionSettings() {
        try {
            val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.fromParts("package", packageName, null)
            }
            startActivity(intent)
        } catch (_: Exception) {
            Toast.makeText(this, "Open Android Settings -> Apps to manage permissions.", Toast.LENGTH_SHORT).show()
        }
    }

    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                when ("${config.backButtonBehavior}") {
                    "confirm_exit" -> {
                        if (webView.canGoBack()) {
                            webView.goBack()
                        } else {
                            AlertDialog.Builder(this@MainActivity)
                                .setTitle(getString(R.string.app_name))
                                .setMessage("Exit the application?")
                                .setPositiveButton("Exit") { _, _ -> finish() }
                                .setNegativeButton("Stay", null)
                                .show()
                        }
                    }
                    "reload_home" -> {
                        if (webView.url != startUrl) webView.loadUrl(startUrl) else finish()
                    }
                    else -> {
                        if (webView.canGoBack()) webView.goBack() else finish()
                    }
                }
            }
        })
    }

    /**
     * Prompts for ALL enabled runtime permissions upfront, tracking each permission individually
     * so newly added permissions (e.g. READ_CONTACTS) are still requested after an app upgrade.
     */
    private fun requestAllStartupPermissions() {
        val prefs = getSharedPreferences("apqora_prefs", Context.MODE_PRIVATE)
        val alreadyRequested = prefs.getStringSet("requested_perms_set", emptySet())?.toMutableSet() ?: mutableSetOf()

        val toRequest = linkedSetOf<String>()
        if (${hasCamera} && !hasPermission(Manifest.permission.CAMERA)) {
            toRequest.add(Manifest.permission.CAMERA)
        }
        if (${hasMic} && !hasPermission(Manifest.permission.RECORD_AUDIO)) {
            toRequest.add(Manifest.permission.RECORD_AUDIO)
        }
        if (${hasLocation}) {
            if (!hasPermission(Manifest.permission.ACCESS_FINE_LOCATION)) {
                toRequest.add(Manifest.permission.ACCESS_FINE_LOCATION)
            }
            if (!hasPermission(Manifest.permission.ACCESS_COARSE_LOCATION)) {
                toRequest.add(Manifest.permission.ACCESS_COARSE_LOCATION)
            }
        }
        if (${hasContacts} && !hasPermission(Manifest.permission.READ_CONTACTS)) {
            toRequest.add(Manifest.permission.READ_CONTACTS)
        }
        if (${hasNotifications} && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (!hasPermission(Manifest.permission.POST_NOTIFICATIONS)) {
                toRequest.add(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
        if (${hasMediaAccess}) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                if (!hasPermission(Manifest.permission.READ_MEDIA_IMAGES)) {
                    toRequest.add(Manifest.permission.READ_MEDIA_IMAGES)
                }
                if (!hasPermission(Manifest.permission.READ_MEDIA_VIDEO)) {
                    toRequest.add(Manifest.permission.READ_MEDIA_VIDEO)
                }
                if (!hasPermission(Manifest.permission.READ_MEDIA_AUDIO)) {
                    toRequest.add(Manifest.permission.READ_MEDIA_AUDIO)
                }
            } else if (!hasPermission(Manifest.permission.READ_EXTERNAL_STORAGE)) {
                toRequest.add(Manifest.permission.READ_EXTERNAL_STORAGE)
            }
        } else if (${hasFileAccess} && Build.VERSION.SDK_INT <= Build.VERSION_CODES.S_V2) {
            if (!hasPermission(Manifest.permission.READ_EXTERNAL_STORAGE)) {
                toRequest.add(Manifest.permission.READ_EXTERNAL_STORAGE)
            }
        }

        val newlyNeeded = toRequest.filter { !alreadyRequested.contains(it) }
        if (newlyNeeded.isNotEmpty()) {
            alreadyRequested.addAll(newlyNeeded)
            prefs.edit().putStringSet("requested_perms_set", alreadyRequested).apply()
            runtimePermissionLauncher.launch(newlyNeeded.toTypedArray())
        }
    }

    private fun isAllowedOrigin(url: String): Boolean {
        return try {
            val uri = Uri.parse(url)
            val origin = "\${uri.scheme}://\${uri.host}\${if (uri.port != -1 && uri.port != 443 && uri.port != 80) ":\${uri.port}" else ""}"
            allowedOrigins.contains(origin)
        } catch (_: Exception) {
            false
        }
    }

    private fun isAllowedNavigationUrl(url: String): Boolean {
        if (isAllowedOrigin(url)) return true
        return try {
            val uri = Uri.parse(url)
            val host = uri.host?.lowercase() ?: return false
            if (primaryApexHost.isNotEmpty() && (host == primaryApexHost || host.endsWith(".\$primaryApexHost"))) {
                return uri.scheme == "https" || uri.scheme == "http"
            }
            false
        } catch (_: Exception) {
            false
        }
    }

    /**
     * Allows recognized HTTPS OAuth/SSO providers inside WebView navigation so popup and
     * redirect sign-in flows preserve cookies/session in-app.
     * IMPORTANT: ApqoraNative bridge is NEVER exposed to these origins.
     */
    private fun isAllowedOAuthUrl(url: String): Boolean {
        return try {
            val uri = Uri.parse(url)
            if (uri.scheme != "https") return false
            val host = uri.host?.lowercase() ?: return false
            val exactHosts = setOf(
                "accounts.google.com",
                "accounts.youtube.com",
                "myaccount.google.com",
                "oauth2.googleapis.com",
                "apis.google.com",
                "content.googleapis.com",
                "ssl.gstatic.com",
                "www.gstatic.com",
                "appleid.apple.com",
                "login.microsoftonline.com",
                "login.live.com",
                "github.com",
                "www.facebook.com",
                "m.facebook.com",
                "api.twitter.com",
                "twitter.com",
                "x.com",
                "discord.com",
                "auth0.com",
                "clerk.accounts.dev"
            )
            if (exactHosts.contains(host)) return true
            if (Regex("^accounts\\\\.google\\\\.[a-z.]{2,6}$").matches(host)) return true
            val suffixes = listOf(
                ".googleusercontent.com",
                ".gstatic.com",
                ".googleapis.com",
                ".firebaseapp.com",
                ".web.app",
                ".auth0.com",
                ".clerk.accounts.dev",
                ".clerk.com",
                ".accounts.dev",
                ".supabase.co",
                ".okta.com",
                ".onelogin.com",
                ".apple.com",
                ".microsoftonline.com",
                ".facebook.com",
                ".github.com",
                ".discord.com"
            )
            suffixes.any { host.endsWith(it) }
        } catch (_: Exception) {
            false
        }
    }

    @Suppress("unused")
    private fun isOnline(): Boolean {
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val network = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(network) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    private fun showOfflineScreen() {
        swipeRefresh.isRefreshing = false
        progressBar.visibility = View.GONE
        webView.loadUrl("file:///android_asset/offline.html")
    }

    private fun hasPermission(permission: String): Boolean {
        return ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED
    }
}
`;
}

function buildBridgeKt(pkg: string, hasCustomIcon: boolean): string {
  const iconRes = hasCustomIcon ? 'R.drawable.apqora_custom_icon' : 'R.drawable.ic_launcher_foreground';
  return `package ${pkg}

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.provider.ContactsContract
import android.webkit.JavascriptInterface
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject

/**
 * Origin-restricted, thread-safe native Android bridge generated by APQORA (HackifyPro).
 * Bridges permissions, native notifications (with website logo), contacts, share sheet, and haptics.
 */
class ApqoraBridge(
    private val context: Context,
    private val allowedOrigins: Set<String>,
    private val primaryApexHost: String,
    private val shareEnabled: Boolean,
    private val vibrateEnabled: Boolean,
    private val currentUrlProvider: () -> String?,
    private val onRequestPermission: (String) -> Unit,
    private val onOpenSettings: () -> Unit
) {
    private fun isOriginTrusted(): Boolean {
        val current = currentUrlProvider() ?: return false
        return try {
            val uri = Uri.parse(current)
            val origin = "\${uri.scheme}://\${uri.host}\${if (uri.port != -1 && uri.port != 443 && uri.port != 80) ":\${uri.port}" else ""}"
            if (allowedOrigins.contains(origin)) return true
            val host = uri.host?.lowercase() ?: return false
            primaryApexHost.isNotEmpty() && (host == primaryApexHost || host.endsWith(".\$primaryApexHost")) &&
                (uri.scheme == "https" || uri.scheme == "http")
        } catch (_: Exception) {
            false
        }
    }

    private fun granted(perm: String): Boolean {
        return ContextCompat.checkSelfPermission(context, perm) == PackageManager.PERMISSION_GRANTED
    }

    @JavascriptInterface
    fun getPermissionState(kind: String): String {
        if (!isOriginTrusted()) return "denied"
        return when (kind.lowercase()) {
            "notifications" -> {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || granted(Manifest.permission.POST_NOTIFICATIONS)) "granted" else "prompt"
            }
            "camera" -> if (granted(Manifest.permission.CAMERA)) "granted" else "prompt"
            "microphone" -> if (granted(Manifest.permission.RECORD_AUDIO)) "granted" else "prompt"
            "contacts" -> if (granted(Manifest.permission.READ_CONTACTS)) "granted" else "prompt"
            "geolocation", "location" -> {
                if (granted(Manifest.permission.ACCESS_FINE_LOCATION) || granted(Manifest.permission.ACCESS_COARSE_LOCATION)) "granted" else "prompt"
            }
            "media" -> {
                val ok = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    granted(Manifest.permission.READ_MEDIA_IMAGES) || granted(Manifest.permission.READ_MEDIA_VIDEO)
                } else {
                    granted(Manifest.permission.READ_EXTERNAL_STORAGE)
                }
                if (ok) "granted" else "prompt"
            }
            else -> "prompt"
        }
    }

    @JavascriptInterface
    fun getContacts(): String {
        if (!isOriginTrusted()) return "[]"
        if (!granted(Manifest.permission.READ_CONTACTS)) {
            onRequestPermission("contacts")
            return "[]"
        }
        val list = JSONArray()
        return try {
            val projection = arrayOf(
                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                ContactsContract.CommonDataKinds.Phone.NUMBER
            )
            context.contentResolver.query(
                ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                projection,
                null,
                null,
                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " ASC"
            )?.use { cursor ->
                val nameIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
                val phoneIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
                val seen = HashSet<String>()
                while (cursor.moveToNext() && list.length() < 500) {
                    val name = if (nameIdx >= 0) cursor.getString(nameIdx) ?: "" else ""
                    val phone = if (phoneIdx >= 0) cursor.getString(phoneIdx) ?: "" else ""
                    val key = "$name|$phone"
                    if (phone.isNotBlank() && seen.add(key)) {
                        list.put(JSONObject().put("name", name).put("phone", phone))
                    }
                }
            }
            list.toString()
        } catch (_: Exception) {
            "[]"
        }
    }

    @JavascriptInterface
    fun requestPermission(kind: String) {
        if (!isOriginTrusted()) return
        onRequestPermission(kind.lowercase())
    }

    @JavascriptInterface
    fun openAppSettings() {
        if (!isOriginTrusted()) return
        onOpenSettings()
    }

    @JavascriptInterface
    fun showNotification(title: String, body: String): Boolean {
        if (!isOriginTrusted()) return false
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !granted(Manifest.permission.POST_NOTIFICATIONS)) {
            onRequestPermission("notifications")
            return false
        }
        val channelId = "apqora_app_alerts"
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                channelId,
                context.getString(R.string.app_name),
                NotificationManager.IMPORTANCE_HIGH
            )
            manager.createNotificationChannel(channel)
        }
        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pendingIntent = PendingIntent.getActivity(
            context,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val largeIcon = try {
            BitmapFactory.decodeResource(context.resources, ${iconRes})
        } catch (_: Exception) {
            null
        }
        val builder = NotificationCompat.Builder(context, channelId)
            .setSmallIcon(${iconRes})
            .setContentTitle(title.ifBlank { context.getString(R.string.app_name) }.take(120))
            .setContentText(body.take(500))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(pendingIntent)
            .setAutoCancel(true)
        if (largeIcon != null) builder.setLargeIcon(largeIcon)
        manager.notify((System.currentTimeMillis() and 0x7fffffffL).toInt(), builder.build())
        return true
    }

    @JavascriptInterface
    fun shareText(title: String, text: String, url: String): Boolean {
        if (!shareEnabled || !isOriginTrusted()) return false
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, title.take(120))
            putExtra(Intent.EXTRA_TEXT, "$text $url".trim().take(2000))
        }
        val chooser = Intent.createChooser(intent, title.take(60))
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(chooser)
        return true
    }

    @JavascriptInterface
    fun vibrate(durationMs: Long): Boolean {
        if (!vibrateEnabled || !isOriginTrusted()) return false
        val clamped = durationMs.coerceIn(10L, 400L)
        @Suppress("DEPRECATION")
        val vibrator = context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator ?: return false
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            vibrator.vibrate(VibrationEffect.createOneShot(clamped, VibrationEffect.DEFAULT_AMPLITUDE))
        } else {
            @Suppress("DEPRECATION")
            vibrator.vibrate(clamped)
        }
        return true
    }
}
`;
}

function buildFcmServiceKt(pkg: string, hasCustomIcon: boolean): string {
  const iconRes = hasCustomIcon ? 'R.drawable.apqora_custom_icon' : 'R.drawable.ic_launcher_foreground';
  return `package ${pkg}

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.graphics.BitmapFactory
import android.os.Build
import androidx.core.app.NotificationCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/**
 * Generated by APQORA (HackifyPro).
 * Requires google-services.json in app/ and configured FCM backend sender.
 */
class ApqoraMessagingService : FirebaseMessagingService() {

    override fun onMessageReceived(message: RemoteMessage) {
        val title = message.notification?.title ?: getString(R.string.app_name)
        val body = message.notification?.body ?: return
        val channelId = "apqora_default"
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(channelId, "App Notifications", NotificationManager.IMPORTANCE_DEFAULT)
            manager.createNotificationChannel(channel)
        }

        val largeIcon = try {
            BitmapFactory.decodeResource(resources, ${iconRes})
        } catch (_: Exception) {
            null
        }

        val builder = NotificationCompat.Builder(this, channelId)
            .setSmallIcon(${iconRes})
            .setContentTitle(title)
            .setContentText(body)
            .setAutoCancel(true)
        if (largeIcon != null) {
            builder.setLargeIcon(largeIcon)
        }

        manager.notify(System.currentTimeMillis().toInt(), builder.build())
    }
}
`;
}

function buildOfflineHtml(config: AppConfig): string {
  const safeName = escapeXml(config.appName);
  const safeMessage = escapeXml(
    config.offlineMessage || 'Please check your internet connection and tap retry to reload.'
  );
  const safeUrl = escapeXml(config.websiteUrl);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Offline — ${safeName}</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #f8fafc; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px; }
    .card { max-width: 360px; width: 100%; border: 1px solid #1e293b; background: #111827; border-radius: 16px; padding: 28px; text-align: center; }
    h1 { font-size: 20px; margin: 0 0 8px; }
    p { font-size: 14px; color: #94a3b8; line-height: 1.5; margin: 0 0 20px; }
    a { display: inline-block; background: #059669; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; padding: 12px 24px; border-radius: 10px; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Connection Lost</h1>
    <p>${safeMessage}</p>
    <a href="${safeUrl}">Retry Connection</a>
  </div>
</body>
</html>
`;
}

export async function generateAndroidProjectZip(
  buildId: string,
  config: AppConfig
): Promise<GeneratedProjectResult> {
  const logs: BuildLogEntry[] = [];
  logs.push(logEntry('info', 'init', `Preparing isolated workspace for ${config.packageName} (${config.versionName}+${config.versionCode})`));

  const zip = new JSZip();
  const pkgPath = config.packageName.replace(/\./g, '/');
  const rootName = config.packageName.replace(/\./g, '-');
  const root = zip.folder(rootName);
  if (!root) throw new Error('Failed to initialize ZIP archive root.');

  const primaryHost = (() => {
    try {
      return new URL(config.websiteUrl).hostname;
    } catch {
      return 'example.com';
    }
  })();

  const files: Record<string, string> = {
    'settings.gradle.kts': `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "${rootName}"
include(":app")
`,
    'build.gradle.kts': `plugins {
    id("com.android.application") version "8.4.2" apply false
    id("org.jetbrains.kotlin.android") version "1.9.24" apply false
}
`,
    'gradle.properties': `org.gradle.jvmargs=-Xmx2048m -XX:+UseParallelGC -Dfile.encoding=UTF-8
org.gradle.parallel=true
org.gradle.caching=true
android.useAndroidX=true
android.nonTransitiveRClass=true
kotlin.code.style=official
`,
    'app/build.gradle.kts': `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "${config.packageName}"
    compileSdk = 34

    defaultConfig {
        applicationId = "${config.packageName}"
        minSdk = 24
        targetSdk = 34
        versionCode = ${config.versionCode}
        versionName = "${sanitizeKotlinString(config.versionName)}"
    }

    signingConfigs {
        create("release") {
            val keystorePath = System.getenv("APQORA_KEYSTORE_PATH")
            if (!keystorePath.isNullOrBlank()) {
                storeFile = file(keystorePath)
                storePassword = System.getenv("APQORA_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("APQORA_KEY_ALIAS")
                keyPassword = System.getenv("APQORA_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            if (!System.getenv("APQORA_KEYSTORE_PATH").isNullOrBlank()) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.0")
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
    implementation("com.google.android.material:material:1.12.0")${
      config.pushNotificationsEnabled
        ? '\n    implementation(platform("com.google.firebase:firebase-bom:33.1.2"))\n    implementation("com.google.firebase:firebase-messaging-ktx")'
        : ''
    }
}
`,
    'app/proguard-rules.pro': `-keep class ${config.packageName}.MainActivity { *; }
-keep class ${config.packageName}.ApqoraBridge { *; }
-keepclassmembers class ${config.packageName}.ApqoraBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes *Annotation*,JavascriptInterface
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class androidx.swiperefreshlayout.widget.SwipeRefreshLayout { *; }
`,
    'app/src/main/AndroidManifest.xml': buildManifestXml(config),
    [`app/src/main/java/${pkgPath}/MainActivity.kt`]: buildMainActivityKt(config),
    [`app/src/main/java/${pkgPath}/ApqoraBridge.kt`]: buildBridgeKt(
      config.packageName,
      extractValidIconAsset(config.iconDataUrl) !== null
    ),
    'app/src/main/res/layout/activity_main.xml': `<?xml version="1.0" encoding="utf-8"?>
<androidx.swiperefreshlayout.widget.SwipeRefreshLayout
    xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/apqora_swipe_refresh"
    android:layout_width="match_parent"
    android:layout_height="match_parent">

    <FrameLayout
        android:layout_width="match_parent"
        android:layout_height="match_parent">

        <WebView
            android:id="@+id/apqora_webview"
            android:layout_width="match_parent"
            android:layout_height="match_parent" />

        <ProgressBar
            android:id="@+id/apqora_progress"
            style="?android:attr/progressBarStyleHorizontal"
            android:layout_width="match_parent"
            android:layout_height="3dp"
            android:indeterminate="false"
            android:max="100"
            android:progressTint="@color/apqora_accent"
            android:visibility="gone" />
    </FrameLayout>
</androidx.swiperefreshlayout.widget.SwipeRefreshLayout>
`,
    'app/src/main/res/values/strings.xml': `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">${escapeXml(config.appName)}</string>
</resources>
`,
    'app/src/main/res/values/colors.xml': `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="apqora_status_bar">${escapeXml(config.statusBarColor || '#0F172A')}</color>
    <color name="apqora_nav_bar">${escapeXml(config.navigationBarColor || '#0F172A')}</color>
    <color name="apqora_accent">#059669</color>
    <color name="apqora_splash_bg">${escapeXml(config.splashBgColor || '#0F172A')}</color>
</resources>
`,
    'app/src/main/res/values/themes.xml': `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.ApqoraApp" parent="Theme.Material3.DayNight.NoActionBar">
        <item name="android:statusBarColor">@color/apqora_status_bar</item>
        <item name="android:navigationBarColor">@color/apqora_nav_bar</item>
        <item name="android:windowLightStatusBar">${config.statusBarStyle === 'dark'}</item>
        <item name="android:windowBackground">@color/apqora_splash_bg</item>
    </style>
</resources>
`,
    'app/src/main/res/xml/network_security_config.xml': `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="${config.websiteUrl.trim().toLowerCase().startsWith('http://')}">
        <trust-anchors>
            <certificates src="system" />
        </trust-anchors>
    </base-config>
    <domain-config cleartextTrafficPermitted="${config.websiteUrl.trim().toLowerCase().startsWith('http://')}">
        <domain includeSubdomains="true">${escapeXml(primaryHost)}</domain>
    </domain-config>
</network-security-config>
`,
    'app/src/main/res/xml/file_paths.xml': `<?xml version="1.0" encoding="utf-8"?>
<paths>
    <external-path name="downloads" path="Download/" />
    <cache-path name="cache" path="/" />
</paths>
`,
    'app/src/main/res/drawable/ic_launcher_foreground.xml': `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="64"
    android:viewportHeight="64">
    <path android:fillColor="#0F172A" android:pathData="M0,0h64v64h-64z"/>
    <path android:fillColor="#059669" android:pathData="M31.4,13 L13,49 L23.2,49 L31.4,31.8 L29.1,26.8 Z"/>
    <path android:fillColor="#1E293B" android:pathData="M32.6,13 L30.2,26.2 L36.2,38.6 L41.8,49 L51,49 Z"/>
    <path android:fillColor="#00A66C" android:pathData="M18.6,38.5 L32.2,29.6 L38.2,35.8 L26.8,39.2 L22.2,49 L13,49 Z"/>
    <path android:fillColor="#06B6D4" android:pathData="M32.2,21.8 L27.4,31.6 L35.4,27.2 Z"/>
    <path android:fillColor="#E2E8F0" android:pathData="M39.2,40.4 L34.6,43.2 L38.6,49 L46.8,49 Z"/>
</vector>
`,
    'app/src/main/assets/offline.html': buildOfflineHtml(config),
    '.github/workflows/build-apk.yml': `name: Build Android APK
on:
  workflow_dispatch:
  push:
    branches: [main]
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: '17'
      - uses: android-actions/setup-android@v3
      - uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '8.7'
      - name: Build Android APK (release-signed if keystore secrets set, else installable debug-signed)
        env:
          APQORA_KEYSTORE_BASE64: \${{ secrets.APQORA_KEYSTORE_BASE64 }}
          APQORA_KEYSTORE_PASSWORD: \${{ secrets.APQORA_KEYSTORE_PASSWORD }}
          APQORA_KEY_ALIAS: \${{ secrets.APQORA_KEY_ALIAS }}
          APQORA_KEY_PASSWORD: \${{ secrets.APQORA_KEY_PASSWORD }}
        run: |
          if [ -n "$APQORA_KEYSTORE_BASE64" ] && [ -n "$APQORA_KEYSTORE_PASSWORD" ] && [ -n "$APQORA_KEY_ALIAS" ] && [ -n "$APQORA_KEY_PASSWORD" ]; then
            printf '%s' "$APQORA_KEYSTORE_BASE64" | tr -d '[:space:]' | base64 -d > /tmp/apqora-release.jks
            APQORA_KEYSTORE_PATH=/tmp/apqora-release.jks gradle assembleRelease --no-daemon --parallel --build-cache --configure-on-demand -x lintVitalRelease -x lintVitalAnalyzeRelease
          else
            echo "::notice::Release keystore secrets not fully configured; building installable debug-signed APK."
            gradle assembleDebug --no-daemon --parallel --build-cache --configure-on-demand -x lint
          fi
      - name: Upload APK artifact
        uses: actions/upload-artifact@v4
        with:
          name: ${rootName}-apk
          path: app/build/outputs/apk/**/*.apk
`,
    'BUILD_INSTRUCTIONS.md': `# ${config.appName} — Android Kotlin Project

Generated by **APQORA** (A product of **HackifyPro**).

- **Website URL**: ${config.websiteUrl}
- **Package Name**: ${config.packageName}
- **Version**: ${config.versionName} (code ${config.versionCode})
- **Selected Permissions**: ${config.permissions.join(', ')}

## Build on Linux / macOS / Windows (Android Studio or CLI)

1. Install **OpenJDK 17**, **Gradle 8.7+**, and **Android SDK Build-Tools 34.0.0**.
2. Open this folder in Android Studio or set \`ANDROID_SDK_ROOT\`.
3. Create a release keystore (never commit it):
   \`\`\`bash
   keytool -genkey -v -keystore release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias mykey
   \`\`\`
4. Export signing environment variables:
   \`\`\`bash
   export APQORA_KEYSTORE_PATH=/secure/path/release.jks
   export APQORA_KEYSTORE_PASSWORD=...
   export APQORA_KEY_ALIAS=mykey
   export APQORA_KEY_PASSWORD=...
   \`\`\`
5. Compile the release APK:
   \`\`\`bash
   gradle assembleRelease
   \`\`\`
6. Output APK will be generated at \`app/build/outputs/apk/release/app-release.apk\`.

## Push Notifications (if enabled)
Place your \`google-services.json\` inside \`app/\` and apply the \`com.google.gms.google-services\` plugin before running Gradle.
`,
    'apqora.config.json': JSON.stringify(
      {
        generator: 'APQORA by HackifyPro',
        generatedAt: new Date().toISOString(),
        config: {
          ...config,
          iconDataUrl: config.iconDataUrl ? '[embedded-in-res]' : null,
        },
      },
      null,
      2
    ),
  };

  if (config.pushNotificationsEnabled) {
    files[`app/src/main/java/${pkgPath}/ApqoraMessagingService.kt`] = buildFcmServiceKt(
      config.packageName,
      extractValidIconAsset(config.iconDataUrl) !== null
    );
    logs.push(logEntry('info', 'configure', 'Included ApqoraMessagingService.kt for Firebase Cloud Messaging.'));
  }

  for (const [filePath, content] of Object.entries(files)) {
    root.file(filePath, content);
  }

  // Embed user-uploaded app logo (PNG / JPEG / WebP) as adaptive + legacy launcher icons
  const customIcon = extractValidIconAsset(config.iconDataUrl);
  if (customIcon) {
    root.file(`app/src/main/res/drawable-nodpi/apqora_custom_icon.${customIcon.ext}`, customIcon.buffer);
    root.file(`app/src/main/res/mipmap-nodpi/ic_launcher.${customIcon.ext}`, customIcon.buffer);
    root.file(`app/src/main/res/mipmap-nodpi/ic_launcher_round.${customIcon.ext}`, customIcon.buffer);
    const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/apqora_splash_bg" />
    <foreground>
        <inset android:drawable="@drawable/apqora_custom_icon" android:inset="16%" />
    </foreground>
</adaptive-icon>
`;
    root.file('app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml', adaptiveXml);
    root.file('app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml', adaptiveXml);
    logs.push(logEntry('info', 'branding', `Embedded uploaded ${customIcon.ext.toUpperCase()} app logo as adaptive + legacy launcher icons.`));
  } else {
    const defaultAdaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/apqora_splash_bg" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
`;
    root.file('app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml', defaultAdaptiveXml);
    root.file('app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml', defaultAdaptiveXml);
    root.file('app/src/main/res/mipmap-anydpi/ic_launcher.xml', `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item android:drawable="@drawable/ic_launcher_foreground" />
</layer-list>
`);
    root.file('app/src/main/res/mipmap-anydpi/ic_launcher_round.xml', `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item android:drawable="@drawable/ic_launcher_foreground" />
</layer-list>
`);
    if (config.iconDataUrl) {
      logs.push(logEntry('warn', 'branding', 'Uploaded icon skipped (must be a valid PNG/JPEG/WebP data URL); using default vector launcher icon.'));
    }
  }

  logs.push(logEntry('info', 'manifest', `Applied ${config.permissions.length} explicit Android permission(s).`));
  logs.push(logEntry('info', 'security', 'Configured SSL fail-closed WebViewClient, mixed-content block, and origin-restricted JS bridge.'));
  logs.push(logEntry('info', 'packaging', `Compressing ${Object.keys(files).length} generated Kotlin/Gradle project files into ZIP archive...`));

  const zipBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  const sha256Checksum = crypto.createHash('sha256').update(zipBuffer).digest('hex');

  const safeSlug = config.packageName.replace(/[^a-z0-9._-]/gi, '_');
  const filename = `${safeSlug}-v${config.versionName}-c${config.versionCode}-android-project.zip`;
  const relativePath = path.join(buildId, filename);
  const fullPath = resolveSafeChildPath(ARTIFACTS_DIR, relativePath);
  if (!fullPath) {
    throw new Error('Unsafe artifact path rejected.');
  }

  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, zipBuffer);

  logs.push(logEntry('info', 'artifact', `Generated ${filename} (${zipBuffer.byteLength} bytes).`));
  logs.push(logEntry('info', 'checksum', `SHA-256: ${sha256Checksum}`));
  logs.push(
    logEntry(
      'warn',
      'worker',
      'Android SDK / Gradle / signing keystore are not installed on this server. Real Kotlin/Gradle project ZIP is ready for download and local or CI APK compilation (.github/workflows/build-apk.yml).'
    )
  );

  return {
    relativePath,
    filename,
    sizeBytes: zipBuffer.byteLength,
    sha256Checksum,
    generatedFiles: Object.keys(files),
    logs,
  };
}
