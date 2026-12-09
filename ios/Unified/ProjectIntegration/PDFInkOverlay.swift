import CoreGraphics
import Foundation
import PDFKit

/// Composites only the transparent ink as pixels. Quartz redraws the underlying PDF page.
enum PDFInkOverlay {
    static func displayedBounds(_ page: CGPDFPage) -> CGRect {
        let crop = page.getBoxRect(.cropBox)
        return page.rotationAngle % 180 == 0
            ? CGRect(origin: .zero, size: crop.size)
            : CGRect(x: 0, y: 0, width: crop.height, height: crop.width)
    }

    static func copyExternalLinks(from source: PDFPage, to marked: PDFPage, page: CGPDFPage) {
        let bounds = displayedBounds(page)
        let transform = page.getDrawingTransform(.cropBox, rect: bounds, rotate: 0, preserveAspectRatio: true)
        for annotation in source.annotations {
            guard let action = annotation.action as? PDFActionURL, let url = action.url else { continue }
            let area = annotation.bounds.applying(transform).intersection(bounds)
            guard !area.isNull, !area.isEmpty else { continue }
            let link = PDFAnnotation(bounds: area, forType: .link, withProperties: nil)
            link.action = PDFActionURL(url: url)
            marked.addAnnotation(link)
        }
    }

    static func pageData(_ page: CGPDFPage, ink: CGImage) -> Data? {
        var bounds = displayedBounds(page)
        guard bounds.width > 0, bounds.height > 0,
              let bytes = CFDataCreateMutable(nil, 0),
              let consumer = CGDataConsumer(data: bytes),
              let pdf = CGContext(consumer: consumer, mediaBox: &bounds, nil) else { return nil }
        pdf.beginPDFPage(nil)
        pdf.saveGState()
        pdf.clip(to: bounds)
        pdf.concatenate(page.getDrawingTransform(.cropBox, rect: bounds, rotate: 0, preserveAspectRatio: true))
        pdf.drawPDFPage(page)
        pdf.restoreGState()
        pdf.draw(ink, in: bounds)
        pdf.endPDFPage()
        pdf.closePDF()
        return bytes as Data
    }
}
