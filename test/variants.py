import torch, numpy as np, coremltools as ct, urllib.request, collections
from PIL import Image
from ultralytics import YOLO
urllib.request.urlretrieve("https://raw.githubusercontent.com/ultralytics/ultralytics/main/ultralytics/assets/bus.jpg", "bus.jpg")
def net():
    m = YOLO("test/r1.pt").model.float().eval().fuse()
    for l in m.modules():
        if hasattr(l, "export"): l.export, l.format, l.dynamic = True, "coreml", False
        if hasattr(l, "end2end"): l.end2end = False
    return m
F16, F32 = ct.precision.FLOAT16, ct.precision.FLOAT32
skip = lambda *k: ct.transforms.FP16ComputePrecision(op_selector=lambda op: op.op_type not in k)
for s in (960, 640):
    im = Image.open("bus.jpg").convert("RGB").resize((s, s)); x = torch.from_numpy((np.asarray(im).transpose(2, 0, 1)[None] / 255).astype("f4"))
    m = net()
    with torch.no_grad(): m(x); a = m(x); a = (a if torch.is_tensor(a) else a[0]).numpy()[0]; tr = torch.jit.trace(m, x, strict=False, check_trace=False)
    img = ct.ImageType("image", shape=x.shape, scale=1 / 255., bias=[0, 0, 0], color_layout=ct.colorlayout.RGB); ten = ct.TensorType("image", shape=x.shape)
    for name, inp, prec in (("image fp16", img, F16), ("image fp32", img, F32), ("tensor fp16", ten, F16), ("tensor fp32", ten, F32),
                            ("image fp16 but softmax/matmul fp32", img, skip("softmax", "matmul")), ("image fp16 but softmax fp32", img, skip("softmax"))):
        try:
            k = ct.convert(tr, inputs=[inp], outputs=[ct.TensorType("pred", dtype=np.float32)], convert_to="mlprogram", minimum_deployment_target=ct.target.iOS16, compute_precision=prec)
            r = []
            for u in (ct.ComputeUnit.CPU_ONLY, ct.ComputeUnit.CPU_AND_GPU):
                k.save("v.mlpackage"); b = np.asarray(ct.models.MLModel("v.mlpackage", compute_units=u).predict({"image": im if inp is img else x.numpy()})["pred"])[0]
                t = a[4:].max(0).argsort()[-50:]; r.append(f"{u.name} score {np.abs(a[4:]-b[4:]).max():.4f} box {np.abs(a[:4,t]-b[:4,t]).max():.2f}")
            print(f"::notice title={s} {name}::" + ", ".join(r), flush=True)
        except Exception as e: print(f"::warning title={s} {name}::{type(e).__name__} {str(e)[:200]}", flush=True)
