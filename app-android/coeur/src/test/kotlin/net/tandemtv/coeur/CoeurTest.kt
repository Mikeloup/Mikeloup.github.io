package net.tandemtv.coeur

import org.junit.Assert.*
import org.junit.Test
import java.time.Instant
import java.time.LocalDate

class CoeurTest {
    private fun t(s: String) = Instant.parse(s)
    private fun prog(h: String, e: String, d: Int = 0, fixe: Boolean = false, titre: String = e, v: String = "") =
        Programme(t(h), e, titre, v, d, fixe)
    private fun video(id: String, titre: String, slug: String = "s", emission: String = "S", vues: Int = 0, duree: Int = 600) =
        Video(id, titre, "", t("2026-12-20T10:00:00Z"), emission, slug, duree, "", vues)
    private fun emission(slug: String, titre: String, vararg v: String) = Emission(slug, titre, "shows", v.size, null, "", v.toList())

    @Test fun videosEtChampsManquants() {
        val l = Video.liste("""[{"i":"a","t":"Vieux","p":"2026-01-01"},{"i":"b","t":"Un sujet assez long | Invité","p":"2026-12-28T10:00:00Z","u":3725,"v":null,"n":null},{"t":"sans id"}]""")
        assertEquals(listOf("b", "a"), l.map { it.id })
        assertEquals("Un sujet assez long", l[0].titreCourt)
        assertEquals("1:02:05", l[0].dureeLisible)
        assertEquals("https://i.ytimg.com/vi/b/hqdefault.jpg", l[0].vignette)
        assertEquals("", l[0].resume)
    }

    @Test fun antenneEnchaineLesDurees() {
        val c = Catalogue(grille = listOf(
            prog("2026-12-28T18:00:00Z", "A", 1200, fixe = true), prog("2026-12-28T18:10:00Z", "B", 1800),
            prog("2026-12-28T20:00:00Z", "C", 600, fixe = true)))
        val a = c.antenne(t("2026-12-28T18:15:00Z"))
        assertEquals("A", a.enCours?.emission)
        assertEquals(t("2026-12-28T18:20:00Z"), a.ensuite?.first)
        assertEquals("B", c.antenne(t("2026-12-28T18:25:00Z")).enCours?.emission)
        // Clips : rien en cours, mais la suite est connue.
        val creux = c.antenne(t("2026-12-28T19:00:00Z"))
        assertNull(creux.enCours)
        assertEquals("C", creux.ensuite?.second?.emission)
        assertNull(c.antenne(t("2026-12-29T19:00:00Z")).enCours)
        assertEquals("A", c.antenne(t("2026-12-28T10:00:00Z")).ensuite?.second?.emission)
    }

    @Test fun ceSoirSeulementLesFixes() {
        val c = Catalogue(grille = listOf(prog("2026-12-28T15:30:00Z", "A", 1, true), prog("2026-12-28T16:00:00Z", "B", 1),
            prog("2026-12-28T18:00:00Z", "C", 1, true), prog("2026-12-28T22:30:00Z", "D", 1, true)))
        assertEquals(listOf("A", "C"), c.ceSoir(t("2026-12-28T10:00:00Z")).map { it.emission })
        assertEquals(listOf("C"), c.ceSoir(t("2026-12-28T16:00:00Z")).map { it.emission })
    }

    @Test fun visuelRadioBonEpisode() {
        val c = Catalogue(
            videos = listOf(video("x", "Le corps ne ment jamais", "studio-420", "Studio 420"), video("y", "Autre chose vraiment", "studio-420", "Studio 420")),
            emissions = listOf(emission("studio-420", "Studio 420", "x", "y")))
        assertEquals(Visuel("https://i.ytimg.com/vi/x/hqdefault.jpg", "Studio 420", false), c.visuelRadio("Studio 420 — Le corps ne ment jamais"))
        assertNull(c.visuelRadio("Studio 420 — Sujet totalement inconnu"))
        assertTrue(c.visuelRadio("Breslev Boost — Joie")!!.carre)
        assertNull(c.visuelRadio(""))
    }

    @Test fun rechercheSansAccents() {
        val c = Catalogue(videos = listOf(video("a", "L’État d’Israël"), video("b", "Autre")))
        assertEquals(listOf("a"), c.rechercher("etat israel").map { it.id })
        assertTrue(c.rechercher("  ").isEmpty())
    }

    @Test fun equipeAvantInvites() {
        fun p(n: String, pr: List<String>) = Personne(n, n, "", "", "", pr, emptyList(), listOf("a"))
        assertEquals(listOf("Zoé", "Alain"), Catalogue(personnes = listOf(p("Alain", emptyList()), p("Zoé", listOf("x")))).personnesDe(video("a", "t")).map { it.nom })
    }

    @Test fun flash() {
        val f = Flash.liste("""[{"slug":"s","edition":"E","date":"2026-12-28T10:00:00Z","moment":"midi","duree_s":90,"titres":["a"],"texte":"x\n\ny","videos":{"16x9":"https://v/1.mp4"}}]""")[0]
        assertEquals(90, f.duree); assertEquals("https://v/1.mp4", f.media)
        assertEquals("Flash de midi · aujourd'hui", f.intitule(LocalDate.of(2026, 12, 28)))
        assertEquals("Flash de midi · hier", f.intitule(LocalDate.of(2026, 12, 29)))
        assertEquals("Flash de midi · lundi 28 décembre", f.intitule(LocalDate.of(2026, 12, 31)))
        assertEquals(2, f.paragraphes.size)
    }

    @Test fun formats() {
        val m = t("2026-12-28T12:00:00Z")
        assertEquals("il y a 1 heure", Formats.ilYA(t("2026-12-28T11:00:00Z"), m))
        assertEquals("il y a 3 jours", Formats.ilYA(t("2026-12-25T11:00:00Z"), m))
        assertEquals("il y a 2 mois", Formats.ilYA(t("2026-10-25T11:00:00Z"), m))
        assertEquals("14h00", Formats.heureH(m))
        assertEquals("1 h 05", Formats.minutes(3900.0)); assertEquals("1 min", Formats.minutes(10.0))
        assertEquals("Revue du dimanche 20 décembre", Formats.datesEnToutesLettres("Revue du 20/12/2026"))
        assertEquals("99/99/2026", Formats.datesEnToutesLettres("99/99/2026"))
    }

    @Test fun radio() {
        val now = t("2026-12-28T12:00:00Z")
        val p = ProgrammeRadio.lire("""{"en_cours":{"emission":"A","titre":"t"},"a_suivre":{"emission":"B","titre":"","debut":"2026-12-28T14:30:00+02:00"},"prochains":[{"emission":"B","debut":"2026-12-28T14:30:00+02:00"},{"emission":"Z","debut":"2026-12-27T14:30:00+02:00"}],"derniers":[{"emission":"C"}]}""", now)
        assertEquals("B", p.aSuivre?.emission); assertEquals(1, p.prochains.size); assertEquals("C", p.derniers[0].emission)
        assertNull(ProgrammeRadio.lire("""{"a_suivre":{"emission":"B","debut":"2026-12-27T14:30:00+02:00"}}""", now).aSuivre)
        assertEquals("X — Y", EnDirect.titre("""{"now_playing":{"song":{"artist":"X","title":"Y"}}}"""))
        assertEquals("X" to "Y - Z", EnDirect.couper("X — Y - Z"))
        assertEquals(t("2026-12-28T13:00:00Z"), EnDirect.prochainFlash(now))
    }

    @Test fun liens() {
        assertEquals(Cible.Fiche("abc"), Cible.lire("https://www.tandemtv.net/video/abc/"))
        assertEquals(Cible.Edition("e1"), Cible.lire("tandemtv://flash/e1"))
        assertEquals(Cible.Edition("e1"), Cible.lire("https://www.tandemtv.net/flash-info/#e-e1"))
        assertEquals(Cible.Radio, Cible.lire("tandemtv://radio"))
        assertNull(Cible.lire("https://www.tandemtv.net/")); assertNull(Cible.lire("n'importe quoi"))
    }

    @Test fun blocsEtBouts() {
        assertEquals(listOf(Bloc.Genre.INTERTITRE, Bloc.Genre.PARAGRAPHE, Bloc.Genre.PUCE, Bloc.Genre.VIDEO),
            Bloc.lire("# T\n\n## A\nun\ndeux\n- p\n{{video:xyz}}").map { it.genre })
        assertEquals(listOf(Bout("a "), Bout("b", gras = true), Bout(" "), Bout("c", lien = "https://x.y")), Bout.lire("a **b** [c](https://x.y)"))
        assertEquals("mon_fichier_ici", Bout.lire("mon_fichier_ici").joinToString("") { it.texte })
    }

    @Test fun politiqueApplicationDAbord() {
        val s = PageTexte.applicationDAbord("intro\n## Site\na\n## L'application\nb\n## Fin\nc")
        assertTrue(s.indexOf("L'application") < s.indexOf("Site"))
    }

    @Test fun revue() {
        val r = RevueDePresse.lire("""<h1>Revue du 28/12/2026</h1><h2>Une</h2><article><h3>T &amp; U</h3><p>a&nbsp;b</p><p></p></article><h2>Vide</h2><div>carte</div>""")
        assertEquals(1, r.rubriques.size); assertEquals("T & U", r.rubriques[0].articles[0].titre)
        assertEquals(listOf("a b"), r.rubriques[0].articles[0].paragraphes)
    }

    @Test fun chabbat() {
        val c = Chabbat.lire("""{"items":[{"category":"candles","date":"2026-12-25T16:03:00+02:00"},{"category":"parashat","title":"Vayhi"},{"category":"havdalah","date":"2026-12-26T17:20:00+02:00"}]}""")
        assertEquals("Vayhi · bougies vendredi 16:03 à Jérusalem", c.ligne(Ville.JERUSALEM))
        assertEquals(t("2026-12-25T14:03:00Z"), c.fenetre(t("2026-12-25T10:00:00Z"))?.first)
        assertNull(c.fenetre(t("2026-12-27T10:00:00Z")))
    }

    @Test fun sondage() {
        val j = """{"id":"q","question":"?","choix":["a","b"],"fin":"2026-12-27"}"""
        assertNull(Sondage.lire(j, LocalDate.of(2026, 12, 28))); assertNotNull(Sondage.lire(j, LocalDate.of(2026, 12, 27)))
        assertNull(Sondage.lire("{}")); assertEquals(0.25, Resultats.lire("""{"total":4,"votes":[1,3]}""")!!.part(0), 1e-9)
    }

    @Test fun motDuJour() {
        assertEquals(60, MotHebreu.liste.size)
        assertNotEquals(MotHebreu.du(LocalDate.of(2026, 12, 28)), MotHebreu.du(LocalDate.of(2026, 12, 29)))
    }

    @Test fun cadrage() {
        val c = Cadreur(0.35)
        val noir = IntArray(100); val blanc = IntArray(100) { 255 }
        assertTrue(c.recevoir(noir)); assertFalse(c.recevoir(noir))
        assertNull(c.montrer(1, 1))
        // Un visage a droite, avec un minuscule visage de logo a ignorer.
        c.proposer(listOf(Visage(0.6, 0.8), Visage(0.02, 0.06)), 1, 2)
        assertEquals(0.7, (c.montrer(1, 1) as Cadre.Recadre).cx, 1e-9)
        // Leger mouvement : le cadre ne bouge pas.
        c.proposer(listOf(Visage(0.61, 0.81)), 1, 3)
        assertEquals(0.7, (c.montrer(1, 9) as Cadre.Recadre).cx, 1e-9)
        assertTrue(c.recevoir(blanc))
        // Galerie : plusieurs visages ecartes -> image entiere.
        c.proposer(listOf(Visage(0.1, 0.25), Visage(0.7, 0.85)), 2, 4)
        assertEquals(Cadre.Entier, c.montrer(2, 4))
        // Deux avis concordants avant de changer dans un plan montre.
        c.proposer(listOf(Visage(0.4, 0.6)), 2, 5); assertEquals(Cadre.Entier, c.montrer(2, 5))
        c.proposer(listOf(Visage(0.4, 0.6)), 2, 6); assertTrue(c.montrer(2, 6) is Cadre.Recadre)
    }

    /** Les vrais fichiers du site, quand ils sont a cote (COEUR_VRAI=dossier). */
    @Test fun vraiesDonnees() {
        val d = System.getenv("COEUR_VRAI")?.let(::java_io_File) ?: return
        fun lis(n: String) = d.resolve("$n.json").readText()
        val cat = Categorie.fichier(lis("categories"))
        val c = Catalogue(ConfigApp.lire(lis("config")), Video.liste(lis("search")), Emission.liste(lis("emissions")),
            Flash.liste(lis("flash")), ReferenceMedia.liste(lis("medias")), Personne.liste(lis("invites")),
            Programme.grille(lis("grille")), cat.categories, cat.videos, Sujet.liste(lis("sujets")), MediaAmi.liste(lis("partenaires")))
        println("videos ${c.videos.size} emissions ${c.emissions.size} flash ${c.flashs.size} medias ${c.medias.size} gens ${c.personnes.size} grille ${c.grille.size} cat ${c.categories.size} sujets ${c.sujets.size} amis ${c.mediasAmis.size}")
        println(c.config)
        println(c.antenne(c.grille[c.grille.size / 3].debut.plusSeconds(100)))
        println(c.categoriesDe(c.videos)); println(c.top10().map { it.titreCourt })
        println(c.sujets.flatMap { Bloc.lire(it.texte) }.groupingBy { it.genre }.eachCount())
        println(c.personnes.filter { it.equipe }.map { it.nom })
        println(PageTexte.lire(lis("pages"), "confidentialite")?.texte?.take(150))
        assertTrue(c.videos.size > 1000)
    }
    private fun java_io_File(p: String) = java.io.File(p)
}
