plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "net.tandemtv.app"
    compileSdk { version = release(37) { minorApiLevel = 2 } }
    defaultConfig {
        applicationId = "net.tandemtv.app"
        minSdk = 26
        targetSdk = 36
        // A augmenter a chaque envoi sur Google Play.
        versionCode = 1
        versionName = "1.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    // La cle de signature n'est jamais dans le depot : elle vient de l'environnement.
    val cle = System.getenv("CLE_FICHIER")
    signingConfigs {
        if (cle != null) create("publication") {
            storeFile = file(cle)
            storePassword = System.getenv("CLE_MOT_DE_PASSE")
            keyAlias = System.getenv("CLE_ALIAS")
            keyPassword = System.getenv("CLE_MOT_DE_PASSE")
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            if (cle != null) signingConfig = signingConfigs.getByName("publication")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    androidResources { localeFilters += "fr" }
    lint { textReport = true; abortOnError = true; checkReleaseBuilds = false; disable += setOf("MissingTranslation", "GradleDependency", "AndroidGradlePluginVersion", "NewerVersionAvailable") }
}

kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }

dependencies {
    implementation(project(":coeur"))
    implementation(platform("androidx.compose:compose-bom:2026.12.00"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended:1.7.8")
    implementation("androidx.activity:activity-compose:1.13.1")
    implementation("androidx.core:core-ktx:1.20.0")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.11.1")
    implementation("androidx.lifecycle:lifecycle-process:2.11.1")
    implementation("androidx.media3:media3-exoplayer:1.11.2")
    implementation("androidx.media3:media3-exoplayer-hls:1.11.2")
    implementation("androidx.media3:media3-session:1.11.2")
    implementation("androidx.media3:media3-ui:1.11.2")
    implementation("androidx.mediarouter:mediarouter:1.9.1")
    implementation("androidx.browser:browser:1.10.0")
    implementation("androidx.glance:glance-appwidget:1.2.0")
    implementation("com.google.mlkit:face-detection:16.1.7")
    implementation("com.google.android.play:review-ktx:2.0.2")
    implementation("com.onesignal:OneSignal:5.11.2")
    implementation("com.squareup.okhttp3:okhttp:5.5.1")
    implementation("io.coil-kt.coil3:coil-compose:3.7.0")
    implementation("io.coil-kt.coil3:coil-network-okhttp:3.7.0")
    androidTestImplementation("androidx.test.ext:junit:1.3.0")
    androidTestImplementation("androidx.test:runner:1.7.0")
}
