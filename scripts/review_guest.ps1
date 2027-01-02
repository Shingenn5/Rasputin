param(
    [ValidateSet('chat','models','settings/general')][string]$Screen,
    [ValidatePattern('^[a-f0-9]{24}$')][string]$Token
)
$ErrorActionPreference = 'Stop'
$stage = 'prerequisites'
try {
    if ($env:COMPUTERNAME -ne 'RASPUTIN-QA' -or $PSScriptRoot -ne "C:\RasQA\job-$Token") { throw 'Wrong guest' }
    if (!(Get-Process explorer -ErrorAction SilentlyContinue | Where-Object SessionId -eq (Get-Process -Id $PID).SessionId)) { throw 'Not interactive' }
    $cli = Join-Path (Get-AppxPackage OpenAI.Codex).InstallLocation 'app\resources\codex.exe'
    if (!(Test-Path -LiteralPath $cli)) { throw 'Missing Codex' }
    Get-Command npm.cmd, python.exe | Out-Null
    foreach ($side in 'before','after') {
        $stage = 'dependencies'
        $work = Join-Path $PSScriptRoot $side
        Expand-Archive -LiteralPath "$work.zip" -DestinationPath $work
        Set-Location -LiteralPath $work
        python.exe -m venv .venv
        if ($LASTEXITCODE) { throw 'Python' }
        $python = Join-Path $work '.venv\Scripts\python.exe'
        & $python -m pip install -r requirements.txt
        if ($LASTEXITCODE) { throw 'Dependencies' }
        npm.cmd ci --no-audit --no-fund
        if ($LASTEXITCODE) { throw 'Node dependencies' }
        $stage = 'build'
        npm.cmd run build
        if ($LASTEXITCODE) { throw 'Frontend' }
        $stage = 'desktop'
        $launcher = Start-Process -FilePath $python -ArgumentList '-u','scripts\skydive_desktop.py' -WindowStyle Hidden -PassThru -RedirectStandardOutput "$work.log"
        try {
            $until = (Get-Date).AddSeconds(90)
            while (!(Select-String -Path "$work.log" -SimpleMatch 'Isolated runtime registered' -Quiet)) {
                if ($launcher.HasExited -or (Get-Date) -gt $until) { throw 'Desktop unavailable' }
                Start-Sleep -Seconds 1
            }
            $stage = 'skydive'
            Set-Location -LiteralPath $PSScriptRoot
            $prompt = @"
Use the Computer Use skill with Skydive (@oai/sky in node_repl) on RASPUTIN-QA only.
Select only the unique new disposable Rasputin window. Stop on ambiguity, locked screen,
missing Skydive, permission prompts, or errors. Do not operate other apps or change settings.
Observe and verify each action. Dismiss onboarding if necessary. Start in Chat, open General
Settings, return to Chat, focus the composer and verify focus. Navigate to $Screen.
Save the actual final Skydive window screenshot as $side.png in the working directory.
Do not substitute another screenshot method. Close this disposable app normally.
Only if every check passed and the PNG was saved respond exactly PASS-$Token-$side.
Otherwise report BLOCKED. No source changes, pushes, or other tasks.
"@
            $usedSky = $false
            $prompt | & $cli exec --skip-git-repo-check --ephemeral --sandbox workspace-write --json -o "$work.txt" - |
                ForEach-Object {
                    $event = $_ | ConvertFrom-Json
                    if ($event.type -eq 'item.completed' -and $event.item.type -eq 'mcp_tool_call' -and
                        $event.item.status -eq 'completed' -and $event.item.server -match 'node_repl' -and
                        $event.item.arguments.code -match 'sky\.get_window') { $usedSky = $true }
                }
            if ($LASTEXITCODE -or !$usedSky -or !(Test-Path "$work.png") -or
                (Get-Content -Raw "$work.txt").Trim() -ne "PASS-$Token-$side") { throw 'No proof' }
            if (!$launcher.WaitForExit(15000)) { throw 'Close failed' }
        } finally {
            if (!$launcher.HasExited) { $launcher.Kill() }
        }
    }
    $stage = 'passed'
} catch {
    # Return only the stage. Never copy guest command output or conversations to the host.
} finally {
    @{machine=$env:COMPUTERNAME;token=$Token;state=$stage} | ConvertTo-Json |
        Set-Content -Encoding UTF8 -LiteralPath "$PSScriptRoot\result.json"
}
