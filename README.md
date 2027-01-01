# 안전판독 (safety-vision)

건설 현장 사진이나 카메라 영상에서 72종의 객체를 찾아 위험한 상태를 표시하는 **시험용** 아이폰 앱입니다. 판독은 기기 안에서만 처리합니다.

> 경고가 없어도 안전하다는 뜻이 아닙니다. 안전모와 안전벨트는 판독하지 못합니다.

## IPA 만들기
Actions → **iOS unsigned IPA** → Run workflow → 브랜치 선택. 끝나면 `ipa` 아티팩트를 받아 압축을 풀고 `app.ipa`를 Sideloadly로 설치합니다.

## 구성
- `www/` 앱 화면과 모델 (`model1.bin` + `model2.bin` = YOLO26 m ONNX, 16비트)
- `ios/` Capacitor iOS 프로젝트

## 출처
- 학습 데이터: AI-Hub 「건설 현장 위험 상태 판단 데이터」. 원본 사진과 라벨은 이 저장소에 없습니다.
- 모델: Ultralytics YOLO26, 실행: ONNX Runtime Web, 앱: Capacitor
