import SwiftUI

/// « Qui sommes-nous », « Contact » et « Partenaires » du site, reunis en une
/// page de l'app (Michael, 19/12). Volontairement sans don ni sponsoring :
/// Apple refuse les dons dans une app publiee au nom d'un particulier.
struct AProposEcran: View {
    @EnvironmentObject private var contenu: Contenu

    private var mail: String { contenu.config.liens.contact.isEmpty ? "contact@tandemtv.org" : contenu.config.liens.contact }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 26) {
                VStack(spacing: 14) {
                    Image("LogoLancement").resizable().scaledToFit().frame(height: 90)
                    Text("Israël et le monde juif : interviews, infos et analyses, à la télé, à la radio et en vidéo.")
                        .font(Police.titre(19).italic()).foregroundStyle(.white)
                        .multilineTextAlignment(.center)
                }
                .frame(maxWidth: .infinity)

                Section_(titre: "La chaîne") {
                    Paragraphe("**Tandem TV** est une chaîne de télévision francophone basée en Israël, diffusée sur le **canal 14 du bouquet Annatel TV**, sur Internet, et désormais sur **Tandem Radio**.")
                    Paragraphe("Notre travail tient en une idée simple : donner le temps à la parole. Là où l'actualité sur Israël et le Proche-Orient se traite ailleurs en séquences de quelques minutes, Tandem TV fait le pari de l'entretien long, mené jusqu'au bout, et de l'analyse qui accepte la complexité.")
                }

                Section_(titre: "Notre ligne éditoriale") {
                    Paragraphe("Nous couvrons l'actualité d'Israël, du monde juif et de la scène internationale à travers des **interviews exclusives** et des **analyses approfondies** : politique, société, justice, médias, histoire, spiritualité et culture.")
                    Paragraphe("Nous recevons des voix qui ne pensent pas la même chose. Les propos de nos invités n'engagent qu'eux : notre rôle est de leur donner un cadre pour s'expliquer vraiment, et au spectateur les moyens de se faire son opinion.")
                }

                Section_(titre: "L'équipe") {
                    Paragraphe("**Michael Wolf** dirige la publication. Chaque émission est portée par un journaliste ou un intervieweur qui lui donne son ton.")
                    NavigationLink { InvitesEcran() } label: {
                        Label("Les visages de Tandem", systemImage: "person.3.fill")
                            .font(.subheadline.weight(.semibold)).foregroundStyle(Color.tandemCiel)
                    }
                }

                Section_(titre: "Nous écrire") {
                    Paragraphe("Question, proposition de sujet, demande d'interview ou signalement d'erreur : nous répondons généralement sous 48 heures ouvrées.")
                    BoutonMail(titre: "Écrire à la rédaction", icone: "envelope.fill", adresse: mail, objet: "")
                    BoutonMail(titre: "Proposer un invité ou un sujet", icone: "person.badge.plus", adresse: mail, objet: "Proposition d'invité ou de sujet")
                    BoutonMail(titre: "Partenariat média", icone: "link", adresse: mail, objet: "Partenariat")
                }

                if !contenu.mediasAmis.isEmpty {
                    Section_(titre: "Nos partenaires") {
                        Paragraphe("Tandem TV n'avance pas seule. Voici les médias avec lesquels la chaîne collabore.")
                        ForEach(contenu.mediasAmis) { CarteMediaAmi(media: $0) }
                    }
                }

                Section_(titre: "Droits et rediffusion") {
                    Paragraphe("Les vidéos de Tandem TV sont sa propriété. Toute reprise, même partielle, demande un accord écrit préalable.")
                }
            }
            .padding()
        }
        .background(Color("Nuit"))
        .navigationTitle("Qui sommes-nous")
        .navigationBarTitleDisplayMode(.inline)
        .task { await contenu.chargerMediasAmis() }
    }
}

private struct Section_<C: View>: View {
    let titre: String
    @ViewBuilder let contenu: () -> C
    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                Rectangle().fill(Color("Rouge")).frame(width: 3, height: 18)
                Text(titre).font(Police.titre(21)).foregroundStyle(.white)
            }
            contenu()
        }
    }
}

private struct Paragraphe: View {
    let texte: String
    init(_ t: String) { texte = t }
    var body: some View {
        Text(BlocSujet.enrichi(texte)).font(.body).foregroundStyle(.white.opacity(0.9)).lineSpacing(3)
    }
}

private struct BoutonMail: View {
    let titre: String
    let icone: String
    let adresse: String
    let objet: String

    var body: some View {
        let sujet = objet.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""
        if let url = URL(string: "mailto:\(adresse)\(sujet.isEmpty ? "" : "?subject=\(sujet)")") {
            Link(destination: url) {
                HStack {
                    Image(systemName: icone).frame(width: 24)
                    Text(titre).font(.subheadline.weight(.semibold))
                    Spacer()
                    Image(systemName: "chevron.right").font(.caption.weight(.bold)).opacity(0.5)
                }
                .foregroundStyle(.white)
                .padding(14)
                .background(Color.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            }
        }
    }
}

private struct CarteMediaAmi: View {
    let media: MediaAmi

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 12) {
                AsyncImage(url: Site.url(media.logo)) { $0.resizable().scaledToFit() } placeholder: { Color("Marine") }
                    .frame(width: 56, height: 56)
                    .background(.white, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Text(media.nom).font(.headline).foregroundStyle(.white)
                    if !media.baseline.isEmpty {
                        Text(media.baseline).font(.caption).foregroundStyle(Color.tandemCiel)
                    }
                }
            }
            if let v = Site.url(media.visuel) {
                AsyncImage(url: v) { $0.resizable().scaledToFit() } placeholder: { Color("Marine").frame(height: 120) }
                    .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            }
            Text(media.description).font(.subheadline).foregroundStyle(.white.opacity(0.85))
            ForEach(media.liens, id: \.self) { l in
                if let u = URL(string: l.url) {
                    Link(destination: u) {
                        Label(l.libelle, systemImage: "arrow.up.right.square")
                            .font(.subheadline.weight(.semibold)).foregroundStyle(Color.tandemCiel)
                    }
                }
            }
        }
        .padding(14)
        .background(Color.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }
}
