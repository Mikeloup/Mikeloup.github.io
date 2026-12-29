import SwiftUI

/// Pages de l'app qu'on ouvre par leur nom (captures, liens internes).
enum PageApp: String, Hashable { case revue, confidentialite, mentions = "mentions-legales", invites }

struct DestinationPage: View {
    let page: PageApp
    var body: some View {
        switch page {
        case .revue: RevueEcran()
        case .invites: InvitesEcran()
        default: PageTexteEcran(page: page)
        }
    }
}

/// La revue de presse, en ecran natif (Michael, 19/12).
struct RevueEcran: View {
    @EnvironmentObject private var contenu: Contenu
    @State private var revue: RevueDePresse?
    @State private var echec = false
    @State private var page: LienWeb?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                if let r = revue {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("REVUE DE PRESSE").font(.caption.weight(.heavy)).tracking(1).foregroundStyle(Color("Rouge"))
                        Text(r.titre.replacingOccurrences(of: "Revue de presse ", with: "").datesEnToutesLettres.capitalisePremiere)
                            .font(Police.titre(26, relativeTo: .title)).foregroundStyle(.white)
                        Text("Les principales actualités israéliennes en français, recoupées entre plusieurs médias.")
                            .font(.subheadline).foregroundStyle(.secondary)
                    }
                    // Pas de cartes « À lire aussi » / « En vidéo » : elles menent au
                    // site Israel Media, pas encore en ligne (Michael, 19/12).
                    ForEach(r.rubriques.filter { !$0.sujets.isEmpty }) { rub in rubrique(rub) }
                    if !r.sources.isEmpty {
                        VStack(alignment: .leading, spacing: 6) {
                            Text("SOURCES CONSULTÉES").font(.caption.weight(.heavy)).tracking(1).foregroundStyle(.secondary)
                            Text(r.sources).font(.footnote).foregroundStyle(.white.opacity(0.7))
                        }
                        .padding(.top, 6)
                    }
                } else if echec {
                    EtatVide(texte: "La revue de presse n'est pas disponible pour le moment.")
                        .frame(maxWidth: .infinity).padding(.top, 60)
                } else {
                    ProgressView().tint(.white).frame(maxWidth: .infinity).padding(.top, 60)
                }
            }
            .padding()
        }
        .background(Color("Nuit"))
        .navigationTitle("Revue de presse")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await charger() }
        .sheet(item: $page) { PageWeb(url: $0.url).ignoresSafeArea() }
        .task { if revue == nil { await charger() } }
    }

    private func charger() async {
        if let r = await RevueDePresse.charger(contenu.config.liens.revueDePresse) { revue = r; echec = false }
        else if revue == nil { echec = true }
    }

    @ViewBuilder private func rubrique(_ rub: RevueDePresse.Rubrique) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                Rectangle().fill(Color("Rouge")).frame(width: 4, height: 20)
                Text(rub.nom.uppercased()).font(.headline.weight(.heavy)).foregroundStyle(.white)
            }
            .padding(.top, 8)
            ForEach(rub.sujets) { s in
                VStack(alignment: .leading, spacing: 10) {
                    Text(s.titre).font(Police.titre(20, relativeTo: .title3)).foregroundStyle(.white)
                    ForEach(Array(s.paragraphes.enumerated()), id: \.offset) { _, p in
                        Text(p).font(.body).foregroundStyle(.white.opacity(0.9)).lineSpacing(3)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .padding(16)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
            if !rub.cartes.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(alignment: .top, spacing: 12) {
                        ForEach(rub.cartes) { c in
                            Button { if let u = c.lien { page = LienWeb(url: u) } } label: { carte(c) }
                                .buttonStyle(.plain)
                        }
                    }
                }
            }
        }
    }

    private func carte(_ c: RevueDePresse.Carte) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Color("Marine")
                .frame(width: 240, height: 135)
                .overlay { if let u = c.image { AsyncImage(url: u) { $0.resizable().scaledToFill() } placeholder: { Color("Marine") } } }
                .clipped()
            VStack(alignment: .leading, spacing: 4) {
                Text(c.source.uppercased()).font(.caption2.weight(.heavy)).foregroundStyle(Color.tandemCiel)
                Text(c.titre).font(.subheadline.weight(.semibold)).foregroundStyle(.white).lineLimit(3)
                    .multilineTextAlignment(.leading)
                if !c.date.isEmpty { Text(c.date).font(.caption2).foregroundStyle(.secondary) }
            }
            .padding(.horizontal, 10).padding(.bottom, 10)
        }
        .frame(width: 240, alignment: .leading)
        .background(Color.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
    }
}

/// Confidentialite et mentions legales : le texte du site, mis en page dans l'app.
struct PageTexteEcran: View {
    @EnvironmentObject private var contenu: Contenu
    let page: PageApp
    @State private var titre = ""
    @State private var blocs: [BlocSujet] = []
    @State private var lien: LienWeb?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Text(titre).font(Police.titre(28, relativeTo: .title)).foregroundStyle(.white)
                if blocs.isEmpty { ProgressView().tint(.white).frame(maxWidth: .infinity).padding(.top, 30) }
                ForEach(blocs) { bloc in
                    switch bloc.genre {
                    case .intertitre:
                        Text(bloc.texte).font(Police.titre(21)).foregroundStyle(.white).padding(.top, 10)
                    case .sousTitre:
                        Text(bloc.texte).font(.headline).foregroundStyle(Color.tandemCiel)
                    case .separateur:
                        Rectangle().fill(Color("Rouge")).frame(width: 40, height: 3).padding(.vertical, 6)
                    case .puce:
                        HStack(alignment: .firstTextBaseline, spacing: 8) {
                            Circle().fill(Color.tandemCiel).frame(width: 5, height: 5).offset(y: -3)
                            Text(BlocSujet.enrichi(bloc.texte)).font(.callout).foregroundStyle(.white.opacity(0.9)).tint(Color.tandemCiel)
                        }
                    case .citation, .paragraphe:
                        Text(BlocSujet.enrichi(bloc.texte)).font(.callout).foregroundStyle(.white.opacity(0.9))
                            .tint(Color.tandemCiel).lineSpacing(2)
                    case .video:
                        EmptyView()
                    }
                }
            }
            .padding()
        }
        .background(Color("Nuit"))
        .navigationBarTitleDisplayMode(.inline)
        .environment(\.openURL, OpenURLAction { url in
            if url.scheme == nil, let complet = URL(string: url.path, relativeTo: Site.base)?.absoluteURL {
                lien = LienWeb(url: complet); return .handled
            }
            return .systemAction
        })
        .sheet(item: $lien) { PageWeb(url: $0.url).ignoresSafeArea() }
        .task {
            let p = await contenu.pageTexte(page.rawValue)
            titre = p.titre
            blocs = BlocSujet.lire(p.texte)
        }
    }
}

extension String {
    var capitalisePremiere: String { prefix(1).uppercased() + dropFirst() }
}

extension String {
    /// « 20/12/2026 » -> « dimanche 20 décembre », comme le reste de l'app (audit du 20/12).
    var datesEnToutesLettres: String {
        guard let re = try? NSRegularExpression(pattern: #"\b(\d{1,2})/(\d{1,2})/(\d{4})\b"#) else { return self }
        var t = self
        let lecture = DateFormatter()
        lecture.locale = Locale(identifier: "en_US_POSIX")
        lecture.dateFormat = "d/M/yyyy"
        let ecriture = DateFormatter()
        ecriture.locale = Locale(identifier: "fr_FR")
        ecriture.dateFormat = "EEEE d MMMM"
        for m in re.matches(in: self, range: NSRange(startIndex..., in: self)).reversed() {
            guard let r = Range(m.range, in: t), let d = lecture.date(from: String(t[r])) else { continue }
            t.replaceSubrange(r, with: ecriture.string(from: d))
        }
        return t
    }
}
