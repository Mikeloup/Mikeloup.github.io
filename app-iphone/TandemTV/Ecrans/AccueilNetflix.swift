import SwiftUI
import AVFoundation
import Combine

// L'accueil facon Netflix, aux couleurs et a la typographie de Tandem TV
// (Michael, 18/12) : les titres dans la police du site (Iowan Old Style),
// le bleu nuit, le rouge et le bleu Tandem.

enum Police {
    /// La police des titres du site tandemtv.net.
    static func titre(_ taille: CGFloat, relativeTo style: Font.TextStyle = .title3) -> Font {
        .custom("IowanOldStyle-Bold", size: taille, relativeTo: style)
    }
    /// Proche du logo TANDEM : sans empattement, tres gras (Poppins ExtraBold).
    static func logo(_ taille: CGFloat, relativeTo style: Font.TextStyle = .title) -> Font {
        .custom("Poppins-ExtraBold", size: taille, relativeTo: style)
    }
}

/// Texte a taille choisie qui suit quand meme la taille de caracteres
/// reglee sur l'iPhone (Michael, 25/12 : auditeurs ages).
struct TailleVariable: ViewModifier {
    @ScaledMetric private var taille: CGFloat
    let poids: Font.Weight
    init(_ taille: CGFloat, _ poids: Font.Weight, _ style: Font.TextStyle) {
        _taille = ScaledMetric(wrappedValue: taille, relativeTo: style)
        self.poids = poids
    }
    func body(content: Content) -> some View { content.font(.system(size: taille, weight: poids)) }
}

extension View {
    func taille(_ t: CGFloat, _ poids: Font.Weight = .regular, relativeTo style: Font.TextStyle = .body) -> some View {
        modifier(TailleVariable(t, poids, style))
    }
}

extension Color {
    static let tandemCiel = Color(red: 0x68 / 255, green: 0xA0 / 255, blue: 0xF8 / 255)
    static let tandemBleu = Color(red: 0x2B / 255, green: 0x2A / 255, blue: 0xB8 / 255)
}

// MARK: - Rangee titree, police Tandem

struct RangeeTandem<C: View>: View {
    let titre: String
    var action: (() -> Void)? = nil
    /// Page complete de la rangee (ex. l'emission), ouverte par « Voir tout ».
    var lien: AnyView? = nil
    @ViewBuilder let contenu: () -> C

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                Text(titre).font(Police.titre(21)).foregroundStyle(.white)
                    .lineLimit(1)
                Spacer(minLength: 8)
                // « Voir tout › » a cote du titre (beta-testeurs, 20/12 : on ne
                // voyait pas qu'on pouvait faire defiler).
                if let lien {
                    NavigationLink { lien } label: { voirTout }
                } else if let action {
                    Button(action: action) { voirTout }
                }
            }
            .padding(.horizontal)
            ScrollView(.horizontal, showsIndicators: false) {
                LazyHStack(alignment: .top, spacing: 10) { contenu() }
                    .padding(.horizontal)
            }
        }
    }

    private var voirTout: some View {
        HStack(spacing: 2) {
            Text("Voir tout")
            Image(systemName: "chevron.right").font(.caption.weight(.bold))
        }
        .font(.subheadline.weight(.semibold))
        .foregroundStyle(Color.tandemCiel)
    }
}

/// Largeur d'une vignette de rangee : deux entieres et le debut d'une
/// troisieme, comme chez Netflix, pour montrer qu'on peut faire defiler.
enum Rangees {
    static var largeur: CGFloat {
        let ecran = UIScreen.main.bounds.width
        return max(140, floor((ecran - 16 - 10 * 2 - 34) / 2))
    }
}

// MARK: - La TV en direct, en grand

struct HeroDirect: View {
    @Binding var onglet: Onglet
    @EnvironmentObject private var contenu: Contenu
    @EnvironmentObject private var lecteur: LecteurAudio
    @ObservedObject private var reseau = Reseau.shared
    @Environment(\.scenePhase) private var phase
    @State private var player: AVPlayer?
    @State private var reseauBloque = false
    @State private var sonActif = false
    @State private var horloge = Date()
    @State private var bat = false

    private static let hebraique: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .hebrew)
        f.locale = Locale(identifier: "fr_FR")
        f.dateFormat = "d MMMM y"
        return f
    }()

    var body: some View {
        let ant = contenu.antenne(horloge)
        // Entre deux emissions, la chaine passe des clips de partenaires : la
        // grille n'a alors pas d'emission « en cours » et les deux lignes
        // disparaissaient (Michael, 20/12). On annonce alors la suivante.
        let suivante = ant.enCours == nil ? ant.ensuite : nil
        let p = ant.enCours ?? suivante?.1
        // Avec la grille : l'emission en cours ; sans grille : la chaine.
        // Plus de « TANDEM TV » en double sous le titre (Michael, 19/12).
        // Choix de Michael (19/12) : TANDEM TV en grand, puis en petit,
        // sur deux lignes, le sujet puis le nom de l'emission.
        let titre = contenu.config.tv.nom.uppercased()
        let nomEmission: String = p?.emission ?? ""
        let avant: String = suivante.map { "À suivre à \(Formats.heure.string(from: $0.0)) · " } ?? ""
        // L'heure de fin a cote de l'emission en cours (Michael, 25/12).
        let fin: Date? = ant.enCours == nil ? nil : ant.fin
        let jusqua: String = fin.map { " · jusqu'à \(Formats.heureH.string(from: $0))" } ?? ""
        let emissionGrille: String = nomEmission.isEmpty ? "" : avant + nomEmission + jusqua
        // Pendant une annonce « À suivre », pas de sujet : il passait au-dessus
        // comme s'il etait a l'antenne (Myriam Spira a 7h34, Michael 26/12).
        let sujetGrille: String = suivante != nil ? "" : ((p?.titre).flatMap { $0.isEmpty || $0 == p?.emission ? nil : $0 } ?? "")
        // « -vitrine <id video> » : captures App Store seulement (Michael, 29/12 :
        // une grande interview Tandem a l'ecran, ni partenaire ni rediffusion).
        let vitrine = Vitrine.video(contenu)
        let sujet = vitrine?.titre ?? sujetGrille
        let emission = vitrine.map { $0.emission } ?? emissionGrille

        ZStack(alignment: .bottom) {
            Color.black
            if let player {
                // Recadree sur les visages, ou entiere sur fond flou (Michael, 20/12).
                HeroVideo(player: player)
                if reseauBloque {
                    Label("Ce réseau Wi-Fi bloque la TV. Essayez en 4G.", systemImage: "wifi.exclamationmark")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(.white.opacity(0.85))
                        .padding(.horizontal, 12).padding(.vertical, 7)
                        .background(.black.opacity(0.45), in: Capsule())
                        .frame(maxHeight: .infinity, alignment: .center)
                        .offset(y: -40)
                }
            } else {
                Image("LogoLancement").resizable().scaledToFit().frame(width: 200).opacity(0.4)
                    .frame(maxHeight: .infinity)
            }
            if let vitrine { Vitrine.image(vitrine, haut: 120) }
            LinearGradient(
                stops: [
                    // Haut et bas plus sombres (Michael, 25/12) : le bandeau de la
                    // chaine passait derriere le logo et la date, et ses sous-titres
                    // en fantome derriere les boutons (encore visible au build 33).
                    .init(color: .black.opacity(0.8), location: 0),
                    .init(color: .black.opacity(0.35), location: 0.14),
                    .init(color: .clear, location: 0.26),
                    .init(color: .clear, location: 0.4),
                    .init(color: Color("Nuit").opacity(0.9), location: 0.68),
                    .init(color: Color("Nuit"), location: 0.84),
                ],
                startPoint: .top, endPoint: .bottom
            )
            .allowsHitTesting(false)

            VStack(spacing: 8) {
                HStack(spacing: 6) {
                    Circle().fill(.white).frame(width: 8, height: 8).opacity(bat ? 0.3 : 1)
                    Text("À L'ANTENNE").font(.caption.weight(.heavy)).tracking(0.8)
                }
                .foregroundStyle(.white)
                .padding(.horizontal, 9).padding(.vertical, 4)
                .background(Color("Rouge"), in: RoundedRectangle(cornerRadius: 4))

                Text(titre)
                    .font(Police.logo(34, relativeTo: .largeTitle))
                    .foregroundStyle(.white)
                    .multilineTextAlignment(.center)
                    .lineLimit(2)
                    .minimumScaleFactor(0.7)
                    .shadow(color: .black.opacity(0.5), radius: 8)
                // Ou nous regarder (Michael, 25/12) : Annatel presque invisible dans l'app.
                Text("La chaîne francophone d'Israël · canal 14 Annatel")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.white.opacity(0.85))
                    .multilineTextAlignment(.center)
                    .lineLimit(2)
                    .minimumScaleFactor(0.85)
                    .shadow(color: .black.opacity(0.5), radius: 6)
                if !sujet.isEmpty {
                    Text(sujet)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.white)
                        .multilineTextAlignment(.center)
                        .lineLimit(2)
                }
                if !emission.isEmpty {
                    Text(emission)
                        .font(.footnote)
                        .foregroundStyle(.white.opacity(0.75))
                        .multilineTextAlignment(.center)
                        .lineLimit(1)
                }

                HStack(spacing: 10) {
                    Button(action: ouvrirLeDirect) {
                        Label("Regarder la TV", systemImage: "play.fill")
                            .font(.headline)
                            .frame(maxWidth: .infinity).padding(.vertical, 11)
                            .background(Color("Rouge"), in: RoundedRectangle(cornerRadius: 8))
                    }
                    Button {
                        coupe()
                        lecteur.ecouterDirect()
                        UserDefaults.standard.set("radio", forKey: "direct")
                        onglet = .radio
                    } label: {
                        Label("Écouter la radio", systemImage: "headphones")
                            .font(.headline)
                            .frame(maxWidth: .infinity).padding(.vertical, 11)
                            .background(Color.tandemBleu, in: RoundedRectangle(cornerRadius: 8))
                    }
                }
                .buttonStyle(.plain)
                .foregroundStyle(.white)
                .padding(.top, 6)
            }
            .padding(.horizontal, 28)
            .padding(.bottom, 14)
        }
        .frame(height: 560)
        .frame(maxWidth: .infinity)
        .clipped()
        .contentShape(Rectangle())
        .onTapGesture(perform: ouvrirLeDirect)
        .overlay(alignment: .top) { entete }
        .overlay(alignment: .trailing) {
            Button(action: basculerSon) {
                // Plus discret (20/12) : petit rond dans le coin, comme Netflix ;
                // la zone de toucher reste grande.
                Image(systemName: sonActif ? "speaker.wave.2.fill" : "speaker.slash.fill")
                    .font(.system(size: 11, weight: .bold))
                    .foregroundStyle(.white.opacity(0.9))
                    .frame(width: 28, height: 28)
                    .background(.black.opacity(0.3), in: Circle())
                    .overlay(Circle().strokeBorder(.white.opacity(0.7), lineWidth: 1))
                    .frame(width: 48, height: 48)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(sonActif ? "Couper le son" : "Activer le son")
            .padding(.trailing, 8)
            .offset(y: 55)
        }
        .task(id: "\(contenu.config.fluxTV?.absoluteString ?? "")|\(reseau.econome)") {
            // Mode donnees faibles : pas de video d'apercu (le bouton Regarder reste).
            guard let url = contenu.config.fluxTV, !reseau.econome else { player = nil; return }
            // En 4G, qualite limitee : l'apercu est muet et petit (audit du 20/12).
            @MainActor func element() -> AVPlayerItem {
                let it = AVPlayerItem(url: url)
                it.preferredPeakBitRate = reseau.debitApercu
                if reseau.cher { it.preferredMaximumResolution = CGSize(width: 960, height: 540) }
                return it
            }
            let pl = AVPlayer(playerItem: element())
            pl.isMuted = true
            pl.preventsDisplaySleepDuringVideoPlayback = false
            player = pl
            pl.play()
            // Le flux peut tomber quelques instants (Michael, 20/12 : ecran
            // noir alors qu'Annatel remarchait) : on se reconnecte tout seul.
            var bloque = 0
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 5_000_000_000)
                let echec = pl.currentItem?.status == .failed || pl.currentItem == nil
                let code = (pl.currentItem?.error as NSError?)?.code
                if echec { reseauBloque = code == -1102 || code == 403 }
                else if pl.timeControlStatus == .playing { reseauBloque = false }
                bloque = pl.timeControlStatus == .playing ? 0 : bloque + 1
                // Application en arriere-plan : on ne relance rien.
                guard phase == .active else { bloque = 0; continue }
                if echec || bloque >= 4 {
                    pl.replaceCurrentItem(with: element())
                    pl.play()
                    bloque = 0
                }
            }
        }
        .onAppear {
            player?.play()
            withAnimation(.easeInOut(duration: 0.9).repeatForever(autoreverses: true)) { bat = true }
        }
        .onDisappear { player?.pause(); coupe() }
        // iPhone verrouille ou autre app : la video d'apercu s'arrete.
        .onChange(of: phase) { _, p in
            if p == .active { player?.play() } else if !sonActif { player?.pause() }
        }
        .onChange(of: reseau.cher) { _, _ in player?.currentItem?.preferredPeakBitRate = reseau.debitApercu }
        .onChange(of: lecteur.enLecture) { _, joue in if joue { coupe() } }
        .horloge(toutes: 30) { horloge = $0 }
    }

    /// Le son de la TV. Sans session audio « lecture », l'iPhone en mode
    /// silencieux coupait le son : c'est pour ca que le bouton semblait mort.
    private func basculerSon() {
        sonActif.toggle()
        if sonActif {
            if lecteur.enLecture { lecteur.pause() }
            SessionAudio.activer(video: true)
            player?.isMuted = false
            player?.volume = 1
            player?.play()
        } else {
            player?.isMuted = true
        }
    }

    private var entete: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .center) {
                Image("LogoLancement").resizable().scaledToFit().frame(height: 46)
                    .shadow(color: .black.opacity(0.6), radius: 4)
                Spacer()
                VStack(alignment: .trailing, spacing: 1) {
                    Text(Formats.jourCourt.string(from: horloge).capitalized + " " + mois)
                        .font(.caption.weight(.semibold))
                    Text(Self.hebraique.string(from: horloge)).font(.caption2)
                }
                .foregroundStyle(.white.opacity(0.9))
                .shadow(color: .black.opacity(0.6), radius: 4)
            }
            HStack(spacing: 8) {
                Pastille("TV") { ouvrirLeDirect() }
                Pastille("Radio") { coupe(); lecteur.ecouterDirect() }
                Pastille("Vidéos") { onglet = .emissions }
                Pastille("Flash Info") { onglet = .flash }
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 58)
    }

    private var mois: String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "fr_FR")
        f.dateFormat = "MMM"
        return f.string(from: horloge)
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

private struct Pastille: View {
    let texte: String
    let action: () -> Void
    init(_ texte: String, action: @escaping () -> Void) { self.texte = texte; self.action = action }

    var body: some View {
        Button(action: action) {
            Text(texte).font(.footnote.weight(.semibold))
                .foregroundStyle(.white)
                .padding(.horizontal, 12).padding(.vertical, 6)
                // Plus sombres : lisibles meme sur une image claire (audit du 20/12).
                .background(.black.opacity(0.5), in: Capsule())
                .overlay(Capsule().strokeBorder(Color.tandemCiel.opacity(0.9), lineWidth: 1))
                .shadow(color: .black.opacity(0.4), radius: 3)
        }
        .buttonStyle(.plain)
    }
}

// MARK: - Chabbat, discret, sous la phrase

struct LigneChabbat: View {
    @State private var chabbat: Chabbat?
    @ObservedObject private var memoire = Memoire.shared

    var body: some View {
        Group {
            if let c = chabbat {
                Menu {
                    Picker("Ville", selection: $memoire.ville) {
                        ForEach(Ville.allCases) { v in Text(v.nom).tag(v) }
                    }
                    // Hebcal demande d'etre cite (licence CC BY 4.0).
                    Link("Horaires : Hebcal.com", destination: URL(string: "https://www.hebcal.com/")!)
                } label: {
                    HStack(spacing: 5) {
                        Image(systemName: "flame")
                        Text(ligne(c))
                        Image(systemName: "chevron.down").font(.system(size: 8, weight: .bold))
                    }
                    .font(.caption)
                    .foregroundStyle(.secondary)
                }
            }
        }
        .task(id: memoire.ville) { chabbat = await Chabbat.charger(memoire.ville) }
    }

    private func ligne(_ c: Chabbat) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "fr_FR")
        f.timeZone = TimeZone(identifier: memoire.ville.fuseau)
        f.dateFormat = "EEEE HH:mm"
        let paracha = c.paracha.isEmpty ? "Chabbat" : c.paracha
        return "\(paracha) · bougies \(f.string(from: c.bougies)) à \(memoire.ville.nom)"
    }
}

// MARK: - La radio en bandeau

struct BandeauRadio: View {
    /// Ouvre la page Tandem Radio (onglet Antenne) ; nil = lecture sur place.
    var ouvrirRadio: (() -> Void)? = nil
    @EnvironmentObject private var lecteur: LecteurAudio
    @EnvironmentObject private var contenu: Contenu
    @State private var maintenant = Date()
    private var actif: Bool { lecteur.source == .direct }

    private var prochainFlash: Date {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "Asia/Jerusalem") ?? .current
        let debut = cal.dateInterval(of: .hour, for: maintenant)?.start ?? maintenant
        return cal.date(byAdding: .hour, value: 1, to: debut) ?? maintenant
    }

    var body: some View {
        let morceaux = lecteur.titreEnCours.components(separatedBy: " — ")
        let titre = morceaux.count > 1 ? morceaux[0]
            : (lecteur.titreEnCours.isEmpty ? contenu.config.radio.nom : lecteur.titreEnCours)
        Button {
            // Michael, 19/12 : le play ouvre la page Tandem Radio et lance la radio.
            if !actif || !lecteur.enLecture { lecteur.ecouterDirect() }
            if let ouvrirRadio { ouvrirRadio() } else if actif { lecteur.basculer() }
        } label: {
            HStack(spacing: 12) {
                ZStack {
                    Color("Marine")
                    if let url = lecteur.vignetteEpisode {
                        // Image entiere (16:9 ou carree) sur un fond flou :
                        // plus de vignette coupee (Michael, 19/12).
                        AsyncImage(url: url) { phase in
                            if let image = phase.image {
                                // Le fond flou ne doit pas agrandir le cadre :
                                // tout est pose en surimpression d'un cadre fixe.
                                Color.clear
                                    .overlay { image.resizable().scaledToFill().blur(radius: 12).opacity(0.6) }
                                    .overlay { image.resizable().scaledToFit() }
                                    .clipped()
                            } else { Image("RadioPochette").resizable().scaledToFit() }
                        }
                    } else {
                        Image("RadioPochette").resizable().scaledToFit()
                    }
                }
                // L'image suit la hauteur du texte (Michael, 20/12 : titre complet).
                .frame(width: 112)
                .frame(minHeight: 84, maxHeight: .infinity)
                .clipped()

                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 5) {
                        // La radio est nouvelle : on la met en avant (Michael, 19/12).
                        Text("NOUVEAU")
                            .taille(9, .heavy, relativeTo: .caption2).tracking(0.5)
                            .padding(.horizontal, 5).padding(.vertical, 2)
                            .lineLimit(1).fixedSize()
                            .background(Color("Rouge"), in: RoundedRectangle(cornerRadius: 3))
                        Text("TANDEM RADIO").font(.caption2.weight(.heavy)).tracking(0.3)
                            .lineLimit(1).minimumScaleFactor(0.7)
                    }
                    .foregroundStyle(.white.opacity(0.95))
                    Text(titre).font(.subheadline.weight(.bold)).foregroundStyle(.white)
                        .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                    // « A suivre » du programmateur, sinon le prochain Flash.
                    Group {
                        if let s = lecteur.aSuivre {
                            Text("À suivre · \(Formats.heure.string(from: s.debut)) : \(s.emission)")
                        } else {
                            Text("\(Formats.heure.string(from: prochainFlash)) : Flash Info")
                        }
                    }
                    .font(.caption).foregroundStyle(.white.opacity(0.75))
                    .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                }
                .padding(.vertical, 8)
                Spacer(minLength: 4)
                Image(systemName: actif && lecteur.enLecture ? "pause.fill" : "play.fill")
                    .font(.system(size: 15, weight: .bold))
                    .foregroundStyle(Color("Marine"))
                    .frame(width: 40, height: 40)
                    .background(.white, in: Circle())
                    .padding(.trailing, 12)
            }
            .background(
                LinearGradient(colors: [Color("Marine"), Color.tandemBleu], startPoint: .leading, endPoint: .trailing),
                in: RoundedRectangle(cornerRadius: 12, style: .continuous)
            )
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
        .buttonStyle(.plain)
        .horloge(toutes: 30) { maintenant = $0 }
    }
}

// MARK: - Les cartes des rangees

struct CarteReprendre: View {
    let video: Video
    let position: Double

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Vignette(url: video.vignette)
                .overlay(alignment: .bottom) {
                    if video.duree > 0 {
                        GeometryReader { g in
                            ZStack(alignment: .leading) {
                                Rectangle().fill(.white.opacity(0.3))
                                Rectangle().fill(Color("Rouge"))
                                    .frame(width: g.size.width * min(1, position / Double(video.duree)))
                            }
                        }
                        .frame(height: 3)
                    }
                }
                .overlay {
                    Image(systemName: "play.fill").font(.title2).foregroundStyle(.white)
                        .padding(14).background(.black.opacity(0.45), in: Circle())
                }
                .clipShape(RoundedRectangle(cornerRadius: 8))
            Text(video.titre).font(.caption).foregroundStyle(.secondary).lineLimit(1)
        }
        .frame(width: 200, alignment: .leading)
    }
}

struct CarteFlashNetflix: View {
    let flash: EditionFlash
    let nouveau: Bool

    /// « Édition du midi », sans soleil ni lune : un Flash d'info doit se
    /// reconnaitre comme une info (Michael, 18/12).
    private var edition: String {
        switch flash.moment {
        case "matin": return "Édition du matin"
        case "midi": return "Édition de midi"
        case "soir": return "Édition du soir"
        default: return "Flash"
        }
    }

    private var detail: String {
        let jour = flash.date.map { Formats.jourCourt.string(from: $0).capitalized } ?? ""
        let min = flash.duree > 0 ? " · \(max(1, Int((Double(flash.duree) / 60).rounded()))) min" : ""
        return jour + min
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                Image(systemName: "bolt.fill").font(.system(size: 12, weight: .heavy))
                    .foregroundStyle(Color("Rouge"))
                Text("FLASH INFO").font(.caption.weight(.heavy)).tracking(1)
                    .foregroundStyle(.white)
                Spacer(minLength: 0)
                if nouveau {
                    Text("NOUVEAU").taille(9, .heavy, relativeTo: .caption2)
                        .padding(.horizontal, 5).padding(.vertical, 2)
                        .background(Color("Rouge"), in: RoundedRectangle(cornerRadius: 3))
                        .foregroundStyle(.white)
                }
            }
            // Le bouton lecture a cote du titre de l'edition : en bas, il
            // cachait un mot du premier sujet (Michael, 25/12).
            HStack(alignment: .center, spacing: 6) {
                Text(edition).font(Police.titre(18)).foregroundStyle(.white).lineLimit(1)
                Spacer(minLength: 0)
                Image(systemName: "play.circle.fill").font(.title2)
                    .foregroundStyle(.white.opacity(0.9))
            }
            Text(detail).font(.caption2.weight(.semibold)).foregroundStyle(.white.opacity(0.75))
            Spacer(minLength: 2)
            if let t = flash.titres.first {
                Text(t).font(.caption).foregroundStyle(.white.opacity(0.92))
                    .lineLimit(3).multilineTextAlignment(.leading)
            }
        }
        .padding(12)
        .frame(width: 230, height: 160, alignment: .topLeading)
        .background(
            // Bleu Tandem, le rouge en simple touche (Michael : pas de fond rouge).
            LinearGradient(colors: [Color.tandemBleu, Color("Marine")],
                           startPoint: .topLeading, endPoint: .bottomTrailing),
            in: RoundedRectangle(cornerRadius: 10, style: .continuous)
        )
        .overlay(alignment: .leading) {
            Rectangle().fill(Color("Rouge")).frame(width: 4)
                .clipShape(UnevenRoundedRectangle(topLeadingRadius: 10, bottomLeadingRadius: 10))
        }
        .overlay(
            RoundedRectangle(cornerRadius: 10, style: .continuous)
                .strokeBorder(nouveau ? Color.tandemCiel.opacity(0.8) : Color.white.opacity(0.08), lineWidth: nouveau ? 1.5 : 1)
        )
    }
}

/// Le titre de la rangee Top 10 : le logo Tandem TV en grand, puis « TOP 10 »
/// (Michael, 18/12 : le logo doit se voir, pas se cacher sous les chiffres).
struct TitreTop10: View {
    /// Les videos du Top 10, pour « Voir tout » (Michael, 20/12).
    var videos: [Video] = []
    var body: some View {
        // « Voir tout » sur la meme ligne que le titre, comme les autres
        // rangees (Michael, 25/12 : il etait decale, avec un vide dessous).
        // Sans la place, « du moment » s'efface.
        ViewThatFits(in: .horizontal) {
            ligne(duMoment: true)
            ligne(duMoment: false)
        }
        .padding(.horizontal)
    }

    private func ligne(duMoment: Bool) -> some View {
        HStack(alignment: .center, spacing: 10) {
            Image("LogoLancement").resizable().scaledToFit().frame(height: 40)
            Text("TOP 10").taille(26, .black, relativeTo: .title).tracking(1)
                .foregroundStyle(.white).lineLimit(1).fixedSize()
            if duMoment {
                Text("du moment").font(.subheadline.weight(.semibold)).foregroundStyle(Color.tandemCiel)
                    .lineLimit(1).fixedSize()
            }
            Spacer(minLength: 8)
            if !videos.isEmpty {
                NavigationLink { Top10Ecran(videos: videos) } label: {
                    HStack(spacing: 2) {
                        Text("Voir tout")
                        Image(systemName: "chevron.right").font(.caption.weight(.bold))
                    }
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(Color.tandemCiel)
                    .fixedSize()
                }
            }
        }
    }
}

/// Le Top 10 en liste, du 1er au 10e.
struct Top10Ecran: View {
    let videos: [Video]
    var body: some View {
        ScrollView {
            LazyVStack(spacing: 14) {
                ForEach(Array(videos.enumerated()), id: \.element.id) { i, v in
                    NavigationLink { VideoEcran(video: v) } label: {
                        HStack(alignment: .center, spacing: 12) {
                            Text("\(i + 1)").font(.system(size: 30, weight: .black))
                                .foregroundStyle(Color.tandemCiel)
                                .frame(width: 40)
                            LigneVideo(video: v)
                        }
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding()
        }
        .background(Color("Nuit"))
        .navigationTitle("Top 10 du moment")
        .navigationBarTitleDisplayMode(.inline)
    }
}

/// Un chiffre « en creux » facon Netflix : contour bleu ciel, interieur nuit.
private struct ChiffreCreux: View {
    let texte: String
    let taille: CGFloat

    var body: some View {
        let t = Text(texte).font(.system(size: taille, weight: .black))
        ZStack {
            ForEach(0..<8, id: \.self) { i in
                let a = Double(i) * .pi / 4
                t.foregroundStyle(Color.tandemCiel)
                    .offset(x: cos(a) * 2.5, y: sin(a) * 2.5)
            }
            t.foregroundStyle(Color("Nuit"))
        }
    }
}

struct CarteTop10: View {
    let rang: Int
    let video: Video

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .bottom, spacing: -12) {
                ChiffreCreux(texte: "\(rang)", taille: rang >= 10 ? 72 : 96)
                    .frame(width: rang >= 10 ? 88 : 60, alignment: .trailing)
                    .offset(y: 14)
                Vignette(url: video.vignette)
                    .frame(width: 160)
                    .clipShape(RoundedRectangle(cornerRadius: 8))
                    .overlay(alignment: .topTrailing) {
                        // Le macaron « TOP 10 », comme chez Netflix, aux couleurs Tandem.
                        VStack(spacing: -2) {
                            Text("TOP").font(.system(size: 8, weight: .heavy))
                            Text("10").font(.system(size: 13, weight: .black))
                        }
                        .foregroundStyle(.white)
                        .frame(width: 26, height: 30)
                        .background(Color("Rouge"), in: UnevenRoundedRectangle(bottomLeadingRadius: 4, topTrailingRadius: 8))
                    }
            }
            Text(video.titre).font(.caption.weight(.semibold)).foregroundStyle(.white)
                .lineLimit(2).multilineTextAlignment(.leading)
                .frame(width: 160, alignment: .leading)
                .padding(.leading, rang >= 10 ? 76 : 48)
        }
    }
}

struct CarteEmissionCarree: View {
    let emission: Emission

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            AsyncImage(url: Site.url(emission.image)) { phase in
                if let image = phase.image {
                    image.resizable().scaledToFill()
                } else {
                    ZStack {
                        LinearGradient(colors: [Color("Marine"), Color.tandemBleu], startPoint: .top, endPoint: .bottom)
                        Text(emission.titre).font(Police.titre(15)).foregroundStyle(.white)
                            .multilineTextAlignment(.center).padding(8)
                    }
                }
            }
            .frame(width: 112, height: 112)
            .clipShape(RoundedRectangle(cornerRadius: 8))
            Text(emission.titre).font(.caption).foregroundStyle(.secondary).lineLimit(2)
                .frame(width: 112, alignment: .leading)
        }
    }
}


// MARK: - La radio en voiture (Michael, 19/12 : inciter a l'ecouter via CarPlay)

struct CarteRadioVoiture: View {
    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: "car.fill")
                .font(.system(size: 22, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 48, height: 48)
                .background(Color.tandemBleu, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Text("NOUVEAU")
                        .taille(9, .heavy, relativeTo: .caption2).tracking(0.5)
                        .foregroundStyle(.white)
                        .padding(.horizontal, 5).padding(.vertical, 2)
                        .background(Color("Rouge"), in: RoundedRectangle(cornerRadius: 3))
                    Text("Tandem Radio dans votre voiture")
                        .font(.subheadline.weight(.bold)).foregroundStyle(.white)
                        .lineLimit(1).minimumScaleFactor(0.8)
                }
                Text("Branchez votre iPhone : Tandem TV apparaît sur l'écran CarPlay, avec la radio et le Flash Info.")
                    .font(.caption).foregroundStyle(.white.opacity(0.75))
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 0)
        }
        .padding(12)
        .background(Color.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(Color.tandemCiel.opacity(0.35), lineWidth: 1))
    }
}

/// Captures App Store : une video Tandem choisie a la place du direct
/// (« -vitrine <id> » au lancement ; jamais utilise autrement).
enum Vitrine {
    @MainActor static func video(_ contenu: Contenu) -> Video? {
        guard let id = UserDefaults.standard.string(forKey: "vitrine"), !id.isEmpty else { return nil }
        return contenu.videos.first { $0.id == id }
    }
    /// Image entiere (16:9) sur sa copie floue, comme le direct en plan large.
    static func image(_ v: Video, haut: CGFloat = 0) -> some View {
        let url = URL(string: "https://i.ytimg.com/vi/\(v.id)/maxresdefault.jpg")
        return GeometryReader { g in
            ZStack(alignment: .top) {
                AsyncImage(url: url) { i in i.resizable().scaledToFill().blur(radius: 30).opacity(0.7) } placeholder: { Color.black }
                    .frame(width: g.size.width, height: g.size.height).clipped()
                AsyncImage(url: url) { i in i.resizable().scaledToFit() } placeholder: { Color.clear }
                    .frame(width: g.size.width)
                    .padding(.top, haut)
            }
            .frame(width: g.size.width, height: g.size.height)
        }
    }
}
