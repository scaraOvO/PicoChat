package chat.picochat.client

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import com.google.zxing.*
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel
import kotlinx.coroutines.*

private fun encodeCode(link: String): Bitmap {
    val bits =
        QRCodeWriter()
            .encode(
                link,
                BarcodeFormat.QR_CODE,
                720,
                720,
                mapOf(
                    EncodeHintType.MARGIN to 4,
                    EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.H,
                ),
            )
    val pixels =
        IntArray(bits.width * bits.height) {
            if (bits[it % bits.width, it / bits.width]) 0xff084c48.toInt()
            else android.graphics.Color.WHITE
        }
    return Bitmap.createBitmap(pixels, bits.width, bits.height, Bitmap.Config.ARGB_8888)
}

@Composable
fun MyCode(s: Session) {
    val ctx = LocalContext.current
    val p = s.me
    val link = "$SERVER/?friend=${p.uid}"
    var show by remember { mutableStateOf(false) }
    ListItem(
        { Text("我的名片") },
        Modifier.clickable { show = true },
        leadingContent = { Icon(Icons.Rounded.QrCode, null) },
        trailingContent = { Icon(Icons.Rounded.ChevronRight, null) },
    )
    if (show)
        androidx.compose.ui.window.Dialog({ show = false }) {
            Column(
                Modifier.fillMaxWidth()
                    .background(paper, RoundedCornerShape(26.dp))
                    .verticalScroll(rememberScrollState())
                    .padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Avatar(p, size = 72)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        p.str("nick"),
                        Modifier.weight(1f, false),
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    Badges(p)
                }
                Text("@${p.str("name")}  ·  ${p.uid}", color = mutedInk, fontSize = 14.sp)
                val image by
                    produceState<Bitmap?>(null, link) {
                        value = withContext(Dispatchers.Default) { encodeCode(link) }
                    }
                Box(
                    Modifier.fillMaxWidth()
                        .aspectRatio(1f)
                        .background(Color.White, RoundedCornerShape(20.dp))
                        .padding(6.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    image?.let {
                        Image(
                            it.asImageBitmap(),
                            "我的好友二维码",
                            Modifier.fillMaxSize(),
                            filterQuality = FilterQuality.None,
                        )
                    } ?: CircularProgressIndicator()
                }
                SolidAction("分享好友链接") {
                    ctx.startActivity(
                        Intent.createChooser(
                            Intent(Intent.ACTION_SEND).apply {
                                type = "text/plain"
                                putExtra(Intent.EXTRA_TEXT, link)
                            },
                            "分享好友链接",
                        )
                    )
                }
                TextButton({ show = false }) { Text("关闭") }
            }
        }
}

@Composable
fun ReadCode(s: Session, found: (String) -> Unit) {
    val resolver = LocalContext.current.contentResolver
    val scope = rememberCoroutineScope()
    var error by remember { mutableStateOf("") }
    val picker =
        rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
            if (uri != null)
                scope.launch {
                    error = ""
                    try {
                        val id =
                            withContext(Dispatchers.IO) {
                                val options =
                                    BitmapFactory.Options().apply { inJustDecodeBounds = true }
                                resolver.openInputStream(uri)?.use {
                                    BitmapFactory.decodeStream(it, null, options)
                                }
                                require(options.outWidth > 0 && options.outHeight > 0)
                                options.inJustDecodeBounds = false
                                while (
                                    maxOf(options.outWidth, options.outHeight) /
                                        options.inSampleSize.coerceAtLeast(1) > 2048
                                ) options.inSampleSize = options.inSampleSize.coerceAtLeast(1) * 2
                                val bmp =
                                    requireNotNull(
                                        resolver.openInputStream(uri)?.use {
                                            BitmapFactory.decodeStream(it, null, options)
                                        }
                                    )
                                val pixels = IntArray(bmp.width * bmp.height)
                                bmp.getPixels(pixels, 0, bmp.width, 0, 0, bmp.width, bmp.height)
                                val source = RGBLuminanceSource(bmp.width, bmp.height, pixels)
                                val code =
                                    QRCodeReader()
                                        .decode(BinaryBitmap(HybridBinarizer(source)))
                                        .text
                                val prefix = "$SERVER/?friend="
                                require(code.startsWith(prefix))
                                val value = code.removePrefix(prefix)
                                require(
                                    value.toIntOrNull()?.let { it > 0 && it.toString() == value } ==
                                        true
                                )
                                value
                            }
                        if (id == s.me.uid.toString()) error = "这是你自己的名片" else found(id)
                    } catch (e: CancellationException) {
                        throw e
                    } catch (_: Exception) {
                        error = "未识别到本站好友码"
                    }
                }
        }
    TextButton({ picker.launch("image/*") }) {
        Icon(Icons.Rounded.QrCodeScanner, null)
        Text(" 从相册识别好友码")
    }
    if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
}
