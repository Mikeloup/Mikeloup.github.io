package net.tandemtv.app.lecteur

import android.app.ActivityManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.SurfaceTexture
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLSurface
import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.os.SystemClock
import android.view.Surface
import android.view.TextureView
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.face.FaceDetection
import com.google.mlkit.vision.face.FaceDetectorOptions
import net.tandemtv.coeur.Cadre
import net.tandemtv.coeur.Cadreur
import net.tandemtv.coeur.Visage
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * La TV de l'accueil, recadree sur les visages (regles de l'iPhone, builds 30
 * a 32). Les images du direct attendent un peu plus d'une seconde avant
 * d'etre montrees : quand un nouveau plan arrive a l'ecran, on sait deja ou
 * sont les visages, et le cadre ne saute pas. Avec le son, plus d'attente.
 */
class MoteurHero(contexte: Context, private val pret: (Surface) -> Unit) : TextureView.SurfaceTextureListener {
    private val fil = HandlerThread("hero").apply { start() }
    private val h = Handler(fil.looper)
    private val principal = Handler(Looper.getMainLooper())

    // Les images en attente vivent dans la memoire graphique : on s'adapte au telephone.
    private val memoire = ActivityManager.MemoryInfo().also { contexte.getSystemService(ActivityManager::class.java).getMemoryInfo(it) }.totalMem / 1_000_000_000.0
    private val petitTelephone = contexte.getSystemService(ActivityManager::class.java).isLowRamDevice || memoire < 2.8
    private val largeur = if (memoire > 5.5) 1280 else 960
    private val hauteur = largeur * 9 / 16
    private val retard = if (petitTelephone) 0L else 1_200L
    private val places = if (petitTelephone) 1 else 34

    /** Son allume : image directe, sinon les levres seraient en retard. */
    @Volatile var direct = false
        set(v) { field = v; h.post { h.removeCallbacksAndMessages(IMAGE) } }

    private var egl: EGLDisplay = EGL14.EGL_NO_DISPLAY
    private var ctx: EGLContext = EGL14.EGL_NO_CONTEXT
    private var config: EGLConfig? = null
    private var tampon: EGLSurface = EGL14.EGL_NO_SURFACE
    private var fenetre: EGLSurface = EGL14.EGL_NO_SURFACE
    private var vw = 0
    private var vh = 0
    private var entree: SurfaceTexture? = null
    private var surface: Surface? = null
    private var oes = 0
    private lateinit var progOes: Programme
    private lateinit var progImage: Programme
    private lateinit var progFlou: Programme
    private val textures = IntArray(places)
    private val cadres = IntArray(places)
    private lateinit var empreinte: Cible
    private lateinit var analyse: Cible
    private lateinit var flou: Cible
    private val matrice = FloatArray(16)
    private var rang = 0
    private var derniereImage = 0L
    private var derniereAnalyse = 0L
    private var analyseEnCours = false
    private val cadreur = Cadreur()
    private var dernierCadre: Cadre = Cadre.Recadre(0.5)
    private var fini = false

    private val detecteur by lazy {
        FaceDetection.getClient(
            FaceDetectorOptions.Builder().setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_FAST).setMinFaceSize(0.05f).build(),
        )
    }

    init { h.post { runCatching { preparer() } } }

    fun liberer() {
        h.post {
            fini = true
            h.removeCallbacksAndMessages(null)
            runCatching { detecteur.close() }
            surface?.release(); entree?.release()
            if (egl != EGL14.EGL_NO_DISPLAY) {
                EGL14.eglMakeCurrent(egl, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
                if (fenetre != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(egl, fenetre)
                EGL14.eglDestroySurface(egl, tampon)
                EGL14.eglDestroyContext(egl, ctx)
            }
            fil.quitSafely()
        }
    }

    // --- La vue --------------------------------------------------------------------

    override fun onSurfaceTextureAvailable(s: SurfaceTexture, w: Int, he: Int) { h.post { ouvrir(s, w, he) } }
    override fun onSurfaceTextureSizeChanged(s: SurfaceTexture, w: Int, he: Int) { h.post { taille(w, he) } }
    override fun onSurfaceTextureUpdated(s: SurfaceTexture) {}
    override fun onSurfaceTextureDestroyed(s: SurfaceTexture): Boolean {
        // La vue ne rend sa surface qu'une fois le dessin arrete.
        h.post {
            if (!fini && fenetre != EGL14.EGL_NO_SURFACE) {
                EGL14.eglMakeCurrent(egl, tampon, tampon, ctx)
                EGL14.eglDestroySurface(egl, fenetre)
                fenetre = EGL14.EGL_NO_SURFACE
            }
            s.release()
        }
        return false
    }

    private fun ouvrir(s: SurfaceTexture, w: Int, he: Int) {
        if (fini || egl == EGL14.EGL_NO_DISPLAY) return
        fenetre = runCatching { EGL14.eglCreateWindowSurface(egl, config, s, intArrayOf(EGL14.EGL_NONE), 0) }.getOrDefault(EGL14.EGL_NO_SURFACE)
        taille(w, he)
    }

    private fun taille(w: Int, he: Int) {
        vw = w; vh = he
        if (w > 0 && he > 0) cadreur.partVisible = minOf(1.0, w.toDouble() / he / FORMAT)
    }

    // --- Preparation ------------------------------------------------------------------

    private class Cible(val w: Int, val h: Int) {
        val texture = creerTexture(w, h)
        val cadre = creerCadre(texture)
        val pixels: ByteBuffer = ByteBuffer.allocateDirect(w * h * 4).order(ByteOrder.nativeOrder())
    }

    private fun preparer() {
        egl = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
        val v = IntArray(2)
        check(EGL14.eglInitialize(egl, v, 0, v, 1))
        val choix = arrayOfNulls<EGLConfig>(1)
        val n = IntArray(1)
        EGL14.eglChooseConfig(
            egl, intArrayOf(
                EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_ALPHA_SIZE, 8,
                EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT,
                EGL14.EGL_SURFACE_TYPE, EGL14.EGL_WINDOW_BIT or EGL14.EGL_PBUFFER_BIT, EGL14.EGL_NONE,
            ), 0, choix, 0, 1, n, 0,
        )
        config = choix[0]
        ctx = EGL14.eglCreateContext(egl, config, EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE), 0)
        tampon = EGL14.eglCreatePbufferSurface(egl, config, intArrayOf(EGL14.EGL_WIDTH, 1, EGL14.EGL_HEIGHT, 1, EGL14.EGL_NONE), 0)
        check(EGL14.eglMakeCurrent(egl, tampon, tampon, ctx))
        progOes = Programme("#extension GL_OES_EGL_image_external : require\n", "samplerExternalOES", "gl_FragColor = texture2D(t, uv);")
        // « bord » : fondu du haut et du bas de l'image entiere, posee sur le flou.
        progImage = Programme("", "sampler2D", "float a = bord <= 0.0 ? 1.0 : smoothstep(0.0, bord, q.y) * smoothstep(0.0, bord, 1.0 - q.y); gl_FragColor = vec4(texture2D(t, uv).rgb, a);")
        progFlou = Programme(
            "", "sampler2D",
            "vec3 c = vec3(0.0); float s = 0.0; for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) { " +
                "float p = exp(-0.35 * float(i * i + j * j)); c += p * texture2D(t, uv + vec2(float(i) / 40.0, float(j) / 22.0)).rgb; s += p; } gl_FragColor = vec4(c / s * 0.6, 1.0);",
        )
        for (i in 0 until places) { textures[i] = creerTexture(largeur, hauteur); cadres[i] = creerCadre(textures[i]) }
        empreinte = Cible(64, 36); analyse = Cible(640, 360); flou = Cible(32, 18)
        val t = IntArray(1)
        GLES20.glGenTextures(1, t, 0)
        oes = t[0]
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, oes)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
        val st = SurfaceTexture(oes).apply { setDefaultBufferSize(largeur, hauteur); setOnFrameAvailableListener({ arrivee() }, h) }
        entree = st
        val s = Surface(st)
        surface = s
        principal.post { pret(s) }
    }

    // --- Une image arrive ----------------------------------------------------------------

    private fun arrivee() {
        val st = entree ?: return
        if (fini) return
        EGL14.eglMakeCurrent(egl, tampon, tampon, ctx)
        st.updateTexImage()
        val t = SystemClock.uptimeMillis()
        if (t - derniereImage < 28) return     // 50 images par seconde : une sur deux suffit
        derniereImage = t
        st.getTransformMatrix(matrice)
        rang = (rang + 1) % places
        val place = rang
        dessiner(progOes, GLES11Ext.GL_TEXTURE_EXTERNAL_OES, oes, cadres[place], largeur, hauteur, matrice = matrice)

        // Empreinte de l'image : une grande difference avec la precedente = une coupe.
        lire(textures[place], empreinte, retourner = false)
        val coupe = cadreur.recevoir(resume(empreinte.pixels))
        val plan = cadreur.plan
        val n = cadreur.numero
        val rythme = if (coupe || !cadreur.decide(plan)) 200L else 900L
        if (!analyseEnCours && (coupe || t - derniereAnalyse > rythme)) { derniereAnalyse = t; analyser(place, plan, n) }

        val attente = if (direct) 0L else retard
        if (attente == 0L) montrer(place, plan, n)
        else h.postAtTime({ montrer(place, plan, n) }, IMAGE, t + attente)
    }

    /** 64x36 points -> 16x9 moyennes de luminosite. */
    private fun resume(p: ByteBuffer): IntArray {
        val r = IntArray(16 * 9)
        for (y in 0 until 36) for (x in 0 until 64) {
            val i = (y * 64 + x) * 4
            val l = ((p.get(i).toInt() and 255) * 3 + (p.get(i + 1).toInt() and 255) * 6 + (p.get(i + 2).toInt() and 255)) / 10
            r[(y / 4) * 16 + x / 4] += l
        }
        for (i in r.indices) r[i] /= 16
        return r
    }

    private fun analyser(place: Int, plan: Int, n: Long) {
        analyseEnCours = true
        lire(textures[place], analyse, retourner = true)
        val image = Bitmap.createBitmap(analyse.w, analyse.h, Bitmap.Config.ARGB_8888).apply { copyPixelsFromBuffer(analyse.pixels) }
        runCatching {
            detecteur.process(InputImage.fromBitmap(image, 0)).addOnCompleteListener({ if (!fini) h.post(it) }) { r ->
                analyseEnCours = false
                if (fini || !r.isSuccessful) return@addOnCompleteListener
                val w = analyse.w.toDouble()
                cadreur.proposer(r.result.map { f -> Visage(maxOf(0.0, f.boundingBox.left / w), minOf(1.0, f.boundingBox.right / w)) }, plan, n)
            }
        }.onFailure { analyseEnCours = false }
    }

    // --- Affichage ---------------------------------------------------------------------------

    private fun montrer(place: Int, plan: Int, n: Long) {
        if (fini || fenetre == EGL14.EGL_NO_SURFACE || vw == 0 || vh == 0) return
        cadreur.montrer(plan, n)?.let { dernierCadre = it }
        val c = dernierCadre
        val part = minOf(1.0, vw.toDouble() / vh / FORMAT).toFloat()
        if (c is Cadre.Entier) {
            EGL14.eglMakeCurrent(egl, tampon, tampon, ctx)
            dessiner(progImage, GLES20.GL_TEXTURE_2D, textures[place], flou.cadre, flou.w, flou.h)
        }
        if (!EGL14.eglMakeCurrent(egl, fenetre, fenetre, ctx)) return
        if (c is Cadre.Recadre) {
            val x = (c.cx.toFloat() - part / 2).coerceIn(0f, 1f - part)
            dessiner(progImage, GLES20.GL_TEXTURE_2D, textures[place], 0, vw, vh, u0 = x, u1 = x + part)
        } else {
            dessiner(progFlou, GLES20.GL_TEXTURE_2D, flou.texture, 0, vw, vh, u0 = 0.5f - part / 2, u1 = 0.5f + part / 2)
            // La video entiere, un peu au-dessus du milieu (le titre est en bas).
            val he = vw / FORMAT / vh
            val haut = maxOf(0.0, 0.42 - he / 2)
            GLES20.glEnable(GLES20.GL_BLEND)
            GLES20.glBlendFunc(GLES20.GL_SRC_ALPHA, GLES20.GL_ONE_MINUS_SRC_ALPHA)
            dessiner(progImage, GLES20.GL_TEXTURE_2D, textures[place], 0, vw, vh, y0 = (1 - haut - he).toFloat(), y1 = (1 - haut).toFloat(), bord = 0.06f)
            GLES20.glDisable(GLES20.GL_BLEND)
        }
        EGL14.eglSwapBuffers(egl, fenetre)
    }

    private fun lire(texture: Int, c: Cible, retourner: Boolean) {
        dessiner(progImage, GLES20.GL_TEXTURE_2D, texture, c.cadre, c.w, c.h, v0 = if (retourner) 1f else 0f, v1 = if (retourner) 0f else 1f)
        c.pixels.rewind()
        GLES20.glReadPixels(0, 0, c.w, c.h, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, c.pixels)
        c.pixels.rewind()
    }

    /** Pose une partie (u, v) de la texture sur une partie (y0..y1) de la cible. */
    private fun dessiner(
        p: Programme, genre: Int, texture: Int, cadre: Int, w: Int, he: Int, matrice: FloatArray = IDENTITE,
        u0: Float = 0f, u1: Float = 1f, v0: Float = 0f, v1: Float = 1f, y0: Float = 0f, y1: Float = 1f, bord: Float = 0f,
    ) {
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, cadre)
        GLES20.glViewport(0, 0, w, he)
        GLES20.glUseProgram(p.id)
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
        GLES20.glBindTexture(genre, texture)
        GLES20.glUniform1i(p.t, 0)
        GLES20.glUniformMatrix4fv(p.m, 1, false, matrice, 0)
        GLES20.glUniform4f(p.zone, u0, v0, u1, v1)
        GLES20.glUniform2f(p.y, y0, y1)
        GLES20.glUniform1f(p.bord, bord)
        GLES20.glEnableVertexAttribArray(p.coin)
        GLES20.glVertexAttribPointer(p.coin, 2, GLES20.GL_FLOAT, false, 0, COINS)
        GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4)
    }

    private class Programme(tete: String, genre: String, corps: String) {
        val id: Int = GLES20.glCreateProgram().also { p ->
            for ((type, source) in listOf(
                GLES20.GL_VERTEX_SHADER to "attribute vec2 coin; uniform mat4 m; uniform vec4 zone; uniform vec2 y; varying vec2 uv; varying vec2 q;" +
                    "void main() { q = coin; uv = (m * vec4(mix(zone.xy, zone.zw, coin), 0.0, 1.0)).xy; gl_Position = vec4(coin.x * 2.0 - 1.0, mix(y.x, y.y, coin.y) * 2.0 - 1.0, 0.0, 1.0); }",
                GLES20.GL_FRAGMENT_SHADER to tete + "precision mediump float; varying vec2 uv; varying vec2 q; uniform $genre t; uniform float bord; void main() { $corps }",
            )) {
                val s = GLES20.glCreateShader(type)
                GLES20.glShaderSource(s, source)
                GLES20.glCompileShader(s)
                GLES20.glAttachShader(p, s)
            }
            GLES20.glLinkProgram(p)
        }
        val coin = GLES20.glGetAttribLocation(id, "coin")
        val m = GLES20.glGetUniformLocation(id, "m")
        val zone = GLES20.glGetUniformLocation(id, "zone")
        val y = GLES20.glGetUniformLocation(id, "y")
        val t = GLES20.glGetUniformLocation(id, "t")
        val bord = GLES20.glGetUniformLocation(id, "bord")
    }

    private companion object {
        const val FORMAT = 16.0 / 9
        val IMAGE = Any()
        val IDENTITE = FloatArray(16) { if (it % 5 == 0) 1f else 0f }
        val COINS = ByteBuffer.allocateDirect(32).order(ByteOrder.nativeOrder()).asFloatBuffer().apply { put(floatArrayOf(0f, 0f, 1f, 0f, 0f, 1f, 1f, 1f)); rewind() }

        fun creerTexture(w: Int, h: Int): Int {
            val t = IntArray(1)
            GLES20.glGenTextures(1, t, 0)
            GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, t[0])
            GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, w, h, 0, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, null)
            for ((k, v) in listOf(
                GLES20.GL_TEXTURE_MIN_FILTER to GLES20.GL_LINEAR, GLES20.GL_TEXTURE_MAG_FILTER to GLES20.GL_LINEAR,
                GLES20.GL_TEXTURE_WRAP_S to GLES20.GL_CLAMP_TO_EDGE, GLES20.GL_TEXTURE_WRAP_T to GLES20.GL_CLAMP_TO_EDGE,
            )) GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, k, v)
            return t[0]
        }

        fun creerCadre(texture: Int): Int {
            val f = IntArray(1)
            GLES20.glGenFramebuffers(1, f, 0)
            GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, f[0])
            GLES20.glFramebufferTexture2D(GLES20.GL_FRAMEBUFFER, GLES20.GL_COLOR_ATTACHMENT0, GLES20.GL_TEXTURE_2D, texture, 0)
            return f[0]
        }
    }
}
