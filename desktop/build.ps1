param(
    [string] $WebView2Sdk = "$env:ProgramFiles\Microsoft Visual Studio\2022\Community\Common7\IDE\CommonExtensions\Microsoft\Markdown",
    [string] $GameDirectory = (Split-Path -Parent $PSScriptRoot)
)

$ErrorActionPreference = 'Stop'
$root = (Get-Item -LiteralPath $GameDirectory).FullName
$compiler = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$output = Join-Path $root 'Колордоку.exe'
$options = @(
    '/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001',
    '/reference:System.Windows.Forms.dll', '/reference:System.Drawing.dll',
    "/win32manifest:$PSScriptRoot\app.manifest", "/out:$output"
)

# Use the .NET Framework assemblies and the matching x64 loader from one SDK.
foreach ($lib in 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll') {
    $options += "/reference:$WebView2Sdk\$lib"
    $options += "/resource:$WebView2Sdk\$lib,bin/$lib"
}
$options += "/resource:$WebView2Sdk\runtimes\win-x64\native\WebView2Loader.dll,bin/WebView2Loader.dll"

foreach ($page in 'index.html', 'style.css', 'sudoku.js', 'palette.js', 'game.js') {
    $options += "/resource:$root\$page,web/$page"
}
foreach ($asset in Get-ChildItem -LiteralPath "$root\assets" -File -Recurse) {
    $relative = $asset.FullName.Substring($root.Length + 1).Replace('\', '/')
    $options += "/resource:$($asset.FullName),web/$relative"
}
if (Test-Path -LiteralPath "$root\assets\app.ico") {
    $options += "/win32icon:$root\assets\app.ico"
}

& $compiler @options "$PSScriptRoot\Colordoku.cs"
if ($LASTEXITCODE -ne 0) { throw 'Колордоку — ошибка сборки.' }
Get-Item -LiteralPath $output | Select-Object FullName, Length
