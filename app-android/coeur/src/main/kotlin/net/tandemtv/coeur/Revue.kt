package net.tandemtv.coeur

/** La revue de presse : on tire titres et paragraphes du HTML du Worker. */
data class RevueDePresse(val titre: String, val rubriques: List<Rubrique>, val sources: String) {
    data class Article(val titre: String, val paragraphes: List<String>)
    data class Rubrique(val nom: String, val articles: List<Article>)

    companion object {
        private const val T = "[\\s\\S]*?"

        fun lire(html: String): RevueDePresse {
            val h2 = Regex("<h2[^>]*>($T)</h2>").findAll(html).toList()
            val rubriques = h2.mapIndexedNotNull { i, m ->
                val bloc = html.substring(m.range.last + 1, h2.getOrNull(i + 1)?.range?.first ?: html.length)
                val articles = Regex("<article[^>]*>($T)</article>").findAll(bloc).mapNotNull { a ->
                    val corps = a.groupValues[1]
                    val t = texte(Regex("<h3[^>]*>($T)</h3>").find(corps)?.groupValues?.get(1) ?: "")
                    val ps = Regex("<p[^>]*>($T)</p>").findAll(corps).map { texte(it.groupValues[1]) }.filter { it.isNotEmpty() }.toList()
                    if (t.isEmpty()) null else Article(t, ps)
                }.toList()
                // Les cartes « À lire aussi » menent a un site pas encore en ligne : pas reprises.
                if (articles.isEmpty()) null else Rubrique(texte(m.groupValues[1]), articles)
            }
            return RevueDePresse(
                texte(Regex("<h1[^>]*>($T)</h1>").find(html)?.groupValues?.get(1) ?: ""), rubriques,
                texte(Regex("Sources consultées pour cette revue\\s*</div>\\s*<div[^>]*>($T)</div>").find(html)?.groupValues?.get(1) ?: ""),
            )
        }

        private val entites = mapOf(
            "&lt;" to "<", "&gt;" to ">", "&quot;" to "\"", "&apos;" to "'", "&nbsp;" to " ",
            "&rsquo;" to "’", "&lsquo;" to "‘", "&laquo;" to "«", "&raquo;" to "»", "&hellip;" to "…",
            "&ndash;" to "–", "&mdash;" to "—", "&eacute;" to "é", "&egrave;" to "è", "&agrave;" to "à", "&amp;" to "&",
        )

        fun texte(s: String): String {
            var t = s.replace(Regex("<[^>]+>"), " ")
            t = Regex("&#(x?)([0-9a-fA-F]+);").replace(t) { m ->
                val code = m.groupValues[2].toIntOrNull(if (m.groupValues[1].isEmpty()) 10 else 16)
                if (code != null && Character.isValidCodePoint(code)) String(Character.toChars(code)) else m.value
            }
            for ((e, c) in entites) t = t.replace(e, c)
            return t.replace(Regex("[\\s\\u00A0]+"), " ").trim()
        }
    }
}
