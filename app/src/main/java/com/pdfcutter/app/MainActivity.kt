package com.pdfcutter.app

import android.content.Context
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.pdmodel.PDDocument
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        PDFBoxResourceLoader.init(applicationContext)
        setContent {
            MaterialTheme {
                CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
                    Surface(modifier = Modifier.fillMaxSize()) { PdfCutterApp() }
                }
            }
        }
    }
}

fun normalizeDigits(s: String): String {
    val sb = StringBuilder()
    for (c in s) {
        val r: Char = when (c) {
            in '\u06F0'..'\u06F9' -> '0' + (c - '\u06F0')
            in '\u0660'..'\u0669' -> '0' + (c - '\u0660')
            '\u060C', '\u061B', ';' -> ','
            '\u2013', '\u2014', '\u0640', '\u2212' -> '-'
            else -> c
        }
        sb.append(r)
    }
    return sb.toString()
}

// ورودی مثل: 20-40, 45, 50-52  ->  مجموعه صفحات
fun parseRanges(raw: String, max: Int): Pair<Set<Int>, String?> {
    val out = sortedSetOf<Int>()
    val parts = normalizeDigits(raw).split(',', ' ').map { it.trim() }.filter { it.isNotEmpty() }
    if (parts.isEmpty()) return Pair(emptySet(), "بازه‌ای وارد نشده است")
    for (p in parts) {
        val seg = p.split('-')
        val a = seg[0].toIntOrNull()
        val b = when (seg.size) {
            1 -> a
            2 -> seg[1].toIntOrNull()
            else -> null
        }
        if (a == null || b == null) return Pair(emptySet(), "ورودی نامعتبر: $p")
        val lo = minOf(a, b)
        val hi = maxOf(a, b)
        if (lo < 1 || hi > max) return Pair(emptySet(), "خارج از محدوده (1 تا $max): $p")
        for (i in lo..hi) out.add(i)
    }
    return Pair(out, null)
}

fun displayName(ctx: Context, uri: Uri): String {
    var name = "document.pdf"
    ctx.contentResolver.query(uri, null, null, null, null)?.use { c ->
        val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
        if (idx >= 0 && c.moveToFirst()) name = c.getString(idx) ?: name
    }
    return name
}

fun extractPages(ctx: Context, src: File, dest: Uri, pages: List<Int>) {
    PDDocument.load(src).use { source ->
        PDDocument().use { target ->
            for (p in pages) {
                target.importPage(source.getPage(p - 1))
            }
            val stream = ctx.contentResolver.openOutputStream(dest)
                ?: throw IllegalStateException("امکان نوشتن فایل نیست")
            stream.use { target.save(it) }
        }
    }
}

@Composable
fun PdfCutterApp() {
    val ctx = androidx.compose.ui.platform.LocalContext.current
    val scope = rememberCoroutineScope()

    var fileName by remember { mutableStateOf("") }
    var pageCount by remember { mutableStateOf(0) }
    var selected by remember { mutableStateOf(setOf<Int>()) }
    var rangeText by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var status by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }

    val sourceFile = remember { File(ctx.cacheDir, "source.pdf") }

    val pickLauncher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            scope.launch {
                busy = true
                status = "در حال خواندن فایل..."
                val result = withContext(Dispatchers.IO) {
                    runCatching {
                        ctx.contentResolver.openInputStream(uri)!!.use { input ->
                            sourceFile.outputStream().use { output -> input.copyTo(output) }
                        }
                        val count = PDDocument.load(sourceFile).use { it.numberOfPages }
                        Pair(displayName(ctx, uri), count)
                    }
                }
                result.onSuccess {
                    fileName = it.first
                    pageCount = it.second
                    selected = emptySet()
                    rangeText = ""
                    error = null
                    status = "فایل بارگذاری شد."
                }.onFailure {
                    status = "خطا در خواندن فایل: ${it.message}"
                }
                busy = false
            }
        }
    }

    val saveLauncher = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/pdf")) { uri ->
        if (uri != null) {
            scope.launch {
                busy = true
                status = "در حال ساخت PDF جدید..."
                val pages = selected.sorted()
                val result = withContext(Dispatchers.IO) {
                    runCatching { extractPages(ctx, sourceFile, uri, pages) }
                }
                status = result.fold(
                    onSuccess = { "انجام شد ✅ (${pages.size} صفحه ذخیره شد)" },
                    onFailure = { "خطا: ${it.message}" }
                )
                busy = false
            }
        }
    }

    Column(
        modifier = Modifier.fillMaxSize().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Text("برش PDF", style = MaterialTheme.typography.headlineSmall)

        Button(
            onClick = { pickLauncher.launch(arrayOf("application/pdf")) },
            enabled = !busy,
            modifier = Modifier.fillMaxWidth()
        ) { Text("انتخاب فایل PDF") }

        if (pageCount > 0) {
            Text("$fileName  —  $pageCount صفحه")

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedTextField(
                    value = rangeText,
                    onValueChange = { rangeText = it },
                    label = { Text("بازه، مثلا 20-40, 45, 50-52") },
                    singleLine = true,
                    modifier = Modifier.weight(1f)
                )
                Button(onClick = {
                    val (set, err) = parseRanges(rangeText, pageCount)
                    error = err
                    if (err == null) {
                        selected = selected + set
                        rangeText = ""
                    }
                }) { Text("افزودن") }
            }
            if (error != null) {
                Text(error!!, color = MaterialTheme.colorScheme.error)
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = { selected = (1..pageCount).toSet() }) { Text("انتخاب همه") }
                OutlinedButton(onClick = { selected = emptySet() }) { Text("پاک کردن انتخاب") }
            }

            Text("${selected.size} صفحه انتخاب شده  (برای انتخاب/لغو دستی روی شماره بزنید)")

            LazyVerticalGrid(
                columns = GridCells.Adaptive(56.dp),
                modifier = Modifier.weight(1f).fillMaxWidth()
            ) {
                items(pageCount) { idx ->
                    val page = idx + 1
                    val isSel = page in selected
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .padding(3.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .background(
                                if (isSel) MaterialTheme.colorScheme.primary
                                else MaterialTheme.colorScheme.surfaceVariant
                            )
                            .clickable {
                                selected = if (isSel) selected - page else selected + page
                            }
                            .padding(vertical = 12.dp)
                    ) {
                        Text(
                            page.toString(),
                            color = if (isSel) MaterialTheme.colorScheme.onPrimary
                            else MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }

            Button(
                onClick = {
                    val base = fileName.removeSuffix(".pdf").removeSuffix(".PDF")
                    saveLauncher.launch("${base}_cut.pdf")
                },
                enabled = selected.isNotEmpty() && !busy,
                modifier = Modifier.fillMaxWidth()
            ) { Text("برش و ذخیره PDF جدید") }
        } else {
            Box(modifier = Modifier.weight(1f))
        }

        if (status.isNotEmpty()) Text(status)
    }
}
