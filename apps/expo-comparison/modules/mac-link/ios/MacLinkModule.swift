import ExpoModulesCore
import UIKit

public class MacLinkModule: Module {
    private var scanner:LinkScanner?
    public func definition() -> ModuleDefinition {
        Name("MacLink")
        AsyncFunction("scan") { (promise:Promise) in
            Task { @MainActor in
                guard let presenter=self.appContext?.utilities?.currentViewController() else {
                    promise.reject("CAMERA","Camera unavailable");return
                }
                let scanner=LinkScanner()
                self.scanner=scanner
                scanner.scan(from:presenter){ result in
                    self.scanner=nil
                    switch result {
                    case .success(let t):promise.resolve(["origin":t.origin,"code":t.code,"pin":t.pin])
                    case .failure:promise.reject("SCAN","Pairing cancelled or unavailable")
                    }
                }
            }
        }
        AsyncFunction("send") { (origin:String,pin:String,path:String,method:String,token:String,body:String) async throws -> [String:String] in
            guard MacTicket.allowed(origin),MacTicket.validHex(pin),path.hasPrefix("/"),
                  let url=URL(string:origin+path),let host=url.host,host==URL(string:origin)?.host else { throw LinkFailure.invalid }
            let config=URLSessionConfiguration.ephemeral
            config.httpShouldSetCookies=false
            let session=URLSession(configuration:config,delegate:MacPin(pin:pin,host:host),delegateQueue:nil)
            defer { session.finishTasksAndInvalidate() }
            var request=URLRequest(url:url)
            request.timeoutInterval=path.hasSuffix("/media") ? 75 : 12
            request.httpMethod=method
            if !token.isEmpty { request.setValue("Bearer "+token,forHTTPHeaderField:"Authorization") }
            if !body.isEmpty { request.httpBody=Data(body.utf8);request.setValue("application/json",forHTTPHeaderField:"Content-Type") }
            do {
                let (data,response)=try await session.data(for:request)
                guard let http=response as? HTTPURLResponse else {throw LinkFailure.invalid}
                return ["status":String(http.statusCode),"body":String(decoding:data,as:UTF8.self)]
            } catch {throw LinkFailure.unavailable}
        }
    }
}
