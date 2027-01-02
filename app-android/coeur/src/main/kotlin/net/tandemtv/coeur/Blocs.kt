package net.tandemtv.coeur

/** Un morceau d'article, tire du markdown du site. */
data class Bloc(val genre: Genre, val texte: String) {
    enum class Genre { INTERTITRE, SOUS_TITRE, PARAGRAPHE, PUCE, CITATION, SEPARATEUR, VIDEO }

    companion object {
        fun lire(markdown: String): List<Bloc> {
            val blocs = mutableListOf<Bloc>()
            val para = mutableListOf<String>()
            fun finir() { if (para.isNotEmpty()) { blocs += Bloc(Genre.PARAGRAPHE, para.joinToString(" ")); para.clear() } }
            fun ajouter(g: Genre, t: String) { finir(); blocs += Bloc(g, t.trim()) }
            for (brute in markdown.lines()) {
                val l = brute.trim()
                when {
                    l.isEmpty() || l.startsWith("# ") -> finir()   // le titre est deja en tete
                    l.startsWith("### ") -> ajouter(Genre.SOUS_TITRE, l.drop(4))
                    l.startsWith("## ") -> ajouter(Genre.INTERTITRE, l.drop(3))
                    l == "---" || l == "***" -> ajouter(Genre.SEPARATEUR, "")
                    l.startsWith("{{video:") && l.endsWith("}}") -> ajouter(Genre.VIDEO, l.drop(8).dropLast(2))
                    l.startsWith("- ") || l.startsWith("* ") -> ajouter(Genre.PUCE, l.drop(2))
                    l.startsWith("> ") -> ajouter(Genre.CITATION, l.drop(2))
                    else -> para += l
                }
            }
            finir()
            return blocs
        }
    }
}

/** Un bout de texte enrichi : gras, italique, lien. */
data class Bout(val texte: String, val gras: Boolean = false, val italique: Boolean = false, val lien: String? = null) {
    companion object {
        private val motif = Regex("\\[([^\\]]+)]\\(([^)\\s]+)[^)]*\\)|\\*\\*(.+?)\\*\\*|\\*([^*\\s][^*]*)\\*|(?<![\\p{L}\\p{N}])_([^_\\s][^_]*)_(?![\\p{L}\\p{N}])")

        fun lire(t: String, gras: Boolean = false, italique: Boolean = false, lien: String? = null): List<Bout> {
            val r = mutableListOf<Bout>()
            var i = 0
            for (m in motif.findAll(t)) {
                if (m.range.first > i) r += Bout(t.substring(i, m.range.first), gras, italique, lien)
                val g = m.groupValues
                r += when {
                    g[1].isNotEmpty() -> lire(g[1], gras, italique, g[2])
                    g[3].isNotEmpty() -> lire(g[3], true, italique, lien)
                    else -> lire(g[4].ifEmpty { g[5] }, gras, true, lien)
                }
                i = m.range.last + 1
            }
            if (i < t.length) r += Bout(t.substring(i), gras, italique, lien)
            return r
        }
    }
}
