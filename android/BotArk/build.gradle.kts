plugins {
    id("com.android.application") version "8.9.1" apply false
    id("org.jetbrains.kotlin.android") version "2.1.20" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.1.20" apply false
    id("org.jetbrains.kotlin.plugin.serialization") version "2.1.20" apply false
    // Screenshots for UI mocks (skills/ui-mock), JVM only: app/src/test/.../mock/
    id("app.cash.paparazzi") version "2.0.0-alpha05.1" apply false
}
