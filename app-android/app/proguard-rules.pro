# OneSignal, Media3, ML Kit et Glance apportent leurs propres regles.
-dontwarn com.onesignal.**

# ML Kit (visages) et Firebase creent ces classes par leur nom, avec un constructeur vide.
-keep class * implements com.google.firebase.components.ComponentRegistrar { <init>(); }
