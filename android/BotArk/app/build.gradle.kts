import org.gradle.api.GradleException

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
    id("app.cash.paparazzi")
}

// GOXF: version comes from -PgoxfVersionCode / -PgoxfVersionName (goxf-portable.yml stamps the
// test channel with 1000 + run_number); local builds use the defaults in defaultConfig below.
// Upstream derives it from package.json and checks -PbotarkVersion*; not used here because it
// would fight our dev/test version numbers (user decision 2026-12-22).
val goxfVersionCode: Int = (findProperty("goxfVersionCode") as String?)?.toInt() ?: 24
val goxfVersionName: String = (findProperty("goxfVersionName") as String?) ?: "0.24.0"

// Release APKs are signed with a persistent upload keystore supplied at build time.
// Never fall back to the ephemeral debug keystore: every runner's debug key is
// different, so users could not upgrade in place and would lose paired devices.
val uploadKeystorePath: String? = System.getenv("ANDROID_KEYSTORE_PATH")?.takeIf { it.isNotBlank() }
val uploadKeystorePassword: String? = System.getenv("ANDROID_KEYSTORE_PASSWORD")?.takeIf { it.isNotEmpty() }
val uploadKeyAlias: String? = System.getenv("ANDROID_KEY_ALIAS")?.takeIf { it.isNotBlank() }
val uploadKeyPassword: String? = System.getenv("ANDROID_KEY_PASSWORD")?.takeIf { it.isNotEmpty() }
val hasUploadKeystore =
    uploadKeystorePath != null && uploadKeystorePassword != null && uploadKeyAlias != null && uploadKeyPassword != null

// GOXF: only explicit *Release* tasks need the upload keystore, so `build` / `assemble` / debug
// builds (our CI runs :app:assembleDebug with the BOTARK_KEYSTORE debug signing below) keep working.
val releaseTasksRequested = gradle.startParameter.taskNames.any { requested ->
    requested.substringAfterLast(':').contains("Release", ignoreCase = true)
}
if (releaseTasksRequested && !hasUploadKeystore) {
    throw GradleException(
        "Release builds require a persistent upload keystore. Set ANDROID_KEYSTORE_PATH, " +
            "ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS and ANDROID_KEY_PASSWORD " +
            "(see android/BotArk/README.md). Debug-signed APKs must never be shipped."
    )
}

android {
    namespace = "com.qybaihe.botark"
    compileSdk = 35

    defaultConfig {
        // GOXF: own id so it installs beside upstream's app (user 2026-12-06 北京「按推荐来」).
        applicationId = "com.goxf.botark"
        minSdk = 26
        targetSdk = 35
        // CI stamps these (goxf-portable.yml); local builds keep the defaults and skip the update check.
        versionCode = goxfVersionCode
        versionName = goxfVersionName
        buildConfigField("String", "GOXF_TAG", "\"${findProperty("goxfTag") ?: ""}\"")
        buildConfigField("String", "GOXF_BUILT_AT", "\"${findProperty("goxfBuiltAt") ?: ""}\"")

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    // One fixed key for every CI build, or Android refuses to update over the previous APK.
    // The keystore comes from GitHub Secrets via env, never from the repo; without it each runner's own debug key is used.
    val ciKeystore = System.getenv("BOTARK_KEYSTORE")?.let { file(it) }?.takeIf { it.exists() }
    signingConfigs {
        if (ciKeystore != null) create("goxf") {
            storeFile = ciKeystore
            storePassword = System.getenv("BOTARK_KEYSTORE_PASSWORD")
            keyAlias = System.getenv("BOTARK_KEY_ALIAS")
            keyPassword = System.getenv("BOTARK_KEY_PASSWORD")
        }
        // Upstream (#202): release APKs use the upload keystore from ANDROID_KEYSTORE_* env, only when set.
        if (hasUploadKeystore) {
            create("release") {
                storeFile = file(uploadKeystorePath!!)
                storePassword = uploadKeystorePassword
                keyAlias = uploadKeyAlias
                keyPassword = uploadKeyPassword
            }
        }
    }

    buildTypes {
        debug {
            if (ciKeystore != null) signingConfig = signingConfigs.getByName("goxf")
        }
        release {
            // Release builds are never debuggable; only the debug build type is.
            isDebuggable = false
            isMinifyEnabled = false
            if (hasUploadKeystore) {
                signingConfig = signingConfigs.getByName("release")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

tasks.register("printAndroidVersion") {
    group = "help"
    description = "Prints the Android versionName and versionCode this build uses (GOXF: -PgoxfVersion* or defaults)"
    doLast {
        println("versionName=$goxfVersionName")
        println("versionCode=$goxfVersionCode")
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2025.03.00")
    implementation(composeBom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")

    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")

    // Networking & Zero-Server Sync (HTTP + WebSocket + SSE)
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")

    // Encrypted Local Keystore Vault
    implementation("androidx.security:security-crypto:1.1.0-alpha06")

    // Native CameraX + ZXing QR Code Scanner (100% offline, zero Google Play Services dependency!)
    implementation("androidx.camera:camera-core:1.4.2")
    implementation("androidx.camera:camera-camera2:1.4.2")
    implementation("androidx.camera:camera-lifecycle:1.4.2")
    implementation("androidx.camera:camera-view:1.4.2")
    implementation("com.google.zxing:core:3.5.3")

    testImplementation("junit:junit:4.13.2")
    debugImplementation("androidx.compose.ui:ui-tooling")
}
