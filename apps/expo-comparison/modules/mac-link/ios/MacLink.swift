import Foundation
import Security
import CryptoKit
import UIKit
import VisionKit
import AVFoundation
import Network

enum LinkFailure: Error { case invalid, unavailable, cancelled }
struct MacTicket: Decodable, Sendable {
    let origin: String
    let pin: String
    let code: String
    static func parse(_ raw:String) throws -> MacTicket {
        guard raw.utf8.count<512 else { throw LinkFailure.invalid }
        let item=try JSONDecoder().decode(Self.self,from:Data(raw.utf8))
        guard allowed(item.origin), validHex(item.pin), validHex(item.code) else { throw LinkFailure.invalid }
        return item
    }
    static func validHex(_ text:String)->Bool {
        text.utf8.count==64 && text.utf8.allSatisfy { (48...57).contains($0)||(97...102).contains($0) }
    }
    static func allowed(_ origin:String)->Bool {
        guard let host=URL(string:origin)?.host, origin=="https://"+host+":8443" else { return false }
        let octets=host.split(separator:".").compactMap { UInt8($0) }
        guard octets.count==4,octets.map({String($0)}).joined(separator:".")==host else { return false }
        return octets[0]==10 || (octets[0]==192 && octets[1]==168) || (octets[0]==172 && (16...31).contains(octets[1]))
    }
}

final class MacPin: NSObject, URLSessionTaskDelegate {
    let pin:String
    let host:String
    init(pin:String,host:String){self.pin=pin;self.host=host}
    func urlSession(_ session:URLSession,task:URLSessionTask,willPerformHTTPRedirection response:HTTPURLResponse,newRequest request:URLRequest,completionHandler:@escaping @Sendable (URLRequest?)->Void) {
        completionHandler(nil)
    }
    func urlSession(_ session:URLSession,didReceive challenge:URLAuthenticationChallenge,completionHandler:@escaping @Sendable (URLSession.AuthChallengeDisposition,URLCredential?)->Void) {
        let space=challenge.protectionSpace
        guard space.authenticationMethod==NSURLAuthenticationMethodServerTrust, space.host==host,space.port==8443,
              let trust=space.serverTrust,let chain=SecTrustCopyCertificateChain(trust) as? [SecCertificate],
              let leaf=chain.first,
              SHA256.hash(data:SecCertificateCopyData(leaf) as Data).map({String(format:"%02x",$0)}).joined()==pin,
              SecTrustSetNetworkFetchAllowed(trust,false)==errSecSuccess,
              SecTrustSetPolicies(trust,SecPolicyCreateSSL(true,host as CFString))==errSecSuccess,
              SecTrustSetAnchorCertificates(trust,[leaf] as CFArray)==errSecSuccess,
              SecTrustSetAnchorCertificatesOnly(trust,true)==errSecSuccess,
              SecTrustEvaluateWithError(trust,nil) else {
            completionHandler(.cancelAuthenticationChallenge,nil);return
        }
        completionHandler(.useCredential,URLCredential(trust:trust))
    }
}

@MainActor final class LinkScanner: NSObject,DataScannerViewControllerDelegate,UIAdaptivePresentationControllerDelegate {
    private var callback: ((Result<MacTicket,Error>)->Void)?
    private var browser:NWBrowser?
    private weak var scanner:DataScannerViewController?
    func scan(from presenter:UIViewController,completion:@escaping (Result<MacTicket,Error>)->Void) {
        guard callback==nil,DataScannerViewController.isSupported else {completion(.failure(LinkFailure.unavailable));return}
        callback=completion
        Task {
            guard await AVCaptureDevice.requestAccess(for:.video),DataScannerViewController.isAvailable else { finish(.failure(LinkFailure.unavailable));return }
            let vc=DataScannerViewController(recognizedDataTypes:[.barcode(symbologies:[.qr])],recognizesMultipleItems:false)
            scanner=vc
            vc.delegate=self
            vc.navigationItem.title="Scan the QR on your Mac"
            vc.navigationItem.leftBarButtonItem=UIBarButtonItem(barButtonSystemItem:.cancel,target:self,action:#selector(cancel))
            let nav=UINavigationController(rootViewController:vc)
            nav.presentationController?.delegate=self
            presenter.present(nav,animated:true) { [weak self] in
                do {try vc.startScanning()} catch {self?.finish(.failure(LinkFailure.unavailable))}
            }
            let discovery=NWBrowser(for:.bonjour(type:"_skwelahan._tcp",domain:"local."),using:.tcp)
            browser=discovery
            discovery.browseResultsChangedHandler={ [weak self] results,_ in
                let found = !results.isEmpty
                Task { @MainActor in self?.scanner?.navigationItem.title=found ? "Mac found • Scan QR" : "Scan the QR on your Mac" }
            }
            discovery.start(queue:.main)
        }
    }
    @objc private func cancel(){finish(.failure(LinkFailure.cancelled))}
    func presentationControllerDidDismiss(_ presentationController:UIPresentationController){cancel()}
    func dataScanner(_ dataScanner:DataScannerViewController,didAdd addedItems:[RecognizedItem],allItems:[RecognizedItem]){
        for item in addedItems {
            if case .barcode(let barcode)=item,let raw=barcode.payloadStringValue,let ticket=try? MacTicket.parse(raw) {
                finish(.success(ticket));return
            }
        }
    }
    private func finish(_ result:Result<MacTicket,Error>){
        guard let done=callback else{return}
        callback=nil
        browser?.cancel();browser=nil
        scanner?.stopScanning()
        scanner?.navigationController?.dismiss(animated:true)
        done(result)
    }
}
