$ErrorActionPreference = 'Stop'

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$LibDir = Join-Path $ScriptDir 'lib'
$ResDir = Join-Path $ScriptDir 'res'
$OutDir = 'D:\Releases\shiyue'
New-Item -ItemType Directory -Path $OutDir -Force | Out-Null

$Csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $Csc)) {
    throw "未找到 .NET Framework 4.x 编译器：$Csc"
}

$CoreDll = Join-Path $LibDir 'Microsoft.Web.WebView2.Core.dll'
$WinFormsDll = Join-Path $LibDir 'Microsoft.Web.WebView2.WinForms.dll'
$LoaderX64 = Join-Path $LibDir 'WebView2Loader.x64.dll'
$LoaderX86 = Join-Path $LibDir 'WebView2Loader.x86.dll'
$IconPath = Join-Path $ResDir 'shiyue.ico'
$ManifestPath = Join-Path $ScriptDir 'app.manifest'
$SrcPath = Join-Path $ScriptDir 'Program.cs'
$OutExe = Join-Path $OutDir '视乐_Windows.exe'

# 若本地尚未缓存 WebView2 NuGet DLL，则自动按需拉取一次（保持 Git 仓库纯净零第三方二进制）
if (-not ((Test-Path $CoreDll) -and (Test-Path $WinFormsDll) -and (Test-Path $LoaderX64) -and (Test-Path $LoaderX86))) {
    New-Item -ItemType Directory -Path $LibDir -Force | Out-Null
    $tmpPkg = Join-Path $env:TEMP 'Microsoft.Web.WebView2.1.0.2903.40.nupkg'
    Invoke-WebRequest -Uri 'https://www.nuget.org/api/v2/package/Microsoft.Web.WebView2/1.0.2903.40' -OutFile $tmpPkg -UseBasicParsing
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [System.IO.Compression.ZipFile]::OpenRead($tmpPkg)
    try {
        $map = @{
            'lib/net462/Microsoft.Web.WebView2.Core.dll' = $CoreDll
            'lib/net462/Microsoft.Web.WebView2.WinForms.dll' = $WinFormsDll
            'runtimes/win-x64/native/WebView2Loader.dll' = $LoaderX64
            'runtimes/win-x86/native/WebView2Loader.dll' = $LoaderX86
        }
        foreach ($kv in $map.GetEnumerator()) {
            $entry = $zip.GetEntry($kv.Key)
            if (-not $entry) { throw "NuGet 包内缺少：$($kv.Key)" }
            [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $kv.Value, $true)
        }
    } finally {
        $zip.Dispose()
        Remove-Item -Force $tmpPkg -ErrorAction SilentlyContinue
    }
}

foreach ($f in @($CoreDll, $WinFormsDll, $LoaderX64, $LoaderX86, $IconPath, $ManifestPath, $SrcPath)) {
    if (-not (Test-Path $f)) { throw "缺少打包所需文件：$f" }
}

$argsList = @(
    '/nologo',
    '/target:winexe',
    '/platform:anycpu',
    '/optimize+',
    "/out:$OutExe",
    "/win32icon:$IconPath",
    "/win32manifest:$ManifestPath",
    '/reference:System.dll',
    '/reference:System.Drawing.dll',
    '/reference:System.Windows.Forms.dll',
    "/reference:$CoreDll",
    "/reference:$WinFormsDll",
    "/resource:$CoreDll,Microsoft.Web.WebView2.Core.dll",
    "/resource:$WinFormsDll,Microsoft.Web.WebView2.WinForms.dll",
    "/resource:$LoaderX64,WebView2Loader.x64.dll",
    "/resource:$LoaderX86,WebView2Loader.x86.dll",
    "/resource:$IconPath,shiyue.ico",
    $SrcPath
)

& $Csc @argsList
if ($LASTEXITCODE -ne 0) {
    throw "csc 编译失败，退出码：$LASTEXITCODE"
}

$fi = Get-Item $OutExe
Write-Host ("BUILD_OK: {0} ({1:N2} MB, {2} bytes)" -f $fi.FullName, ($fi.Length / 1MB), $fi.Length)
