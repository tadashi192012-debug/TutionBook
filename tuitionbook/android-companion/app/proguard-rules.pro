# Firebase and Kotlin coroutines work with the default Android rules.
# Keep Firebase model classes used through reflection by the SDK.
-keepattributes Signature
-keepattributes *Annotation*
-keep class com.google.firebase.** { *; }
-dontwarn com.google.firebase.**
-keepclassmembers class app.tuitionbook.smscompanion.** { *; }
