"""Core ML 변환본이 원래 ONNX 모델과 같은 값을 내는지 macOS에서 비교한다."""
import sys, urllib.request
import coremltools as ct, numpy as np, onnxruntime as ort
from PIL import Image

urllib.request.urlretrieve("https://raw.githubusercontent.com/ultralytics/ultralytics/main/ultralytics/assets/bus.jpg", "bus.jpg")
onnx = b"".join(open(f"www/model{i}.bin", "rb").read() for i in (1, 2))
sess, bad = ort.InferenceSession(onnx), False
for size in (640, 960):
    im = Image.open("bus.jpg").convert("RGB").resize((size, size))
    a = sess.run(None, {"images": (np.asarray(im).transpose(2, 0, 1)[None] / 255).astype("f4")})[0][0]
    for unit in (ct.ComputeUnit.CPU_ONLY, ct.ComputeUnit.ALL):
        b = np.asarray(ct.models.MLModel(f"ios/App/App/Safety{size}.mlpackage", compute_units=unit).predict({"image": im})["pred"])[0]
        score, top = np.abs(a[4:] - b[4:]).max(), a[4:].max()
        k = a[4:].max(0).argsort()[-50:]
        box = np.abs(a[:4, k] - b[:4, k]).max()
        ok = score < 0.03 and box < size * 0.01
        bad |= not ok
        print(f"::{'notice' if ok else 'error'} title=Core ML parity {size} {unit.name}::max score diff {score:.4f} (top score {top:.3f}), box diff {box:.2f}px")
sys.exit(bad)
