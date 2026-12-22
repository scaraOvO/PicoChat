import CryptoKit
import Foundation

let data =
  try JSONSerialization.jsonObject(with: FileHandle.standardInput.readDataToEndOfFile())
  as! [String: String]
let key = SymmetricKey(data: Data(base64Encoded: data["key"]!)!)
let aad = Data(data["context"]!.utf8)
let decoded = try AES.GCM.open(
  AES.GCM.SealedBox(combined: Data(base64Encoded: data["box"]!)!), using: key, authenticating: aad)
guard let msg = try JSONSerialization.jsonObject(with: decoded) as? [String: String],
  msg["text"] == "密聊🍎"
else { fatalError() }
let response = try JSONEncoder().encode(["text": "来自 CryptoKit"])
print(try AES.GCM.seal(response, using: key, authenticating: aad).combined!.base64EncodedString())
