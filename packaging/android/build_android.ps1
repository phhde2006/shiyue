$ErrorActionPreference = 'Stop'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$OutDir = 'D:\Releases\shiyue'
$KeystoreDir = Join-Path $OutDir 'keystore'
# aapt2.exe 在 Windows 下不支持含中文路径，统一在纯 ASCII 目录内完成编译构建
$WorkDir = Join-Path $OutDir '_android_build'
New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
New-Item -ItemType Directory -Path $KeystoreDir -Force | Out-Null

$SdkRoot = Join-Path $env:LOCALAPPDATA 'Android\Sdk'
$AndroidJar = Join-Path $SdkRoot 'platforms\android-37.0\android.jar'
$BuildTools = Join-Path $SdkRoot 'build-tools\36.0.0'
$Aapt2 = Join-Path $BuildTools 'aapt2.exe'
$D8 = Join-Path $BuildTools 'd8.bat'
$ZipAlign = Join-Path $BuildTools 'zipalign.exe'
$ApkSigner = Join-Path $BuildTools 'apksigner.bat'

$JbrBin = 'C:\Program Files\Android\Android Studio\jbr\bin'
$Javac = Join-Path $JbrBin 'javac.exe'
$Keytool = Join-Path $JbrBin 'keytool.exe'
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
$env:PATH = "$JbrBin;$env:PATH"

foreach ($tool in @($AndroidJar, $Aapt2, $D8, $ZipAlign, $ApkSigner, $Javac, $Keytool)) {
    if (-not (Test-Path $tool)) { throw "缺少 Android 编译工具：$tool" }
}

if (Test-Path $WorkDir) { Remove-Item -Recurse -Force $WorkDir }
$StageRes = Join-Path $WorkDir 'res'
$StageSrc = Join-Path $WorkDir 'src'
$StageManifest = Join-Path $WorkDir 'AndroidManifest.xml'
$GenDir = Join-Path $WorkDir 'gen'
$ClassesDir = Join-Path $WorkDir 'classes'
$DexDir = Join-Path $WorkDir 'dex'
$CompiledRes = Join-Path $WorkDir 'res.zip'
$UnsignedApk = Join-Path $WorkDir 'unsigned.apk'
$AlignedApk = Join-Path $WorkDir 'aligned.apk'
$SignedAsciiApk = Join-Path $WorkDir 'shiyue_signed.apk'
$FinalApk = Join-Path $OutDir '视乐_Android.apk'

New-Item -ItemType Directory -Path $WorkDir, $GenDir, $ClassesDir, $DexDir -Force | Out-Null
Copy-Item -Recurse -Force (Join-Path $ScriptDir 'res') $StageRes
Copy-Item -Recurse -Force (Join-Path $ScriptDir 'src') $StageSrc
Copy-Item -Force (Join-Path $ScriptDir 'AndroidManifest.xml') $StageManifest

# 1. 生成或复用持久化本地发布签名证书与口令（全部存于 D:\Releases\shiyue\keystore，绝不入 Git）
$KeystorePath = Join-Path $KeystoreDir 'shiyue-release.jks'
$KeypassFile = Join-Path $KeystoreDir 'keypass.txt'
$KeyAlias = 'shiyue_release'
if ($env:SHIYUE_APK_KEYPASS) {
    $KeyPass = $env:SHIYUE_APK_KEYPASS
} elseif (Test-Path $KeypassFile) {
    $KeyPass = (Get-Content -Raw -Encoding UTF8 $KeypassFile).Trim()
} else {
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $buf = New-Object byte[] 18
    $rng.GetBytes($buf)
    $KeyPass = 'SY_' + [Convert]::ToBase64String($buf).Replace('/', 'A').Replace('+', 'B').TrimEnd('=')
    Set-Content -Path $KeypassFile -Value $KeyPass -Encoding UTF8 -NoNewline
}
if (-not (Test-Path $KeystorePath)) {
    & $Keytool -genkeypair -v `
        -keystore $KeystorePath `
        -storetype PKCS12 `
        -alias $KeyAlias `
        -keyalg RSA -keysize 2048 -validity 10000 `
        -storepass $KeyPass -keypass $KeyPass `
        -dname "CN=ShiYue, OU=MusicLab, O=ShiYue, L=Shanghai, ST=Shanghai, C=CN"
    if ($LASTEXITCODE -ne 0) { throw "keytool 生成签名证书失败" }
}

# 2. aapt2 compile 资源
& $Aapt2 compile --dir $StageRes -o $CompiledRes
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile 失败" }

# 3. aapt2 link 生成未签名资源 APK 与 R.java
& $Aapt2 link `
    -o $UnsignedApk `
    -I $AndroidJar `
    --manifest $StageManifest `
    --java $GenDir `
    --min-sdk-version 24 `
    --target-sdk-version 35 `
    --version-code 2 `
    --version-name '2.1.0' `
    $CompiledRes
if ($LASTEXITCODE -ne 0) { throw "aapt2 link 失败" }

# 4. javac 编译 R.java + MainActivity.java（兼容 minSdk 24）
$JavaFiles = @(
    (Join-Path $GenDir 'com\shiyue\app\R.java'),
    (Join-Path $StageSrc 'com\shiyue\app\MainActivity.java')
)
& $Javac --release 11 -encoding UTF-8 -classpath $AndroidJar -d $ClassesDir @JavaFiles
if ($LASTEXITCODE -ne 0) { throw "javac 编译失败" }

# 5. d8 将 .class 转为 classes.dex
$ClassFiles = Get-ChildItem -Path $ClassesDir -Recurse -Filter '*.class' | ForEach-Object { $_.FullName }
& $D8 --release --min-api 24 --lib $AndroidJar --output $DexDir @ClassFiles
if ($LASTEXITCODE -ne 0) { throw "d8 转换 DEX 失败" }

# 6. 将 classes.dex 写入 unsigned.apk
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($UnsignedApk, [System.IO.Compression.ZipArchiveMode]::Update)
try {
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
        $zip,
        (Join-Path $DexDir 'classes.dex'),
        'classes.dex',
        [System.IO.Compression.CompressionLevel]::Optimal
    ) | Out-Null
}
finally {
    $zip.Dispose()
}

# 7. zipalign 4 字节对齐
& $ZipAlign -f -p 4 $UnsignedApk $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "zipalign 对齐失败" }

# 8. apksigner 正式 v1/v2/v3 全兼容签名（适配 Android 7~16 及各类国产 ROM 安全校验）
& $ApkSigner sign `
    --v1-signing-enabled true `
    --v2-signing-enabled true `
    --v3-signing-enabled true `
    --ks $KeystorePath `
    --ks-key-alias $KeyAlias `
    --ks-pass "pass:$KeyPass" `
    --key-pass "pass:$KeyPass" `
    --out $SignedAsciiApk `
    $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "apksigner 签名失败" }

# 9. apksigner 密码学验签
& $ApkSigner verify --verbose --print-certs $SignedAsciiApk
if ($LASTEXITCODE -ne 0) { throw "apksigner 验签失败" }

Copy-Item -Force $SignedAsciiApk $FinalApk
Remove-Item -Recurse -Force $WorkDir

$fi = Get-Item $FinalApk
Write-Host ("APK_BUILD_OK: {0} ({1:N2} KB, {2} bytes)" -f $fi.FullName, ($fi.Length / 1KB), $fi.Length)
