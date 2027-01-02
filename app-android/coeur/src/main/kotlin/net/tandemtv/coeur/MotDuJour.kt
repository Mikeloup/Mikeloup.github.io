package net.tandemtv.coeur

import java.time.LocalDate

/** Le mot hebreu du jour : un par jour, le meme que sur l'iPhone. */
data class MotHebreu(val hebreu: String, val lecture: String, val sens: String) {
    companion object {
        // Swift numerote les jours depuis le 1er janvier de l'an 1 (= jour 1).
        fun du(jour: LocalDate = LocalDate.now(ISRAEL)): MotHebreu =
            liste[((jour.toEpochDay() + 719_163L) % liste.size).toInt()]

        val liste = listOf(
            MotHebreu("שָׁלוֹם", "chalom", "paix, bonjour, au revoir"),
            MotHebreu("תּוֹדָה", "toda", "merci"),
            MotHebreu("בְּבַקָּשָׁה", "bevakacha", "s'il te plaît, je t'en prie"),
            MotHebreu("בֹּקֶר טוֹב", "boker tov", "bonjour (le matin)"),
            MotHebreu("לַיְלָה טוֹב", "layla tov", "bonne nuit"),
            MotHebreu("שַׁבָּת שָׁלוֹם", "chabbat chalom", "bon chabbat"),
            MotHebreu("חָבֵר", "haver", "ami"),
            MotHebreu("מִשְׁפָּחָה", "mishpaha", "famille"),
            MotHebreu("בַּיִת", "bayit", "maison"),
            MotHebreu("אֶרֶץ", "erets", "pays, terre"),
            MotHebreu("עִיר", "ir", "ville"),
            MotHebreu("יָם", "yam", "mer"),
            MotHebreu("שֶׁמֶשׁ", "chemech", "soleil"),
            MotHebreu("מַיִם", "mayim", "eau"),
            MotHebreu("לֶחֶם", "lehem", "pain"),
            MotHebreu("יַיִן", "yayin", "vin"),
            MotHebreu("סֵפֶר", "sefer", "livre"),
            MotHebreu("מִלָּה", "mila", "mot"),
            MotHebreu("שָׂפָה", "safa", "langue"),
            MotHebreu("חֲדָשׁוֹת", "hadachot", "les nouvelles, l'actualité"),
            MotHebreu("עִתּוֹן", "iton", "journal"),
            MotHebreu("טֶלֶוִיזְיָה", "televizia", "télévision"),
            MotHebreu("רַדְיוֹ", "radio", "radio"),
            MotHebreu("שִׁיר", "chir", "chanson, poème"),
            MotHebreu("שִׂמְחָה", "simha", "joie"),
            MotHebreu("אַהֲבָה", "ahava", "amour"),
            MotHebreu("תִּקְוָה", "tikva", "espoir"),
            MotHebreu("אֱמוּנָה", "emouna", "foi, confiance"),
            MotHebreu("חֶסֶד", "hessed", "bonté, générosité"),
            MotHebreu("צְדָקָה", "tsedaka", "charité, justice"),
            MotHebreu("כָּבוֹד", "kavod", "honneur, respect"),
            MotHebreu("זִכָּרוֹן", "zikaron", "souvenir, mémoire"),
            MotHebreu("עָלִיָּה", "alya", "montée, immigration en Israël"),
            MotHebreu("חַיִּים", "hayim", "la vie"),
            MotHebreu("לְחַיִּים", "lehayim", "à la vie ! (pour trinquer)"),
            MotHebreu("מַזָּל טוֹב", "mazal tov", "félicitations"),
            MotHebreu("בְּהַצְלָחָה", "behatslaha", "bonne chance"),
            MotHebreu("סַבְלָנוּת", "savlanout", "patience"),
            MotHebreu("יַלְדָּה", "yalda", "petite fille"),
            MotHebreu("יֶלֶד", "yeled", "enfant, garçon"),
            MotHebreu("סַבָּא", "saba", "grand-père"),
            MotHebreu("סָבְתָא", "savta", "grand-mère"),
            MotHebreu("אֹכֶל", "okhel", "nourriture"),
            MotHebreu("קָפֶה", "kafé", "café"),
            MotHebreu("שׁוּק", "chouk", "marché"),
            MotHebreu("דֶּרֶךְ", "derekh", "chemin, route"),
            MotHebreu("זְמַן", "zman", "temps"),
            MotHebreu("הַיּוֹם", "hayom", "aujourd'hui"),
            MotHebreu("מָחָר", "mahar", "demain"),
            MotHebreu("אֶתְמוֹל", "etmol", "hier"),
            MotHebreu("עַכְשָׁו", "akhchav", "maintenant"),
            MotHebreu("יָפֶה", "yafé", "beau, joli"),
            MotHebreu("טוֹב", "tov", "bon, bien"),
            MotHebreu("בְּסֵדֶר", "beseder", "d'accord, ça va"),
            MotHebreu("יַלָּה", "yalla", "allez !, on y va"),
            MotHebreu("סַבָּבָה", "sababa", "super, cool"),
            MotHebreu("חוּצְפָּה", "houtspa", "culot, audace"),
            MotHebreu("תִּיּוּל", "tioul", "balade, randonnée"),
            MotHebreu("חַג שָׂמֵחַ", "hag saméah", "bonne fête"),
            MotHebreu("שָׁנָה טוֹבָה", "chana tova", "bonne année"),
        )
    }
}
