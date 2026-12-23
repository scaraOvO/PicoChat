import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

@main struct MediaTest {
  static func main() throws {
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: dir) }
    var file: URL { dir.appendingPathComponent("fixture.png") }
    func mustReject(movie: Bool) throws {
      do {
        _ = try PickedMedia.read(file, movie: movie)
        fatalError("invalid selection accepted")
      } catch is Failure {}
    }
    try Data("corrupt".utf8).write(to: file)
    try mustReject(movie: false)
    try Data().write(to: file)
    try mustReject(movie: false)
    let ctx = CGContext(
      data: nil, width: 3200, height: 2200, bitsPerComponent: 8, bytesPerRow: 0,
      space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
    arc4random_buf(ctx.data!, ctx.bytesPerRow * ctx.height)
    let dest = CGImageDestinationCreateWithURL(
      file as CFURL, UTType.png.identifier as CFString, 1, nil)!
    CGImageDestinationAddImage(dest, ctx.makeImage()!, nil)
    precondition(CGImageDestinationFinalize(dest))
    let size = try file.resourceValues(forKeys: [.fileSizeKey]).fileSize!
    precondition(size > PickedMedia.limit)
    try mustReject(movie: true)
    let reduced = try PickedMedia.read(file, movie: false)
    precondition(reduced.name == "PicoChat.jpg" && reduced.data.count <= PickedMedia.limit)
    let avatar = try reduced.jpeg(maxPixel: 768)
    let source = CGImageSourceCreateWithData(avatar as CFData, nil)!
    precondition(
      CGImageSourceCreateImageAtIndex(source, 0, nil)!.width == 768 && avatar.count <= 2_097_152)
    try avatar.write(to: file)
    let original = try PickedMedia.read(file, movie: false)
    precondition(original.data == avatar)
    print("Media OK", size, reduced.data.count, avatar.count)
  }
}
