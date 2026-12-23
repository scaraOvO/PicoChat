import CoreTransferable
import Foundation
import ImageIO
import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

// Consume the temporary file while the picker still grants access to it.
struct PickedMedia: Transferable, Sendable {
  let data: Data
  let name: String
  static let limit = 8 * 1024 * 1024
  static var transferRepresentation: some TransferRepresentation {
    FileRepresentation(importedContentType: .image) { file in
      try read(file.file, movie: false)
    }
    FileRepresentation(importedContentType: .movie) { file in
      try read(file.file, movie: true)
    }
  }

  static func read(_ url: URL, movie: Bool) throws -> Self {
    let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
    guard size > 0 else { throw Failure(errorDescription: "无法读取所选文件") }
    if !movie {
      guard
        let source = CGImageSourceCreateWithURL(
          url as CFURL, [kCGImageSourceShouldCache: false] as CFDictionary),
        let identifier = CGImageSourceGetType(source), CGImageSourceGetCount(source) > 0
      else { throw Failure(errorDescription: "图片无效，请重新选择") }
      let type = UTType(identifier as String)
      if size > limit
        || ![
          "public.jpeg", "public.png", "com.compuserve.gif", "org.webmproject.webp", "public.heic",
          "public.avif",
        ].contains(identifier as String)
      {
        guard CGImageSourceGetCount(source) == 1 else {
          throw Failure(errorDescription: "动图上限为 8 MiB")
        }
        let jpeg = try resizedJPEG(source, maxPixel: 2560)
        guard jpeg.count <= limit else { throw Failure(errorDescription: "图片过大，请选择其他图片") }
        return Self(data: jpeg, name: "PicoChat.jpg")
      }
      return try original(url, ext: type?.preferredFilenameExtension ?? "jpg")
    }
    guard size <= limit else { throw Failure(errorDescription: "视频上限为 8 MiB") }
    return try original(url, ext: url.pathExtension.isEmpty ? "mov" : url.pathExtension)
  }

  private static func original(_ url: URL, ext: String) throws -> Self {
    let handle = try FileHandle(forReadingFrom: url)
    defer { try? handle.close() }
    guard let bytes = try handle.read(upToCount: limit + 1), !bytes.isEmpty, bytes.count <= limit
    else { throw Failure(errorDescription: "文件无效或超过 8 MiB") }
    return Self(data: bytes, name: "PicoChat." + ext)
  }

  static func thumbnail(_ source: CGImageSource, maxPixel: Int) -> CGImage? {
    CGImageSourceCreateThumbnailAtIndex(
      source, 0,
      [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceThumbnailMaxPixelSize: maxPixel,
        kCGImageSourceShouldCacheImmediately: true,
      ] as CFDictionary)
  }

  private static func resizedJPEG(_ source: CGImageSource, maxPixel: Int) throws -> Data {
    let buffer = NSMutableData()
    let invalid = Failure(errorDescription: "无法处理图片，请重新选择")
    guard let image = thumbnail(source, maxPixel: maxPixel),
      let output = CGImageDestinationCreateWithData(
        buffer, UTType.jpeg.identifier as CFString, 1, nil)
    else { throw invalid }
    CGImageDestinationAddImage(
      output, image, [kCGImageDestinationLossyCompressionQuality: 0.82] as CFDictionary)
    guard CGImageDestinationFinalize(output) else { throw invalid }
    return buffer as Data
  }
  func jpeg(maxPixel: Int) throws -> Data {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil) else {
      throw Failure(errorDescription: "图片无效")
    }
    return try Self.resizedJPEG(source, maxPixel: maxPixel)
  }
}

extension PhotosPickerItem {
  func pickedMedia() async throws -> PickedMedia {
    guard let media = try await loadTransferable(type: PickedMedia.self) else {
      throw Failure(errorDescription: "无法载入所选项目，请重新选择")
    }
    return media
  }
  func avatarJPEG() async throws -> Data {
    try await pickedMedia().jpeg(maxPixel: 768)
  }
}
