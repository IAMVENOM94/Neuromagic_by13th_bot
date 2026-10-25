package com.thirteenth.codedating

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.net.URI
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

data class BackendConfig(val url: String = "", val token: String = "") {
    override fun toString() = "BackendConfig(url=$url, token=<redacted>)"
    fun validate(allowLocalDebug: Boolean = BuildConfig.DEBUG): BackendConfig {
        val parsed = runCatching { URI(url.trim()) }.getOrNull()
            ?: throw IllegalArgumentException("Укажи адрес HTTPS сервера 13TH.")
        val localDebug = allowLocalDebug && parsed.scheme.equals("http", true) && parsed.host in listOf("127.0.0.1", "localhost", "10.0.2.2")
        require((parsed.scheme.equals("https", true) || localDebug) && !parsed.host.isNullOrBlank() && parsed.userInfo == null &&
            (parsed.port == -1 || parsed.port in 1..65535) &&
            parsed.rawQuery == null && parsed.rawFragment == null && parsed.path.orEmpty() in listOf("", "/")) {
            "Нужен HTTPS адрес сервера без пути, пароля и параметров."
        }
        require(!parsed.host.equals("api.openai.com", true)) { "Укажи свой сервер 13TH; ключ OpenAI хранится на сервере." }
        require(token.length in 32..256 && token.all { it.code in 33..126 } && !token.startsWith("sk-")) {
            "Нужен отдельный токен 13TH (32–256 символов), не ключ OpenAI."
        }
        return copy(url = url.trim().trimEnd('/'))
    }
}

class BackendConfigStore(context: Context, prefsName: String = "13th_backend_v1") {
    private val prefs = context.getSharedPreferences(prefsName, Context.MODE_PRIVATE)
    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        }.generateKey()
    }
    fun load(): BackendConfig = runCatching {
        val encoded = prefs.getString("token_cipher", null) ?: return BackendConfig(prefs.getString("url", "").orEmpty())
        val bytes = Base64.decode(encoded, Base64.NO_WRAP)
        require(bytes.size > 12)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes.copyOfRange(0, 12))) }
        BackendConfig(prefs.getString("url", "").orEmpty(), String(cipher.doFinal(bytes.copyOfRange(12, bytes.size)), Charsets.UTF_8))
    }.getOrElse { BackendConfig(prefs.getString("url", "").orEmpty()) }

    fun save(config: BackendConfig) {
        val validated = config.validate()
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key()) }
        val encrypted = cipher.iv + cipher.doFinal(validated.token.toByteArray(Charsets.UTF_8))
        check(prefs.edit().putString("url", validated.url).putString("token_cipher", Base64.encodeToString(encrypted, Base64.NO_WRAP)).commit())
    }
    fun clear() { prefs.edit().clear().apply() }
    companion object { private const val ALIAS = "13th_backend_token_v1" }
}
