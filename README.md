# 13TH | КОД ЗНАКОМСТВА

Нативное Android-приложение — персональный ИИ-помощник для анализа анкет и переписок.

## Этап 1 — Android foundation

Начальный прототип интерфейса, не готовый AI-агент. Kotlin, Jetpack Compose, Premium Dark Mystery / Cyber-Noir: графит, чёрный и красные акценты.

Реализовано: навигация «Главная / Досье / Код ответа / Характер», тема 13TH, демонстрационный экран ответа с ползунком 0–100%, честные заглушки будущих функций.

Пока не реализованы: AI API, OCR, MediaProjection, floating overlay, база данных, биометрия, релизный APK.

## Сборка

Требуются JDK 17 и Android SDK 35. Укажите SDK через `ANDROID_HOME` или локальный `local.properties` (не коммитить).

Windows: `./gradlew.bat :app:testDebugUnitTest :app:lintDebug :app:assembleDebug :app:assembleRelease`.

Linux/macOS: `./gradlew :app:testDebugUnitTest :app:lintDebug :app:assembleDebug :app:assembleRelease`.

Gradle Wrapper закреплён на 8.9; скачиваемый дистрибутив проверяется по SHA-256. Первой сборке нужен доступ к Gradle, Google Maven и Maven Central.

GitHub Actions: workflow `Android verification`, артефакты `13th-debug-apk`, `13th-release-unsigned-apk` и `verification-reports`. Отсутствующий APK приводит к ошибке CI. Проверяются push в `main`/`feat/**` и все PR, включая PR в ветку разработки.

Установка Debug: скачать и распаковать `13th-debug-apk` из успешного запуска, затем `adb install -r app-debug.apk`. Можно открыть APK на устройстве и разрешить установку из выбранного источника. Release APK пока не подписан и требует ключа владельца перед установкой или публикацией; ключи подписи в исходники не добавлять.

Фактические результаты по этапам, причины исторических сбоев и ограничения: [docs/STAGES.md](docs/STAGES.md). Наличие собранного APK само по себе не означает готовность ИИ, OCR или проверки на устройстве.

## Приватность

Приложение не отправляет сообщения и не захватывает экран. Будущий захват — только по инициативе пользователя; исходные скриншоты не сохраняются по умолчанию.
