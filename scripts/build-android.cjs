// Builds the Android debug APK → dist/Lunarbooth-debug.apk
// Needs Android SDK + JDK 21 (Gradle finds it via ~/.gradle/gradle.properties: org.gradle.java.home).
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const run = (cmd, cwd = root) => execSync(cmd, { cwd, stdio: 'inherit', shell: true });

run('npx cap sync android');
run(process.platform === 'win32' ? '.\\gradlew.bat assembleDebug' : './gradlew assembleDebug', path.join(root, 'android'));
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.copyFileSync(path.join(root, 'android/app/build/outputs/apk/debug/app-debug.apk'), path.join(root, 'dist/Lunarbooth-debug.apk'));
console.log('\nAPK: dist/Lunarbooth-debug.apk');
