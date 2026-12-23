# Run once with -Configure from a private local folder, then at each user sign-in.
param([switch]$Configure)
$ErrorActionPreference = 'Stop'
$settings = Join-Path $env:LOCALAPPDATA 'HireFlowDefender'
$configPath = Join-Path $settings 'agent.xml'
$exe = Join-Path $PSScriptRoot 'hireflow-defender.exe'
if (!(Test-Path -LiteralPath $exe)) { throw 'Build hireflow-defender.exe first.' }
if ($Configure) {
    $origin = Read-Host 'HireFlow HTTPS origin (no path)'
    if ($origin -notmatch '^https://[a-zA-Z0-9.-]+(:[0-9]+)?/?$') { throw 'Invalid origin' }
    $secret = Read-Host 'RECRUITMENT_CV_SCAN_TOKEN' -AsSecureString
    if ($secret.Length -lt 43) { throw 'Token too short' }
    New-Item -ItemType Directory -Force -Path $settings | Out-Null
    [pscredential]::new($origin, $secret) | Export-Clixml -LiteralPath $configPath
    $launcher = Join-Path ([Environment]::GetFolderPath('Startup')) 'HireFlowDefender.lnk'
    $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($launcher)
    $shortcut.TargetPath = Join-Path $PSHOME 'powershell.exe'
    $shortcut.Arguments = '-NoProfile -NonInteractive -WindowStyle Hidden -File "' + $PSCommandPath + '"'
    $shortcut.Save()
}
$credentials = Import-Clixml -LiteralPath $configPath
$env:HIREFLOW_AGENT_URL = $credentials.UserName
$env:HIREFLOW_AGENT_TOKEN = $credentials.GetNetworkCredential().Password
try {
    & $exe
} finally {
    Remove-Item Env:HIREFLOW_AGENT_TOKEN -ErrorAction SilentlyContinue
}
