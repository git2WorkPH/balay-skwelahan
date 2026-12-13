import AppKit
import CoreImage

// Receive the ticket over a local pipe. Never use arguments, files or pasteboard.
guard let input=readLine(),input.utf8.count<512,
      let filter=CIFilter(name:"CIQRCodeGenerator") else {exit(1)}
filter.setValue(Data(input.utf8),forKey:"inputMessage")
filter.setValue("M",forKey:"inputCorrectionLevel")
guard let image=filter.outputImage?.transformed(by:CGAffineTransform(scaleX:6,y:6)),
      let cg=CIContext().createCGImage(image,from:image.extent) else {exit(1)}
if CommandLine.arguments.contains("--verify") {
    guard let detector=CIDetector(ofType:CIDetectorTypeQRCode,context:nil,options:nil),
          let qr=detector.features(in:CIImage(cgImage:cg)).first as? CIQRCodeFeature,qr.messageString==input else {exit(1)}
    exit(0)
}
let app=NSApplication.shared
app.setActivationPolicy(.regular)
let window=NSWindow(contentRect:NSRect(x:0,y:0,width:520,height:550),styleMask:[.titled,.closable],backing:.buffered,defer:false)
window.title="Skwelahan-Balay • Pair a trusted device"
window.isReleasedWhenClosed=false
window.backgroundColor = .white
let picture=NSImageView(frame:NSRect(x:32,y:76,width:456,height:456))
picture.image=NSImage(cgImage:cg,size:.zero)
picture.imageScaling = .scaleProportionallyDown
window.contentView?.addSubview(picture)
let label=NSTextField(wrappingLabelWithString:"Scan in Skwelahan-Balay within two minutes.\nThis grants parent access. Keep the code private.")
label.frame=NSRect(x:16,y:12,width:488,height:56)
label.alignment = .center
label.textColor = .black
label.font = .systemFont(ofSize:16,weight:.medium)
window.contentView?.addSubview(label)
let advertisement=NetService(domain:"local.",type:"_skwelahan._tcp.",name:"Skwelahan-Balay",port:8443)
advertisement.publish()
window.center()
window.makeKeyAndOrderFront(nil)
app.activate(ignoringOtherApps:true)
let timeout=Date().addingTimeInterval(115)
while window.isVisible && Date()<timeout {
    if let event=app.nextEvent(matching:.any,until:Date().addingTimeInterval(0.25),inMode:.default,dequeue:true) {
        app.sendEvent(event)
    }
    RunLoop.current.run(until:Date().addingTimeInterval(0.01))
}
advertisement.stop()
