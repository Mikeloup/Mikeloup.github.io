import SwiftUI
import AVFoundation
import Combine

struct AccueilEcran: View {
    @Binding var onglet: Onglet
    @EnvironmentObject private var contenu: Contenu
    @EnvironmentObject private var lecteur: LecteurAudio
    @State private var flashOuvert: FlashOuvert?
    @ObservedObject private var memoire = Memoire.shared

    /// La derniere video ouverte, si elle n'a ete ni a peine commencee ni finie.
    private var aReprendre: Video? {
        guard let id = memoire.derniere, let p = memoire.positions[id], p > 30,
              let v = contenu.videos.first(where: { $0.id == id }) else { return nil }
        if v.duree > 0 && p > Double(v.duree) - 60 { return nil }
        return v
    }

    /// Les derniers episodes des emissions suivies (etoile).
    private var nouveautesSuivies: [Video] {
        guard !memoire.suivies.isEmpty else { return [] }
        return Array(contenu.videos.filter { memoire.suivies.contains($0.emissionSlug) }.prefix(10))
    }

    /// Les premieres « Nouveautes », visibles sans faire defiler : on ne les
    /// remontre pas en tete des rangees d'emissions (Michael, 25/12 : la meme
    /// video de Goldin ouvrait deux rubriques de suite).
    private var dejaVues: Set<String> { Set(contenu.videos.prefix(3).map(\.id)) }

    /// « Ils parlent de Tandem TV » : d'abord les articles qui nomment Tandem
    /// (invites, interviews), les plus recents en tete, puis tous les autres,
    /// sans en retirer (Michael, 25/12 : Blast ouvrait la rangee).
    private var mediasVitrine: [ReferenceMedia] {
        let nomment = contenu.medias.filter { $0.titre.localizedCaseInsensitiveContains("tandem") }
        return nomment + contenu.medias.filter { !$0.titre.localizedCaseInsensitiveContains("tandem") }
    }

    /// Top 10 : les videos les plus vues parmi celles du mois (vues YouTube).
    private var top10: [Video] {
        let limite = Date().addingTimeInterval(-30 * 86_400)
        var liste = contenu.videos.filter { ($0.date ?? .distantPast) > limite && $0.vues > 0 }
        if liste.count < 5 { liste = contenu.videos.filter { $0.vues > 0 } }
        return Array(liste.sorted { $0.vues > $1.vues }.prefix(10))
    }

    var body: some View {
        // Accueil facon Netflix aux couleurs de Tandem (Michael, 18/12) :
        // la TV en grand, la phrase, la radio, puis des rangees d'images.
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                HeroDirect(onglet: $onglet)

                Text("Israël et le monde juif : interviews, infos et analyses, à la télé, à la radio et en vidéo.")
                    .font(Police.titre(17, relativeTo: .body).italic())
                    .foregroundStyle(Color(red: 0.81, green: 0.85, blue: 1))
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: .infinity)
                    .padding(.horizontal, 24)
                    .padding(.top, 6)
                LigneChabbat()
                    .frame(maxWidth: .infinity)
                    .padding(.top, 6)

                BandeauRadio(ouvrirRadio: {
                    UserDefaults.standard.set("radio", forKey: "direct")
                    onglet = .radio
                })
                    .padding(.horizontal)
                    .padding(.top, 16)

                // Ordre de l'accueil (Michael, 25/12) : TV, radio, ce qu'on a
                // commence, les videos, le Flash, puis le reste. Les cartes
                // d'explication tout en bas, reunies en une seule.
                VStack(alignment: .leading, spacing: 28) {
                    InvitationNotifications()
                        .padding(.horizontal)

                    if let v = aReprendre {
                        RangeeTandem(titre: "Reprendre la lecture", lien: AnyView(HistoriqueEcran())) {
                            NavigationLink(value: v) {
                                CarteReprendre(video: v, position: memoire.positions[v.id] ?? 0)
                            }
                            .buttonStyle(.plain)
                        }
                    }

                    // « Ma liste » (Michael, 25/12), juste apres « Reprendre ».
                    let liste = memoire.maListe.compactMap { contenu.video($0) }
                    if !liste.isEmpty {
                        RangeeTandem(titre: "Ma liste", lien: AnyView(HistoriqueEcran())) {
                            ForEach(liste) { v in
                                NavigationLink(value: v) { CarteVideo(video: v, largeur: Rangees.largeur) }
                                    .buttonStyle(.plain)
                            }
                        }
                    }

                    if contenu.videos.isEmpty {
                        EtatVide(texte: "Impossible de joindre tandemtv.net.")
                    } else {
                        RangeeTandem(titre: "Nouveautés", action: { onglet = .emissions }) {
                            ForEach(contenu.videos.prefix(14)) { v in
                                NavigationLink(value: v) { CarteVideo(video: v, largeur: Rangees.largeur) }.buttonStyle(.plain)
                            }
                        }
                    }

                    if !nouveautesSuivies.isEmpty {
                        RangeeTandem(titre: "Vos émissions") {
                            ForEach(nouveautesSuivies) { v in
                                NavigationLink(value: v) { CarteVideo(video: v, largeur: Rangees.largeur) }.buttonStyle(.plain)
                            }
                        }
                    }

                    if !contenu.flashs.isEmpty {
                        RangeeTandem(titre: "Flash Info", action: { onglet = .flash }) {
                            ForEach(Array(contenu.flashs.prefix(9).enumerated()), id: \.element.id) { i, f in
                                Button { flashOuvert = FlashOuvert(index: i) } label: {
                                    CarteFlashNetflix(flash: f, nouveau: i == 0)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }

                    // Les rendez-vous du soir (Michael, 25/12).
                    CeSoirTV()

                    if top10.count >= 3 {
                        VStack(alignment: .leading, spacing: 10) {
                            TitreTop10(videos: top10)
                            ScrollView(.horizontal, showsIndicators: false) {
                                LazyHStack(alignment: .top, spacing: 14) {
                                    ForEach(Array(top10.enumerated()), id: \.element.id) { i, v in
                                        NavigationLink(value: v) { CarteTop10(rang: i + 1, video: v) }.buttonStyle(.plain)
                                    }
                                }
                                .padding(.horizontal)
                                .padding(.top, 2)
                            }
                        }
                    }

                    ForEach(contenu.emissions.prefix(3)) { e in
                        RangeeTandem(titre: e.titre, lien: AnyView(EmissionEcran(emission: e))) {
                            ForEach(contenu.videos(de: e).filter { !dejaVues.contains($0.id) }.prefix(10)) { v in
                                NavigationLink(value: v) { CarteVideo(video: v, largeur: Rangees.largeur) }.buttonStyle(.plain)
                            }
                        }
                    }

                    // Les rubriques de Plus, visibles des l'accueil (Michael, 19/12 :
                    // « sinon elles ne seront jamais vues »).
                    RangeeTandem(titre: "À découvrir") {
                        NavigationLink { RevueEcran() } label: {
                            CarteRubrique(titre: "Revue de presse", detail: "L'actualité du jour", icone: "doc.text.magnifyingglass", teinte: .orange)
                        }.buttonStyle(.plain)
                        NavigationLink { InvitesEcran() } label: {
                            CarteRubrique(titre: "Invités et intervenants", detail: "Les visages de Tandem", icone: "person.3.fill", teinte: .mint)
                        }.buttonStyle(.plain)
                        NavigationLink { SujetsEcran() } label: {
                            CarteRubrique(titre: "Sujets", detail: "Israël, histoire, langue", icone: "map.fill", teinte: .green)
                        }.buttonStyle(.plain)
                        NavigationLink { ProgrammesEcran() } label: {
                            CarteRubrique(titre: "Grille TV et radio", detail: "Les horaires", icone: "calendar", teinte: .blue)
                        }.buttonStyle(.plain)
                        NavigationLink { MediasEcran() } label: {
                            CarteRubrique(titre: "Dans les médias", detail: "Ils parlent de nous", icone: "newspaper.fill", teinte: .teal)
                        }.buttonStyle(.plain)
                        NavigationLink { AProposEcran() } label: {
                            CarteRubrique(titre: "Qui sommes-nous", detail: "La chaîne, nous écrire", icone: "person.2.fill", teinte: .pink)
                        }.buttonStyle(.plain)
                    }

                    SondageCarte()
                        .padding(.horizontal)

                    MotDuJourCarte()
                        .padding(.horizontal)

                    // Une seule carte pratique, en bas (Michael, 25/12) : la tele,
                    // l'app avec CarPlay et Siri, la radio, YouTube, le site.
                    OuNousRegarder(
                        ouvrirTV: { UserDefaults.standard.set("tv", forKey: "direct"); onglet = .radio },
                        ouvrirRadio: { UserDefaults.standard.set("radio", forKey: "direct"); onglet = .radio })
                        .padding(.horizontal)

                    if !contenu.medias.isEmpty {
                        RangeeTandem(titre: "Ils parlent de Tandem TV") {
                            ForEach(mediasVitrine.prefix(8)) { r in
                                CarteMedia(reference: r)
                            }
                        }
                    }
                }
                .padding(.top, 26)
            }
            .padding(.bottom, 24)
        }
        .ignoresSafeArea(edges: .top)
        .background(
            LinearGradient(colors: [Color("Nuit"), Color(red: 0.08, green: 0.04, blue: 0.24), Color("Nuit")],
                           startPoint: .top, endPoint: .bottom)
            .ignoresSafeArea()
        )
        .refreshable { await contenu.charger() }
        .toolbar(.hidden, for: .navigationBar)
        .navigationDestination(for: Video.self) { VideoEcran(video: $0) }
        .navigationDestination(for: Emission.self) { EmissionEcran(emission: $0) }
        .navigationDestination(for: Personne.self) { PersonneEcran(personne: $0) }
        .navigationDestination(for: EditionFlash.self) { FlashDetailEcran(flash: $0) }
        .navigationDestination(for: PageApp.self) { DestinationPage(page: $0) }
        .fullScreenCover(item: $flashOuvert) { o in
            FlashVertical(editions: contenu.flashs, depart: o.index, fermer: { flashOuvert = nil })
        }
    }
}

// MARK: - Bienvenue et tuiles du direct

struct Bienvenue: View {
    @State private var maintenant = Date()
    @State private var chabbat: Chabbat?
    @ObservedObject private var memoire = Memoire.shared

    private static let hebraique: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .hebrew)
        f.locale = Locale(identifier: "fr_FR")
        f.dateFormat = "d MMMM y"
        return f
    }()

    private var salut: String {
        let h = Calendar.current.component(.hour, from: maintenant)
        return (5..<18).contains(h) ? "Bonjour" : "Bonsoir"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Image("LogoLancement").resizable().scaledToFit().frame(height: 40)
                Spacer()
                VStack(alignment: .trailing, spacing: 2) {
                    Text(Formats.jourLong.string(from: maintenant).capitalized)
                        .font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                    Text(Self.hebraique.string(from: maintenant))
                        .font(.caption2).foregroundStyle(.tertiary)
                }
            }
            VStack(alignment: .leading, spacing: 4) {
                Text("\(salut), bienvenue sur Tandem TV")
                    .font(.title2.weight(.heavy)).foregroundStyle(.white)
                Text("Israël et le monde juif : interviews, infos et analyses, à la télé, à la radio et en vidéo.")
                    .font(.subheadline).foregroundStyle(.secondary)
                if let c = chabbat {
                    // Discret, et la ville se change d'un geste.
                    Menu {
                        Picker("Ville", selection: $memoire.ville) {
                            ForEach(Ville.allCases) { v in Text(v.nom).tag(v) }
                        }
                    } label: {
                        HStack(spacing: 5) {
                            Image(systemName: "flame")
                            Text(ligneChabbat(c))
                            Image(systemName: "chevron.down").font(.system(size: 8, weight: .bold))
                        }
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    }
                    .padding(.top, 2)
                }
            }
        }
        .padding(.horizontal)
        .padding(.top, 8)
        .onReceive(Timer.publish(every: 60, on: .main, in: .common).autoconnect()) { maintenant = $0 }
        .task(id: memoire.ville) {
            chabbat = await Chabbat.charger(memoire.ville)
            await Notifications.majSilenceChabbat(ville: memoire.ville)
        }
    }

    private func ligneChabbat(_ c: Chabbat) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "fr_FR")
        f.timeZone = TimeZone(identifier: memoire.ville.fuseau)
        f.dateFormat = "EEEE HH:mm"
        let paracha = c.paracha.isEmpty ? "Chabbat" : c.paracha
        return "\(paracha) · bougies \(f.string(from: c.bougies)) à \(memoire.ville.nom)"
    }
}

/// Une seule fois, et seulement si l'utilisateur n'a encore rien choisi :
/// proposer les notifications. « Plus tard » la fait disparaitre pour de bon.
struct InvitationNotifications: View {
    @AppStorage("invitationNotifVue") private var vue = false
    @State private var autorisees = Notifications.autorisees

    var body: some View {
        if !vue && !autorisees {
            HStack(spacing: 12) {
                Image(systemName: "bell.badge.fill").font(.title3).foregroundStyle(Color("Rouge"))
                VStack(alignment: .leading, spacing: 2) {
                    Text("Être prévenu d'un nouveau Flash ou d'une nouvelle vidéo ?")
                        .font(.subheadline.weight(.semibold)).foregroundStyle(.white)
                    HStack(spacing: 16) {
                        Button("Oui") {
                            Notifications.demander { ok in autorisees = ok; vue = true }
                        }
                        .font(.subheadline.bold())
                        Button("Plus tard") { vue = true }
                            .font(.subheadline).foregroundStyle(.secondary)
                    }
                    .padding(.top, 4)
                }
                Spacer(minLength: 0)
            }
            .padding(12)
            .background(.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 14))
        }
    }
}

/// Le mot hebreu du jour : une petite carte, rien de plus.
struct MotDuJourCarte: View {
    var body: some View {
        let m = MotHebreu.du()
        HStack(alignment: .center, spacing: 14) {
            VStack(alignment: .leading, spacing: 4) {
                Text("LE MOT DU JOUR").font(.caption2.weight(.heavy)).tracking(0.6).foregroundStyle(.secondary)
                Text(m.lecture).font(.headline).foregroundStyle(.white)
                Text(m.sens).font(.subheadline).foregroundStyle(.secondary)
            }
            Spacer(minLength: 8)
            Text(m.hebreu)
                .taille(30, .bold, relativeTo: .title)
                .foregroundStyle(.white)
                .environment(\.layoutDirection, .rightToLeft)
        }
        .padding(14)
        .background(.white.opacity(0.05), in: RoundedRectangle(cornerRadius: 14))
    }
}

/// « Reprendre » : une seule ligne discrete, la ou on s'est arrete.
struct Reprendre: View {
    let video: Video
    let position: Double

    var body: some View {
        NavigationLink(value: video) {
            HStack(spacing: 12) {
                Vignette(url: video.vignette, duree: "")
                    .frame(width: 96)
                    .clipShape(RoundedRectangle(cornerRadius: 8))
                    .overlay(alignment: .bottom) {
                        if video.duree > 0 {
                            GeometryReader { g in
                                Rectangle().fill(Color("Rouge"))
                                    .frame(width: g.size.width * min(1, position / Double(video.duree)), height: 3)
                            }
                            .frame(height: 3)
                        }
                    }
                VStack(alignment: .leading, spacing: 3) {
                    Text("REPRENDRE").font(.caption2.weight(.heavy)).tracking(0.6).foregroundStyle(.secondary)
                    Text(video.titre).font(.subheadline.weight(.semibold)).foregroundStyle(.white).lineLimit(2)
                        .multilineTextAlignment(.leading)
                }
                Spacer(minLength: 0)
                Image(systemName: "play.fill").font(.caption).foregroundStyle(.secondary)
            }
            .padding(8)
            .background(.white.opacity(0.05), in: RoundedRectangle(cornerRadius: 12))
        }
        .buttonStyle(.plain)
    }
}

/// Le cadre commun des deux tuiles : image 16:9 en haut, textes dessous.
private struct CadreTuile<Image_: View>: View {
    let couleurs: [Color]
    let etiquette: String
    let titre: String
    let sousTitre: String
    let enLecture: Bool
    let lire: () -> Void
    @ViewBuilder let image: () -> Image_

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            image()
                .aspectRatio(16 / 9, contentMode: .fit)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            HStack(spacing: 5) {
                Circle().fill(.white).frame(width: 7, height: 7)
                Text(etiquette).font(.caption2.weight(.heavy)).tracking(0.4)
            }
            HStack(alignment: .top, spacing: 6) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(titre).font(.headline).lineLimit(1)
                    Text(sousTitre).font(.caption).opacity(0.85).lineLimit(2)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
                Button(action: lire) {
                    Image(systemName: enLecture ? "pause.fill" : "play.fill")
                        .font(.system(size: 15, weight: .bold))
                        .foregroundStyle(couleurs[0])
                        .frame(width: 34, height: 34)
                        .background(.white, in: Circle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(enLecture ? "Pause" : "Écouter")
            }
        }
        .foregroundStyle(.white)
        .padding(8)
        .padding(.bottom, 4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            LinearGradient(colors: couleurs, startPoint: .top, endPoint: .bottom),
            in: RoundedRectangle(cornerRadius: 18, style: .continuous)
        )
    }
}

/// La TV joue sans le son dans la tuile ; l'icone de volume met le son.
struct TuileTV: View {
    @Binding var onglet: Onglet
    @EnvironmentObject private var contenu: Contenu
    @EnvironmentObject private var lecteur: LecteurAudio
    @State private var player: AVPlayer?
    @State private var sonActif = false
    @State private var horloge = Date()

    var body: some View {
        let p = contenu.antenne(horloge).enCours
        CadreTuile(
            couleurs: [Color(red: 0.62, green: 0.07, blue: 0.17), Color(red: 0.18, green: 0.03, blue: 0.09)],
            etiquette: "TV · À L'ANTENNE",
            titre: p?.emission ?? contenu.config.tv.nom,
            sousTitre: (p?.titre).flatMap { $0.isEmpty || $0 == p?.emission ? nil : $0 } ?? "La chaîne en continu",
            enLecture: false,
            lire: ouvrirLeDirect
        ) {
            ZStack {
                Color.black
                if let player {
                    CoucheVideo(player: player, remplir: true)
                } else {
                    Image("LogoLancement").resizable().scaledToFit().padding(20).opacity(0.5)
                }
            }
            .contentShape(Rectangle())
            .onTapGesture(perform: ouvrirLeDirect)
            .overlay(alignment: .bottomTrailing) {
                Button {
                    sonActif.toggle()
                    player?.isMuted = !sonActif
                    // Le son de la TV coupe la radio, et inversement.
                    if sonActif, lecteur.enLecture { lecteur.pause() }
                } label: {
                    Image(systemName: sonActif ? "speaker.wave.2.fill" : "speaker.slash.fill")
                        .font(.system(size: 13, weight: .bold))
                        .foregroundStyle(.white)
                        .frame(width: 30, height: 30)
                        .background(.black.opacity(0.55), in: Circle())
                }
                .accessibilityLabel(sonActif ? "Couper le son" : "Activer le son")
                .buttonStyle(.plain)
                .padding(6)
            }
        }
        .task(id: contenu.config.fluxTV?.absoluteString) {
            guard let url = contenu.config.fluxTV else { return }
            let pl = AVPlayer(url: url)
            pl.isMuted = true
            pl.preventsDisplaySleepDuringVideoPlayback = false
            player = pl
            pl.play()
        }
        .onAppear { player?.play() }
        .onDisappear { player?.pause(); coupe() }
        .onChange(of: lecteur.enLecture) { _, joue in if joue { coupe() } }
        .onReceive(Timer.publish(every: 30, on: .main, in: .common).autoconnect()) { horloge = $0 }
    }

    private func coupe() {
        sonActif = false
        player?.isMuted = true
    }

    private func ouvrirLeDirect() {
        coupe()
        UserDefaults.standard.set("tv", forKey: "direct")
        onglet = .radio
    }
}

/// La radio : la vignette de l'episode qui passe, et lecture sur place.
struct TuileRadio: View {
    @EnvironmentObject private var lecteur: LecteurAudio
    @EnvironmentObject private var contenu: Contenu
    private var actif: Bool { lecteur.source == .direct }

    var body: some View {
        let morceaux = lecteur.titreEnCours.components(separatedBy: " — ")
        let titre = morceaux.count > 1 ? morceaux[0] : contenu.config.radio.nom
        let sous = morceaux.count > 1 ? morceaux.dropFirst().joined(separator: " — ")
            : (lecteur.titreEnCours.isEmpty ? "L'info et les émissions, 24 h sur 24" : lecteur.titreEnCours)
        CadreTuile(
            couleurs: [Color(red: 0.17, green: 0.15, blue: 0.62), Color(red: 0.06, green: 0.04, blue: 0.22)],
            etiquette: "RADIO · À L'ANTENNE",
            titre: titre,
            sousTitre: sous,
            enLecture: actif && lecteur.enLecture,
            lire: { if actif { lecteur.basculer() } else { lecteur.ecouterDirect() } }
        ) {
            ZStack {
                Color(red: 0.06, green: 0.04, blue: 0.22)
                if let url = lecteur.vignetteEpisode {
                    AsyncImage(url: url) { phase in
                        if let image = phase.image {
                            image.resizable().scaledToFill()
                        } else {
                            Image("RadioPochette").resizable().scaledToFit().padding(8)
                        }
                    }
                } else {
                    Image("RadioPochette").resizable().scaledToFit().padding(8)
                }
            }
            .clipped()
            .contentShape(Rectangle())
            .onTapGesture { if actif { lecteur.basculer() } else { lecteur.ecouterDirect() } }
        }
    }
}

// MARK: - La TV en direct, en tete de l'accueil (ancienne version)

/// L'image du direct joue sans le son, comme une vitrine allumee. Un geste
/// et on passe a l'onglet Direct, avec le son.
struct TeleALaUne: View {
    @Binding var onglet: Onglet
    @EnvironmentObject private var contenu: Contenu
    @State private var player: AVPlayer?
    @State private var horloge = Date()

    var body: some View {
        let antenne = contenu.antenne(horloge)
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                Image("LogoLancement").resizable().scaledToFit().frame(height: 40)
                Spacer()
                Text(Formats.jourLong.string(from: horloge).capitalized)
                    .font(.caption.weight(.semibold)).foregroundStyle(.secondary)
            }
            .padding(.horizontal)

            Button { ouvrirLeDirect() } label: {
                ZStack {
                    LinearGradient(colors: [Color(red: 0.16, green: 0.08, blue: 0.5), .black],
                                   startPoint: .topLeading, endPoint: .bottomTrailing)
                    if let player {
                        CoucheVideo(player: player, remplir: true)
                    } else {
                        Image("LogoLancement").resizable().scaledToFit().frame(width: 180).opacity(0.5)
                    }
                    LinearGradient(colors: [.clear, .black.opacity(0.75)], startPoint: .center, endPoint: .bottom)
                }
                .aspectRatio(16 / 9, contentMode: .fit)
                .overlay(alignment: .topLeading) {
                    HStack(spacing: 5) {
                        Circle().fill(.white).frame(width: 7, height: 7)
                        Text("À L'ANTENNE").font(.caption.weight(.heavy))
                    }
                    .foregroundStyle(.white)
                    .padding(.horizontal, 10).padding(.vertical, 6)
                    .background(Color("Rouge"), in: Capsule())
                    .padding(12)
                }
                .overlay(alignment: .bottomLeading) {
                    HStack(alignment: .bottom) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Tandem TV").taille(26, .black, relativeTo: .title)
                            if let p = antenne.enCours {
                                Text(p.emission).font(.subheadline.weight(.semibold)).lineLimit(1)
                            }
                        }
                        Spacer()
                        Image(systemName: "speaker.wave.2.fill")
                            .font(.headline)
                            .padding(10).background(.ultraThinMaterial, in: Circle())
                    }
                    .foregroundStyle(.white)
                    .padding(14)
                }
                .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
                .shadow(color: Color(red: 0.4, green: 0.3, blue: 1).opacity(0.35), radius: 26, y: 10)
            }
            .buttonStyle(.plain)
            .padding(.horizontal)

            if antenne.enCours != nil || antenne.ensuite != nil {
                VStack(alignment: .leading, spacing: 10) {
                    if let p = antenne.enCours {
                        LigneAntenne(etiquette: "EN CE MOMENT", heure: p.heure, p: p, vive: true)
                    }
                    if let ensuite = antenne.ensuite {
                        LigneAntenne(etiquette: "ENSUITE", heure: ensuite.1.heure, p: ensuite.1, vive: false)
                    }
                }
                .padding(14)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 16))
                .padding(.horizontal)
            }
        }
        .padding(.top, 8)
        .task(id: contenu.config.fluxTV?.absoluteString) {
            guard let url = contenu.config.fluxTV else { return }
            let p = AVPlayer(url: url)
            p.isMuted = true
            p.preventsDisplaySleepDuringVideoPlayback = false
            player = p
            p.play()
        }
        .onAppear { player?.play() }
        .onDisappear { player?.pause() }
        .onReceive(Timer.publish(every: 30, on: .main, in: .common).autoconnect()) { horloge = $0 }
    }

    private func ouvrirLeDirect() {
        UserDefaults.standard.set("tv", forKey: "direct")
        onglet = .radio
    }
}

struct LigneAntenne: View {
    let etiquette: String
    let heure: String
    let p: JourGrille.Programme
    let vive: Bool

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Text(heure).font(.subheadline.monospacedDigit().bold())
                .foregroundStyle(vive ? Color("Rouge") : .secondary)
                .frame(width: 48, alignment: .leading)
            VStack(alignment: .leading, spacing: 2) {
                Text(etiquette).font(.caption2.weight(.heavy)).tracking(0.8)
                    .foregroundStyle(vive ? Color("Rouge") : .secondary)
                Text(p.emission).font(.subheadline.bold()).foregroundStyle(.white).lineLimit(1)
                if !p.titre.isEmpty && p.titre != p.emission {
                    Text(p.titre).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                }
            }
        }
    }
}

struct CarteMedia: View {
    let reference: ReferenceMedia

    var body: some View {
        NavigationLink { MediaFicheEcran(reference: reference) } label: {
            VStack(alignment: .leading, spacing: 8) {
                Text("\(reference.drapeau) \(reference.media.uppercased())").font(.caption.weight(.heavy))
                    .foregroundStyle(Color("Rouge")).lineLimit(1)
                Text(reference.titre).font(.subheadline.weight(.semibold)).foregroundStyle(.white)
                    .lineLimit(4).multilineTextAlignment(.leading)
                Spacer(minLength: 0)
                if let d = reference.date {
                    Text(Formats.court.string(from: d)).font(.caption2).foregroundStyle(.secondary)
                }
            }
            .padding(14)
            .frame(width: 230, height: 150, alignment: .topLeading)
            .background(.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 16))
        }
        .buttonStyle(.plain)
    }
}

struct FlashOuvert: Identifiable {
    let index: Int
    var id: Int { index }
}

// MARK: - La video a la une, plein ecran

struct ALaUne: View {
    let video: Video
    @Binding var onglet: Onglet
    @EnvironmentObject private var lecteur: LecteurAudio

    var body: some View {
        // La taille est fixee par un cadre vide : l'image (plus large que
        // l'ecran) est posee PAR-DESSUS et ne peut donc pas l'elargir.
        // Le fond : la vignette agrandie et floutee remplit l'ecran vertical.
        // Devant : la vignette ENTIERE, en 16/9, comme elle a ete dessinee.
        Color.clear
            .frame(maxWidth: .infinity)
            .frame(height: 600)
            .overlay {
                ImageAvecSecours(principale: imageHD, secours: video.vignette)
                    .blur(radius: 36)
                    .opacity(0.6)
            }
            .clipped()
            .overlay(alignment: .top) {
                ImageAvecSecours(principale: imageHD, secours: video.vignette)
                    .aspectRatio(16 / 9, contentMode: .fit)
                    .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                    .shadow(color: .black.opacity(0.6), radius: 24, y: 12)
                    .padding(.horizontal, 16)
                    .padding(.top, 118)
            }
            .overlay {
                LinearGradient(
                    stops: [
                        .init(color: .black.opacity(0.35), location: 0),
                        .init(color: .clear, location: 0.2),
                        .init(color: .clear, location: 0.5),
                        .init(color: Color("Nuit").opacity(0.9), location: 0.72),
                        .init(color: Color("Nuit"), location: 1),
                    ],
                    startPoint: .top, endPoint: .bottom
                )
                .allowsHitTesting(false)
            }
            .overlay(alignment: .bottomLeading) { textes }
            .overlay(alignment: .topLeading) {
                Image("LogoLancement").resizable().scaledToFit()
                    .frame(height: 44)
                    .shadow(color: .black.opacity(0.5), radius: 6)
                    .padding(.leading, 16)
                    .padding(.top, 58)
            }
    }

    private var imageHD: URL? { URL(string: "https://i.ytimg.com/vi/\(video.id)/maxresdefault.jpg") }

    private var textes: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("À LA UNE · \(video.emission.uppercased())")
                .font(.caption.weight(.heavy)).tracking(1.2)
                .foregroundStyle(Color("Rouge"))
                .lineLimit(1)
            Text(video.titre)
                .taille(26, .black, relativeTo: .title)
                .foregroundStyle(.white)
                .lineLimit(3)
                .minimumScaleFactor(0.8)
                .fixedSize(horizontal: false, vertical: true)
                .shadow(radius: 8)
            HStack(spacing: 10) {
                NavigationLink(value: video) {
                    Label("Regarder", systemImage: "play.fill")
                        .font(.headline)
                        .foregroundStyle(.black)
                        .padding(.horizontal, 20).padding(.vertical, 12)
                        .background(.white, in: Capsule())
                }
                Button {
                    UserDefaults.standard.set("tv", forKey: "direct")
                    onglet = .radio
                } label: {
                    Label("TV", systemImage: "tv")
                        .font(.headline).foregroundStyle(.white)
                        .padding(.horizontal, 16).padding(.vertical, 12)
                        .background(.ultraThinMaterial, in: Capsule())
                }
                Button {
                    lecteur.ecouterDirect()
                } label: {
                    Label("Radio", systemImage: "dot.radiowaves.left.and.right")
                        .font(.headline).foregroundStyle(.white)
                        .padding(.horizontal, 16).padding(.vertical, 12)
                        .background(.ultraThinMaterial, in: Capsule())
                }
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 20)
        .padding(.bottom, 8)
    }
}

/// Une image, et une autre si la premiere n'existe pas (toutes les videos
/// YouTube n'ont pas de vignette haute definition).
struct ImageAvecSecours: View {
    let principale: URL?
    let secours: URL?

    var body: some View {
        AsyncImage(url: principale) { phase in
            switch phase {
            case .success(let image): image.resizable().scaledToFill()
            case .failure:
                AsyncImage(url: secours) { p in
                    if let image = p.image { image.resizable().scaledToFill() } else { Color("Nuit") }
                }
            default: Color("Nuit")
            }
        }
    }
}

// MARK: - Les Flash en bulles, comme des stories

struct BulleFlashs: View {
    let editions: [EditionFlash]
    let ouvrir: (Int) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Flash Info").font(.title3.bold()).foregroundStyle(.white).padding(.horizontal)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 16) {
                    ForEach(Array(editions.enumerated()), id: \.element.id) { i, f in
                        Button { ouvrir(i) } label: {
                            VStack(spacing: 6) {
                                ZStack {
                                    Circle()
                                        .strokeBorder(
                                            AngularGradient(colors: [Color("Rouge"), .orange, Color("Rouge"), .purple, Color("Rouge")],
                                                            center: .center),
                                            lineWidth: i == 0 ? 3.5 : 2)
                                        .opacity(i == 0 ? 1 : 0.55)
                                    Circle().fill(LinearGradient(colors: [Color(red: 0.16, green: 0.08, blue: 0.5), Color(red: 0.09, green: 0, blue: 0.3)],
                                                                 startPoint: .top, endPoint: .bottom)).padding(6)
                                    Image(systemName: IconeMoment.de(f.moment))
                                        .font(.system(size: 26, weight: .semibold))
                                        .foregroundStyle(.white)
                                }
                                .frame(width: 74, height: 74)
                                Text(f.moment.capitalized.isEmpty ? "Flash" : f.moment.capitalized)
                                    .font(.caption.bold()).foregroundStyle(.white)
                                Text(f.date.map { Formats.jourCourt.string(from: $0) } ?? "")
                                    .font(.caption2).foregroundStyle(.secondary)
                            }
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal)
            }
        }
    }
}

enum IconeMoment {
    static func de(_ moment: String) -> String {
        switch moment {
        case "matin": return "sunrise.fill"
        case "midi": return "sun.max.fill"
        case "soir": return "moon.stars.fill"
        default: return "bolt.fill"
        }
    }
}

// MARK: - La television

struct CarteTV: View {
    @Binding var onglet: Onglet

    var body: some View {
        Button {
            UserDefaults.standard.set("tv", forKey: "direct")
            onglet = .radio
        } label: {
            HStack(spacing: 14) {
                Image(systemName: "tv.fill")
                    .font(.system(size: 28, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: 64, height: 64)
                    .background(Color("Rouge").gradient, in: RoundedRectangle(cornerRadius: 12))
                VStack(alignment: .leading, spacing: 3) {
                    EnDirectPastille()
                    Text("Tandem TV").font(.headline)
                    Text("La chaîne TV, 24 h sur 24")
                        .font(.caption).opacity(0.8).lineLimit(1)
                }
                Spacer()
                Image(systemName: "play.circle.fill").font(.system(size: 42))
            }
            .foregroundStyle(.white)
            .padding(14)
            .background(
                LinearGradient(colors: [Color(red: 0.45, green: 0.04, blue: 0.14), Color(red: 0.2, green: 0.02, blue: 0.2)],
                               startPoint: .topLeading, endPoint: .bottomTrailing),
                in: RoundedRectangle(cornerRadius: 20)
            )
        }
        .buttonStyle(.plain)
    }
}

// MARK: - La radio

struct CarteRadio: View {
    @EnvironmentObject private var lecteur: LecteurAudio
    private var actif: Bool { lecteur.source == .direct }

    var body: some View {
        Button {
            if actif { lecteur.basculer() } else { lecteur.ecouterDirect() }
        } label: {
            HStack(spacing: 14) {
                Image("RadioPochette").resizable().scaledToFit()
                    .frame(width: 64, height: 64)
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                VStack(alignment: .leading, spacing: 3) {
                    EnDirectPastille()
                    Text("Tandem Radio").font(.headline)
                    Text(actif && !lecteur.titreEnCours.isEmpty ? lecteur.titreEnCours : "L'info et les émissions, 24 h sur 24")
                        .font(.caption).opacity(0.8).lineLimit(1)
                }
                Spacer()
                Image(systemName: actif && lecteur.enLecture ? "pause.circle.fill" : "play.circle.fill")
                    .font(.system(size: 42))
            }
            .foregroundStyle(.white)
            .padding(14)
            .background(
                LinearGradient(colors: [Color(red: 0.09, green: 0, blue: 0.35), Color(red: 0.25, green: 0.16, blue: 0.62)],
                               startPoint: .topLeading, endPoint: .bottomTrailing),
                in: RoundedRectangle(cornerRadius: 20)
            )
        }
        .buttonStyle(.plain)
    }
}

/// Le titre de la section du direct : « EN DIRECT » en rouge, bien visible,
/// avec un point qui bat (Michael, 18/12).
struct TitreEnDirect: View {
    @State private var bat = false

    var body: some View {
        HStack(spacing: 10) {
            HStack(spacing: 7) {
                Circle().fill(.white).frame(width: 9, height: 9)
                    .opacity(bat ? 0.35 : 1)
                Text("À L'ANTENNE").font(.headline.weight(.heavy)).tracking(0.8)
            }
            .foregroundStyle(.white)
            .padding(.horizontal, 12).padding(.vertical, 6)
            .background(Color("Rouge").gradient, in: Capsule())
            Text("maintenant").font(.subheadline.weight(.semibold)).foregroundStyle(.secondary)
        }
        .onAppear {
            withAnimation(.easeInOut(duration: 0.9).repeatForever(autoreverses: true)) { bat = true }
        }
    }
}

struct EnDirectPastille: View {
    var body: some View {
        HStack(spacing: 4) {
            Circle().fill(Color("Rouge")).frame(width: 7, height: 7)
            Text("À L'ANTENNE").font(.caption2.weight(.heavy))
        }
    }
}

struct CarteFlash: View {
    let flash: EditionFlash

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Label("FLASH INFO", systemImage: "bolt.fill").font(.caption.bold()).foregroundStyle(Color("Rouge"))
            ForEach(flash.titres.prefix(4), id: \.self) { t in
                Text(t).font(.subheadline)
            }
        }
        .padding()
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 16))
    }
}


/// Une rubrique en vignette, pour la rangee « À découvrir » de l'accueil.
struct CarteRubrique: View {
    let titre: String
    let detail: String
    let icone: String
    let teinte: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Image(systemName: icone).font(.system(size: 24, weight: .semibold)).foregroundStyle(.white)
                .frame(width: 44, height: 44)
                .background(teinte.gradient, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            Spacer(minLength: 4)
            Text(titre).font(.subheadline.weight(.bold)).foregroundStyle(.white)
                .lineLimit(2).multilineTextAlignment(.leading)
            Text(detail).font(.caption).foregroundStyle(.white.opacity(0.65)).lineLimit(1)
        }
        .padding(12)
        .frame(width: 150, height: 140, alignment: .topLeading)
        .background(
            LinearGradient(colors: [teinte.opacity(0.28), Color.white.opacity(0.04)], startPoint: .topLeading, endPoint: .bottomTrailing),
            in: RoundedRectangle(cornerRadius: 16, style: .continuous)
        )
        .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(.white.opacity(0.08)))
    }
}
