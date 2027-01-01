import Accelerate
import Capacitor
import CoreML
import UIKit

/// 아이폰의 Neural Engine 또는 GPU에서 모델을 실행한다. 겹침 정리와 위험 판정은 웹 쪽(engine.js)이 한다.
@objc(DetectorPlugin)
class DetectorPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "DetectorPlugin"
    let jsName = "Detector"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "load", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "detect", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "benchmark", returnType: CAPPluginReturnPromise)
    ]

    private struct Failure: LocalizedError {
        let errorDescription: String?
        init(_ text: String) { errorDescription = text }
    }

    private let queue = DispatchQueue(label: "detector", qos: .userInitiated)
    private var models: [String: MLModel] = [:]

    private func configuration(_ units: String) -> MLModelConfiguration {
        let c = MLModelConfiguration()
        switch units {
        case "ane": c.computeUnits = .cpuAndNeuralEngine
        case "gpu": c.computeUnits = .cpuAndGPU
        case "cpu": c.computeUnits = .cpuOnly
        default: c.computeUnits = .all
        }
        return c
    }

    private func url(_ size: Int) throws -> URL {
        guard size == 640 || size == 960, let u = Bundle.main.url(forResource: "Safety\(size)", withExtension: "mlmodelc") else {
            throw Failure("모델이 앱에 없습니다 (\(size))")
        }
        return u
    }

    private func model(_ size: Int, _ units: String) throws -> MLModel {
        let key = "\(size)-\(units)"
        if let m = models[key] { return m }
        let m = try MLModel(contentsOf: url(size), configuration: configuration(units))
        models[key] = m
        return m
    }

    /// 실제로 어느 칩이 연산을 맡는지 센다 (iOS 17.4 이상)
    private func plan(_ size: Int, _ units: String) async -> [String: Int] {
        guard #available(iOS 17.4, *), let u = try? url(size),
              let plan = try? await MLComputePlan.load(contentsOf: u, configuration: configuration(units)),
              case .program(let program) = plan.modelStructure, let main = program.functions["main"] else { return [:] }
        var n = ["ane": 0, "gpu": 0, "cpu": 0]
        for op in main.block.operations {
            guard let use = plan.deviceUsage(for: op) else { continue }
            switch use.preferred {
            case .neuralEngine: n["ane"]! += 1
            case .gpu: n["gpu"]! += 1
            case .cpu: n["cpu"]! += 1
            @unknown default: break
            }
        }
        return n
    }

    private func pixelBuffer(_ size: Int, _ image: CGImage?) throws -> CVPixelBuffer {
        var out: CVPixelBuffer?
        let attrs = [kCVPixelBufferIOSurfacePropertiesKey: [:]] as CFDictionary
        guard CVPixelBufferCreate(nil, size, size, kCVPixelFormatType_32BGRA, attrs, &out) == kCVReturnSuccess, let b = out else {
            throw Failure("메모리를 준비하지 못했습니다")
        }
        CVPixelBufferLockBaseAddress(b, [])
        defer { CVPixelBufferUnlockBaseAddress(b, []) }
        guard let ctx = CGContext(data: CVPixelBufferGetBaseAddress(b), width: size, height: size, bitsPerComponent: 8,
                                  bytesPerRow: CVPixelBufferGetBytesPerRow(b), space: CGColorSpaceCreateDeviceRGB(),
                                  bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue) else {
            throw Failure("사진을 변환하지 못했습니다")
        }
        ctx.setFillColor(red: 114 / 255, green: 114 / 255, blue: 114 / 255, alpha: 1)
        ctx.fill(CGRect(x: 0, y: 0, width: size, height: size))
        if let image { ctx.draw(image, in: CGRect(x: 0, y: 0, width: size, height: size)) }
        return b
    }

    private func predict(_ m: MLModel, _ b: CVPixelBuffer) throws -> MLMultiArray {
        let input = try MLDictionaryFeatureProvider(dictionary: ["image": MLFeatureValue(pixelBuffer: b)])
        guard let y = try m.prediction(from: input).featureValue(for: "pred")?.multiArrayValue, y.shape.count == 3, y.dataType == .float32 else {
            throw Failure("모델 출력이 예상과 다릅니다")
        }
        return y
    }

    @objc func load(_ call: CAPPluginCall) {
        let size = call.getInt("size") ?? 640, units = call.getString("units") ?? "all"
        queue.async {
            do {
                _ = try self.predict(self.model(size, units), self.pixelBuffer(size, nil))
                Task { call.resolve(["ops": await self.plan(size, units)]) }
            } catch { call.reject(error.localizedDescription) }
        }
    }

    /// image: size x size 정사각형으로 맞춘 JPEG(base64)
    @objc func detect(_ call: CAPPluginCall) {
        let size = call.getInt("size") ?? 640, units = call.getString("units") ?? "all"
        guard let s = call.getString("image") else { return call.reject("사진이 없습니다") }
        queue.async {
            do {
                guard let data = Data(base64Encoded: s), let image = UIImage(data: data)?.cgImage else { throw Failure("사진을 읽지 못했습니다") }
                let b = try self.pixelBuffer(size, image), m = try self.model(size, units)
                let t = CACurrentMediaTime(), y = try self.predict(m, b), ms = (CACurrentMediaTime() - t) * 1000
                let rows = y.shape[1].intValue, k = y.shape[2].intValue, sr = y.strides[1].intValue, sk = y.strides[2].intValue
                let p = y.dataPointer.assumingMemoryBound(to: Float.self)
                var top = [Float](repeating: 0, count: rows - 4), best = [Float](repeating: 0.2, count: k), cls = [Int](repeating: -1, count: k)
                for c in 0..<(rows - 4) {
                    let q = p + (c + 4) * sr
                    vDSP_maxv(q, vDSP_Stride(sk), &top[c], vDSP_Length(k))
                    if top[c] <= 0.2 { continue }
                    for i in 0..<k where q[i * sk] > best[i] { best[i] = q[i * sk]; cls[i] = c }
                }
                var found: [[Double]] = []
                for i in 0..<k where cls[i] >= 0 {
                    found.append([Double(cls[i]), Double(best[i])] + (0..<4).map { Double(p[$0 * sr + i * sk]) })
                }
                call.resolve(["found": found, "top": top.map(Double.init), "ms": ms])
            } catch { call.reject(error.localizedDescription) }
        }
    }

    /// 처음 5번을 버리고 30번 잰 중간값(ms)
    @objc func benchmark(_ call: CAPPluginCall) {
        let size = call.getInt("size") ?? 640, units = call.getString("units") ?? "all"
        queue.async {
            do {
                let m = try MLModel(contentsOf: self.url(size), configuration: self.configuration(units)), b = try self.pixelBuffer(size, nil)
                var t: [Double] = []
                for i in 0..<35 {
                    let s = CACurrentMediaTime()
                    _ = try self.predict(m, b)
                    if i >= 5 { t.append((CACurrentMediaTime() - s) * 1000) }
                }
                t.sort()
                let ms = t[t.count / 2]
                Task { call.resolve(["ms": ms, "ops": await self.plan(size, units)]) }
            } catch { call.reject(error.localizedDescription) }
        }
    }
}

class ViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(DetectorPlugin())
    }
}
