package net.tandemtv.coeur

import kotlin.math.abs

/** Cadrage de la TV de l'accueil : recadree sur les visages, ou entiere sur fond flou. */
sealed interface Cadre {
    /** Image pleine hauteur, centree sur cx (0 a gauche, 1 a droite). */
    data class Recadre(val cx: Double) : Cadre
    data object Entier : Cadre
}

/** Un visage dans l'image, en parts de sa largeur (0..1). */
data class Visage(val gauche: Double, val droite: Double) { val largeur get() = droite - gauche }

/**
 * Les regles de cadrage mises au point sur l'iPhone (builds 30 a 32). Chaque
 * image est montree en retard : quand elle arrive a l'ecran, le cadrage de
 * son plan est deja connu, il ne change donc que sur une coupe.
 */
class Cadreur(var partVisible: Double = 0.35) {
    var plan = 0; private set
    var numero = 0L; private set
    private val cadrages = HashMap<Int, MutableList<Pair<Long, Cadre>>>()
    private val decides = HashSet<Int>()
    private var derniere: Cadre = Cadre.Recadre(0.5)
    private var dernierPlanMontre = -1
    private var candidat: Cadre? = null
    private var confirmations = 0
    private var sansVisage = 0
    private var empreintePrec: IntArray? = null

    /** Une image arrive ; vrai si c'est une coupe (nouveau plan). */
    fun recevoir(empreinte: IntArray): Boolean {
        numero++
        val coupe = empreintePrec?.let { ecart(it, empreinte) >= SEUIL } ?: true
        empreintePrec = empreinte
        if (coupe) {
            plan++; candidat = null; confirmations = 0
            if (cadrages.size > 200) cadrages.keys.removeAll { it < plan - 100 }
            decides.removeAll { it < plan - 100 }
        }
        return coupe
    }

    fun decide(plan: Int) = plan in decides

    /** Le cadrage de l'image n, au moment de l'afficher ; nul = rien de decide. */
    fun montrer(plan: Int, n: Long): Cadre? {
        dernierPlanMontre = plan
        val l = cadrages[plan] ?: return null
        return (l.lastOrNull { it.first <= n } ?: l.first()).second
    }

    /** Resultat d'une analyse de visages pour l'image n du plan. */
    fun proposer(tous: List<Visage>, plan: Int, n: Long) {
        // On ignore les visages minuscules et ceux des logos (< 45 % du plus grand).
        val grand = tous.maxOfOrNull { it.largeur } ?: 0.0
        val visages = tous.filter { it.largeur > 0.03 && it.largeur >= grand * 0.45 }
        val trouve = decider(visages)
        if (trouve == null) sansVisage++ else sansVisage = 0
        val liste = cadrages[plan]
        val pasEncoreMontre = plan > dernierPlanMontre
        val voulu = trouve ?: if (sansVisage >= 50 && pasEncoreMontre) Cadre.Recadre(0.5) else null
        if (voulu == null) {
            if (liste == null) cadrages[plan] = mutableListOf(0L to derniere)
            return
        }
        val base = liste?.last()?.second ?: derniere
        var retenu: Cadre? = null
        if (base is Cadre.Recadre && voulu is Cadre.Recadre && visages.isNotEmpty() && tient(base.cx, visages)) {
            // Les visages tiennent dans le cadre actuel : on ne bouge pas.
            if (plan !in decides) retenu = base else candidat = null
        } else if (plan !in decides) {
            retenu = voulu
        } else if (base::class == voulu::class) {
            candidat = null
            if (base is Cadre.Recadre && voulu is Cadre.Recadre && abs(base.cx - voulu.cx) > 0.08) retenu = voulu
        } else {
            if (candidat != null && candidat!!::class == voulu::class) confirmations++ else { candidat = voulu; confirmations = 1 }
            if (confirmations >= 2) { retenu = voulu; candidat = null }
        }
        val r = retenu ?: return
        decides += plan
        derniere = r
        if (pasEncoreMontre || liste == null) cadrages[plan] = mutableListOf(0L to r) else liste += n to r
    }

    private fun decider(v: List<Visage>): Cadre? {
        if (v.isEmpty()) return null
        val g = v.minOf { it.gauche }; val d = v.maxOf { it.droite }
        // Plusieurs personnes : il faut qu'elles tiennent toutes, avec de l'air.
        val place = partVisible * if (v.size == 1) 0.95 else 0.8
        return if (d - g <= place) Cadre.Recadre((g + d) / 2) else Cadre.Entier
    }

    private fun tient(c: Double, v: List<Visage>): Boolean {
        val bas = (c - partVisible / 2).coerceIn(0.0, maxOf(0.0, 1 - partVisible))
        val marge = partVisible * 0.06
        return v.minOf { it.gauche } >= bas + marge && v.maxOf { it.droite } <= bas + partVisible - marge
    }

    companion object {
        /** Ecart moyen (0-255) entre deux images au-dela duquel c'est une coupe. */
        const val SEUIL = 22.0
        fun ecart(a: IntArray, b: IntArray): Double =
            if (a.size != b.size || a.isEmpty()) 255.0 else a.indices.sumOf { abs(a[it] - b[it]) }.toDouble() / a.size
    }
}
