import Foundation

/// Le mot hebreu du jour : un par jour, le meme pour tout le monde, en boucle.
struct MotHebreu {
    let hebreu: String
    let lecture: String
    let sens: String

    static func du(_ jour: Date = Date()) -> MotHebreu {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "Asia/Jerusalem") ?? .current
        let n = cal.ordinality(of: .day, in: .era, for: jour) ?? 0
        return liste[n % liste.count]
    }

    static let liste: [MotHebreu] = [
        .init(hebreu: "שָׁלוֹם", lecture: "chalom", sens: "paix, bonjour, au revoir"),
        .init(hebreu: "תּוֹדָה", lecture: "toda", sens: "merci"),
        .init(hebreu: "בְּבַקָּשָׁה", lecture: "bevakacha", sens: "s'il te plaît, je t'en prie"),
        .init(hebreu: "בֹּקֶר טוֹב", lecture: "boker tov", sens: "bonjour (le matin)"),
        .init(hebreu: "לַיְלָה טוֹב", lecture: "layla tov", sens: "bonne nuit"),
        .init(hebreu: "שַׁבָּת שָׁלוֹם", lecture: "chabbat chalom", sens: "bon chabbat"),
        .init(hebreu: "חָבֵר", lecture: "haver", sens: "ami"),
        .init(hebreu: "מִשְׁפָּחָה", lecture: "mishpaha", sens: "famille"),
        .init(hebreu: "בַּיִת", lecture: "bayit", sens: "maison"),
        .init(hebreu: "אֶרֶץ", lecture: "erets", sens: "pays, terre"),
        .init(hebreu: "עִיר", lecture: "ir", sens: "ville"),
        .init(hebreu: "יָם", lecture: "yam", sens: "mer"),
        .init(hebreu: "שֶׁמֶשׁ", lecture: "chemech", sens: "soleil"),
        .init(hebreu: "מַיִם", lecture: "mayim", sens: "eau"),
        .init(hebreu: "לֶחֶם", lecture: "lehem", sens: "pain"),
        .init(hebreu: "יַיִן", lecture: "yayin", sens: "vin"),
        .init(hebreu: "סֵפֶר", lecture: "sefer", sens: "livre"),
        .init(hebreu: "מִלָּה", lecture: "mila", sens: "mot"),
        .init(hebreu: "שָׂפָה", lecture: "safa", sens: "langue"),
        .init(hebreu: "חֲדָשׁוֹת", lecture: "hadachot", sens: "les nouvelles, l'actualité"),
        .init(hebreu: "עִתּוֹן", lecture: "iton", sens: "journal"),
        .init(hebreu: "טֶלֶוִיזְיָה", lecture: "televizia", sens: "télévision"),
        .init(hebreu: "רַדְיוֹ", lecture: "radio", sens: "radio"),
        .init(hebreu: "שִׁיר", lecture: "chir", sens: "chanson, poème"),
        .init(hebreu: "שִׂמְחָה", lecture: "simha", sens: "joie"),
        .init(hebreu: "אַהֲבָה", lecture: "ahava", sens: "amour"),
        .init(hebreu: "תִּקְוָה", lecture: "tikva", sens: "espoir"),
        .init(hebreu: "אֱמוּנָה", lecture: "emouna", sens: "foi, confiance"),
        .init(hebreu: "חֶסֶד", lecture: "hessed", sens: "bonté, générosité"),
        .init(hebreu: "צְדָקָה", lecture: "tsedaka", sens: "charité, justice"),
        .init(hebreu: "כָּבוֹד", lecture: "kavod", sens: "honneur, respect"),
        .init(hebreu: "זִכָּרוֹן", lecture: "zikaron", sens: "souvenir, mémoire"),
        .init(hebreu: "עָלִיָּה", lecture: "alya", sens: "montée, immigration en Israël"),
        .init(hebreu: "חַיִּים", lecture: "hayim", sens: "la vie"),
        .init(hebreu: "לְחַיִּים", lecture: "lehayim", sens: "à la vie ! (pour trinquer)"),
        .init(hebreu: "מַזָּל טוֹב", lecture: "mazal tov", sens: "félicitations"),
        .init(hebreu: "בְּהַצְלָחָה", lecture: "behatslaha", sens: "bonne chance"),
        .init(hebreu: "סַבְלָנוּת", lecture: "savlanout", sens: "patience"),
        .init(hebreu: "יַלְדָּה", lecture: "yalda", sens: "petite fille"),
        .init(hebreu: "יֶלֶד", lecture: "yeled", sens: "enfant, garçon"),
        .init(hebreu: "סַבָּא", lecture: "saba", sens: "grand-père"),
        .init(hebreu: "סָבְתָא", lecture: "savta", sens: "grand-mère"),
        .init(hebreu: "אֹכֶל", lecture: "okhel", sens: "nourriture"),
        .init(hebreu: "קָפֶה", lecture: "kafé", sens: "café"),
        .init(hebreu: "שׁוּק", lecture: "chouk", sens: "marché"),
        .init(hebreu: "דֶּרֶךְ", lecture: "derekh", sens: "chemin, route"),
        .init(hebreu: "זְמַן", lecture: "zman", sens: "temps"),
        .init(hebreu: "הַיּוֹם", lecture: "hayom", sens: "aujourd'hui"),
        .init(hebreu: "מָחָר", lecture: "mahar", sens: "demain"),
        .init(hebreu: "אֶתְמוֹל", lecture: "etmol", sens: "hier"),
        .init(hebreu: "עַכְשָׁו", lecture: "akhchav", sens: "maintenant"),
        .init(hebreu: "יָפֶה", lecture: "yafé", sens: "beau, joli"),
        .init(hebreu: "טוֹב", lecture: "tov", sens: "bon, bien"),
        .init(hebreu: "בְּסֵדֶר", lecture: "beseder", sens: "d'accord, ça va"),
        .init(hebreu: "יַלָּה", lecture: "yalla", sens: "allez !, on y va"),
        .init(hebreu: "סַבָּבָה", lecture: "sababa", sens: "super, cool"),
        .init(hebreu: "חוּצְפָּה", lecture: "houtspa", sens: "culot, audace"),
        .init(hebreu: "תִּיּוּל", lecture: "tioul", sens: "balade, randonnée"),
        .init(hebreu: "חַג שָׂמֵחַ", lecture: "hag saméah", sens: "bonne fête"),
        .init(hebreu: "שָׁנָה טוֹבָה", lecture: "chana tova", sens: "bonne année"),
    ]
}
