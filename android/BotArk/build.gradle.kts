plugins {
    id("com.android.application") version "8.9.1" apply false
    id("org.jetbrains.kotlin.android") version "2.1.20" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.1.20" apply false
    id("org.jetbrains.kotlin.plugin.serialization") version "2.1.20" apply false
    // Screenshots for UI mocks (skills/ui-mock), JVM only: app/src/test/.../mock/
    id("app.cash.paparazzi") version "1.3.5" apply false
}
