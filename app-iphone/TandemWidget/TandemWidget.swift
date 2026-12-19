import SwiftUI
import WidgetKit

struct EntreeRadio: TimelineEntry {
    let date: Date
    let flash: EditionFlash?
}

/// Le widget lit lui-meme le dernier Flash sur le site, toutes les 30 minutes.
struct FournisseurRadio: TimelineProvider {
    func placeholder(in context: Context) -> EntreeRadio { EntreeRadio(date: Date(), flash: nil) }

    func getSnapshot(in context: Context, completion: @escaping (EntreeRadio) -> Void) {
        Task { completion(EntreeRadio(date: Date(), flash: await Self.dernierFlash())) }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<EntreeRadio>) -> Void) {
        Task {
            let e = EntreeRadio(date: Date(), flash: await Self.dernierFlash())
            completion(Timeline(entries: [e], policy: .after(Date().addingTimeInterval(1800))))
        }
    }

    static func dernierFlash() async -> EditionFlash? {
        let url = Site.base.appendingPathComponent("app/flash.json")
        guard let (data, _) = try? await URLSession.shared.data(from: url),
              let liste = try? JSONDecoder().decode([EditionFlash].self, from: data) else { return nil }
        return liste.first
    }
}

struct VueWidgetRadio: View {
    @Environment(\.widgetFamily) private var famille
    let entree: EntreeRadio

    var body: some View {
        VueWidget(famille: famille, flash: entree.flash)
            .containerBackground(for: .widget) {
                if famille == .systemSmall || famille == .systemMedium { FondWidget() } else { Color.clear }
            }
    }
}

struct WidgetRadio: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "TandemRadio", provider: FournisseurRadio()) { VueWidgetRadio(entree: $0) }
            .configurationDisplayName("Tandem Radio")
            .description("Tandem Radio en un geste, et les titres du dernier Flash Info.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryCircular])
    }
}

@main
struct TandemWidgets: WidgetBundle {
    var body: some Widget { WidgetRadio() }
}
