import SwiftUI
import UIKit

/// Le sondage de la semaine (accueil). La question vient du site
/// (/app/sondage.json), les votes du Worker « tandem-sondage ».
struct Sondage: Decodable, Equatable {
    let id: String
    let question: String
    let choix: [String]
    let adresse: String
}

struct Resultats: Decodable, Equatable {
    let total: Int
    let votes: [Int]
}

struct SondageCarte: View {
    @State private var sondage: Sondage?
    @State private var resultats: Resultats?
    @State private var envoi = false
    @AppStorage("sondagesVotes") private var votesBrut = ""   // « id=choix;id=choix »

    private func monVote(_ id: String) -> Int? {
        votesBrut.split(separator: ";").compactMap { paire -> Int? in
            let p = paire.split(separator: "=")
            return p.count == 2 && p[0] == id ? Int(p[1]) : nil
        }.first
    }

    var body: some View {
        Group {
            if let s = sondage {
                VStack(alignment: .leading, spacing: 10) {
                    Text("LE SONDAGE DE LA SEMAINE").font(.caption2.weight(.heavy)).tracking(0.6)
                        .foregroundStyle(.secondary)
                    Text(s.question).font(.headline).foregroundStyle(.white)
                    let vote = monVote(s.id)
                    ForEach(Array(s.choix.enumerated()), id: \.offset) { i, texte in
                        if vote != nil, let r = resultats {
                            barre(texte, part: r.total > 0 ? Double(r.votes[safe: i] ?? 0) / Double(r.total) : 0,
                                  mien: vote == i)
                        } else {
                            Button { voter(s, i) } label: {
                                Text(texte).font(.subheadline.weight(.semibold))
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .padding(.horizontal, 12).padding(.vertical, 10)
                                    .background(.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 10))
                                    .foregroundStyle(.white)
                            }
                            .buttonStyle(.plain)
                            .disabled(envoi)
                        }
                    }
                    if vote != nil, let r = resultats {
                        Text("\(r.total) vote\(r.total > 1 ? "s" : "")").font(.caption).foregroundStyle(.secondary)
                    }
                }
                .padding(14)
                .background(.white.opacity(0.05), in: RoundedRectangle(cornerRadius: 14))
            } else {
                // Une vue vide (EmptyView) ne declenche jamais .task : sans
                // ce cadre invisible, la question n'etait jamais chargee.
                Color.clear.frame(height: 1)
            }
        }
        .task { await charger() }
    }

    private func barre(_ texte: String, part: Double, mien: Bool) -> some View {
        HStack {
            Text(texte).font(.subheadline.weight(mien ? .bold : .regular))
            if mien { Image(systemName: "checkmark.circle.fill").font(.caption) }
            Spacer()
            Text("\(Int((part * 100).rounded())) %").font(.subheadline.monospacedDigit().bold())
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 12).padding(.vertical, 10)
        .background(alignment: .leading) {
            GeometryReader { g in
                RoundedRectangle(cornerRadius: 10)
                    .fill(mien ? Color("Rouge").opacity(0.55) : .white.opacity(0.14))
                    .frame(width: max(6, g.size.width * part))
            }
        }
        .background(.white.opacity(0.05), in: RoundedRectangle(cornerRadius: 10))
    }

    private func charger() async {
        var trouve = await Self.duSite()
        if trouve == nil { trouve = await Self.duDepot() }
        guard let s = trouve, !s.adresse.isEmpty, s.choix.count >= 2 else { return }
        sondage = s
        if monVote(s.id) != nil { resultats = await lireResultats(s) }
    }

    private static func duSite() async -> Sondage? {
        guard let url = Site.url("app/sondage.json"),
              let (data, _) = try? await URLSession.shared.data(from: url) else { return nil }
        return try? JSONDecoder().decode(Sondage.self, from: data)
    }

    /// Secours tant que le site n'a pas /app/sondage.json (avant la fusion) :
    /// la question brute du depot, et l'adresse connue du compteur.
    private static let compteur = "https://tandem-sondage.mikeloup1976.workers.dev/"
    private struct Brut: Decodable { let id: String; let question: String; let choix: [String]; let fin: String? }

    private static func duDepot() async -> Sondage? {
        let base = "https://raw.githubusercontent.com/Mikeloup/Mikeloup.github.io/"
        for branche in ["main", "claude/project-thread-f2hc8y"] {
            guard let url = URL(string: base + branche + "/data/sondage.json"),
                  let (data, rep) = try? await URLSession.shared.data(from: url),
                  (rep as? HTTPURLResponse)?.statusCode == 200,
                  let b = try? JSONDecoder().decode(Brut.self, from: data) else { continue }
            let f = DateFormatter()
            f.locale = Locale(identifier: "en_US_POSIX")
            f.timeZone = TimeZone(identifier: "Asia/Jerusalem")
            f.dateFormat = "yyyy-MM-dd"
            if let fin = b.fin, !fin.isEmpty, fin < f.string(from: Date()) { return nil }
            return Sondage(id: b.id, question: b.question, choix: b.choix, adresse: compteur)
        }
        return nil
    }

    private func lireResultats(_ s: Sondage) async -> Resultats? {
        guard var c = URLComponents(string: s.adresse) else { return nil }
        c.queryItems = [URLQueryItem(name: "id", value: s.id)]
        guard let url = c.url, let (data, _) = try? await URLSession.shared.data(from: url) else { return nil }
        return try? JSONDecoder().decode(Resultats.self, from: data)
    }

    private func voter(_ s: Sondage, _ i: Int) {
        envoi = true
        Task {
            defer { envoi = false }
            guard let url = URL(string: s.adresse) else { return }
            var req = URLRequest(url: url)
            req.httpMethod = "POST"
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            let appareil = UIDevice.current.identifierForVendor?.uuidString ?? UUID().uuidString
            req.httpBody = try? JSONSerialization.data(withJSONObject: ["id": s.id, "choix": i, "appareil": appareil])
            if let (data, _) = try? await URLSession.shared.data(for: req),
               let r = try? JSONDecoder().decode(Resultats.self, from: data) {
                resultats = r
                votesBrut += "\(s.id)=\(i);"
            }
        }
    }
}

private extension Array {
    subscript(safe i: Int) -> Element? { indices.contains(i) ? self[i] : nil }
}
