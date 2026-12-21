# AttendX Mobile Apps (Standalone Android APK & iOS Builds)

This `mobile/` workspace contains **3 standalone React Native native apps** (without Expo Go) wired directly to your **AttendX Next.js API**, **`secure-backend`**, and **Supabase** database using Bearer JWT tokens stored in `expo-secure-store`:

1. **`mobile/admin-app`** — *AttendX Admin* (Student Registry, Face ID / Password Reset, Teacher Authorization, Admin Sessions)
2. **`mobile/teacher-app`** — *AttendX Teacher* (Teacher ID Login, Today's Classes, Weekly Timetable, Live 30s Rotating QR, Close Attendance, History)
3. **`mobile/student-app`** — *AttendX Student* (Student ID Login/Activation, Attendance Dashboard, Native Camera QR Scanner, History, Profile)

---

## Configure API URLs First

For each app you want to build (`mobile/admin-app`, `mobile/teacher-app`, `mobile/student-app`):

1. Copy `.env.example` to `.env` and set your **deployed HTTPS URLs** (required for standalone installable mobile builds):
   ```env
   EXPO_PUBLIC_API_URL=https://your-nextjs-app.vercel.app
   EXPO_PUBLIC_SECURE_API_URL=https://your-secure-backend.onrender.com
   ```
2. Install dependencies inside that app folder:
   ```bash
   cd mobile/student-app
   npm install
   ```

---

## Option A — Downloadable Android `.apk` & iOS `.ipa` via EAS Cloud Build (Recommended)

Install and log into the Expo Application Services (EAS) CLI once:
```bash
npm install -g eas-cli
eas login
```

### Build Downloadable Android `.apk`
Each app's `eas.json` (`preview` and `production` profiles) is configured with `"buildType": "apk"`:
```bash
cd mobile/student-app    # repeat for teacher-app and admin-app
eas init                 # first time only
npm run build:android-apk
```
When the cloud build finishes, EAS gives you a **direct `.apk` download link + QR code** you can open on any Android phone to install the APK directly.

### Build for iOS (`.ipa` / TestFlight)
> Note: Apple iOS devices cannot install `.apk` files — iOS requires an Apple-signed `.ipa` binary (built either in the cloud via EAS or on macOS Xcode with an Apple Developer account).
```bash
cd mobile/student-app
npm run build:ios
```
EAS builds the signed `.ipa` in the cloud (no Mac required) for registered Ad Hoc iOS test devices or App Store / TestFlight distribution (`--profile production`).

---

## Option B — Local Android `.apk` Build on Windows (No Cloud Account)

If you have Android Studio + JDK 17 installed locally:
```bash
cd mobile/student-app
npm run prebuild:android
cd android
.\gradlew assembleRelease
```
Your standalone APK is generated at:
`android/app/build/outputs/apk/release/app-release.apk`
Transfer `app-release.apk` to your Android phone and tap it to install.

---

## Notes on Face ID Verification in Native Mobile
- Your web portal (`attend/[id]` and `/student/scan`) runs `@vladmandic/face-api` (TensorFlow.js 68-landmark + ResNet-34 128-D embeddings) in the browser.
- Pure React Native (`expo-camera`) does not include a browser DOM for `@vladmandic/face-api`, so if `REQUIRE_FACE_BIOMETRIC=true` on `secure-backend`, you can either:
  - Integrate an on-device/backend face embedding endpoint returning a signed `biometricProofToken`, **or**
  - Set `REQUIRE_FACE_BIOMETRIC=false` in `secure-backend/.env` when using the native scanner without native ML face embedding integration.
