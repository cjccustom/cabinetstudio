import SwiftUI
import UIKit

/// Presents the system share sheet as soon as the exact saved-scan package is ready.
struct ScanHandoffPresenter: UIViewControllerRepresentable {
    enum Result {
        case shared, cancelled, failed(String)
    }

    let handoff: IntegratedProjectFiles.ScanHandoff?
    let finished: (URL, Result) -> Void

    func makeUIViewController(context: Context) -> Host {
        Host()
    }

    func updateUIViewController(_ controller: Host, context: Context) {
        if let handoff { controller.schedule(handoff, finished: finished) }
    }

    static func dismantleUIViewController(_ controller: Host, coordinator: ()) {
        controller.discardUnpresented()
    }

    @MainActor
    final class Host: UIViewController {
        private var scheduledID: URL?
        private var pending: (IntegratedProjectFiles.ScanHandoff, (URL, Result) -> Void)?

        func schedule(_ handoff: IntegratedProjectFiles.ScanHandoff, finished: @escaping (URL, Result) -> Void) {
            guard scheduledID != handoff.id else { return }
            scheduledID = handoff.id
            pending = (handoff, finished)
            Task { [weak self] in self?.presentPending() }
        }

        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            presentPending()
        }

        func discardUnpresented() {
            pending?.0.discard()
            pending = nil
        }

        private func presentPending() {
            guard let (handoff, finished) = pending,
                  let presenter = viewIfLoaded?.window?.rootViewController else { return }
            pending = nil
            guard presenter.presentedViewController == nil, !presenter.isBeingDismissed else {
                handoff.discard()
                finished(handoff.id, .failed("Close the open dialog and try the scan handoff again."))
                return
            }
            let share = UIActivityViewController(activityItems: [handoff.file], applicationActivities: nil)
            if let popover = share.popoverPresentationController {
                popover.sourceView = view
                popover.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
                popover.permittedArrowDirections = []
            }
            share.completionWithItemsHandler = { _, completed, _, error in
                let result: Result = error.map { .failed($0.localizedDescription) } ?? (completed ? .shared : .cancelled)
                Task { @MainActor in
                    handoff.discard()
                    finished(handoff.id, result)
                }
            }
            presenter.present(share, animated: true)
        }
    }
}
