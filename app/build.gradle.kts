plugins {
    id("com.android.application")
}

android {
    namespace = "com.zero.fateloom"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.zero.fateloom.share"
        minSdk = 24
        targetSdk = 34
        versionCode = 5
        versionName = "0.5.0-share"
    }

    sourceSets {
        getByName("main") {
            manifest.srcFile("../整理/src/main/AndroidManifest.xml")
            java.srcDirs("../整理/src/main/java")
            res.srcDirs("../整理/src/main/res")
            assets.srcDirs("../整理/src/main/assets")
        }
    }
}
