import AppKit
import CoreText
import PDFKit

@main
struct PDFInkOverlayCheck {
    static func main() throws {
        let font = NSFont.systemFont(ofSize: 24)
        let word = NSAttributedString(string: "Fictional proposal text", attributes: [.font: font])
        var sourceBox = CGRect(x: 0, y: 0, width: 440, height: 300)
        let raw = NSMutableData()
        let pdf = CGContext(consumer: CGDataConsumer(data: raw as CFMutableData)!, mediaBox: &sourceBox, nil)!
        pdf.beginPDFPage(nil)
        let line = CTLineCreateWithAttributedString(word)
        pdf.textPosition = CGPoint(x: 55, y: 120)
        CTLineDraw(line, pdf)
        pdf.endPDFPage()
        pdf.closePDF()
        let original = PDFDocument(data: raw as Data)!
        let source = original.page(at: 0)!
        source.rotation = 90
        source.setBounds(CGRect(x: 35, y: 40, width: 375, height: 230), for: .cropBox)
        let url = URL(string: "https://example.invalid/fictional-proposal")!
        let link = PDFAnnotation(bounds: CGRect(x: 60, y: 70, width: 80, height: 15), forType: .link, withProperties: nil)
        link.action = PDFActionURL(url: url)
        source.addAnnotation(link)
        let input = original.dataRepresentation()!
        let reread = PDFDocument(data: input)!
        let page = reread.page(at: 0)!.pageRef!
        let overlay = CGContext(data: nil, width: 4, height: 4, bitsPerComponent: 8, bytesPerRow: 0,
                                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        overlay.setFillColor(red: 1, green: 0, blue: 0, alpha: 0.6)
        overlay.fill(CGRect(x: 0, y: 0, width: 2, height: 2))
        let data = PDFInkOverlay.pageData(page, ink: overlay.makeImage()!)!
        let output = PDFDocument(data: data)!
        let marked = output.page(at: 0)!
        PDFInkOverlay.copyExternalLinks(from: reread.page(at: 0)!, to: marked, page: page)
        let rereadCopy = PDFDocument(data: output.dataRepresentation()!)!
        let savedLink = rereadCopy.page(at: 0)!.annotations.first
        precondition((savedLink?.action as? PDFActionURL)?.url == url)
        precondition(savedLink!.bounds.size == CGSize(width: 15, height: 80))
        precondition(marked.bounds(for: .mediaBox).size == CGSize(width: 230, height: 375))
        precondition(marked.string?.contains("Fictional proposal text") == true)
        let raster = CGContext(data: nil, width: 230, height: 375, bitsPerComponent: 8, bytesPerRow: 230 * 4,
                               space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        raster.setFillColor(gray: 1, alpha: 1)
        raster.fill(CGRect(x: 0, y: 0, width: 230, height: 375))
        raster.drawPDFPage(marked.pageRef!)
        let pixels = raster.data!.assumingMemoryBound(to: UInt8.self)
        let redPixels = (0..<(230 * 375)).filter { pixel in
            let offset = pixel * 4
            return pixels[offset] > 220 && pixels[offset + 1] < 180 && pixels[offset + 2] < 180
        }.count
        precondition(redPixels > 1_000)
        print("PASS rotated and cropped PDF retained displayed page size, searchable text, rendered ink and external link")
    }
}
