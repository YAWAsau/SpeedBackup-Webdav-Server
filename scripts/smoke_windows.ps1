$ErrorActionPreference = "Stop"
$BaseUrl = if ($env:BASE_URL) { $env:BASE_URL } else { "http://127.0.0.1:8765" }
$Token = $env:SPEEDBACKUP_SERVER_TOKEN
if (-not $Token) { throw "set SPEEDBACKUP_SERVER_TOKEN" }
$Headers = @{ Authorization = "Bearer $Token" }
$Device = "smoke-" + [guid]::NewGuid().ToString("N")
$Profile = "default"

function Hex-Sha256([byte[]]$Bytes) {
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $hash = $sha.ComputeHash($Bytes)
        return (($hash | ForEach-Object { $_.ToString("x2") }) -join "")
    } finally { $sha.Dispose() }
}

Write-Host "[1/9] capabilities + status/auth"
$caps = Invoke-RestMethod "$BaseUrl/api/v1/capabilities"
if ($caps.server -ne "SpeedBackup Server") { throw "unexpected capabilities response" }
$status = Invoke-RestMethod "$BaseUrl/api/v1/status" -Headers $Headers

Write-Host "[2/9] create isolated session"
$body = @{ device_id = $Device; profile_id = $Profile; base_generation = $null } | ConvertTo-Json
$s = Invoke-RestMethod "$BaseUrl/api/v1/sessions" -Method Post -Headers $Headers -ContentType "application/json" -Body $body
$SessionId = $s.session.id

Write-Host "[3/9] upload complete object"
$Payload = [Text.Encoding]::UTF8.GetBytes("SpeedBackup Server smoke payload 0123456789abcdefghijklmnopqrstuvwxyz")
$Size = [long]$Payload.Length
$Hash = Hex-Sha256 $Payload
$url = "$BaseUrl/api/v1/sessions/$SessionId/objects/$Hash"
$r = Invoke-RestMethod $url -Method Put -Headers $Headers -ContentType "application/octet-stream" -Body $Payload
if (-not $r.complete) { throw "object upload did not complete" }
Write-Host "[4/9] inspect object"
if ((Invoke-WebRequest $url -Method Head -Headers $Headers).Headers["Upload-Complete"] -notcontains "1") { throw "object is incomplete" }

Write-Host "[5/9] verify"
$v = Invoke-RestMethod "$BaseUrl/api/v1/sessions/$SessionId/verify" -Method Post -Headers $Headers
if (-not $v.verified) { throw "verify failed" }

Write-Host "[6/9] commit"
$commitObject = @{
    commit_id = "smoke-commit"
    base_generation = $null
    entries = @(@{ path = "smoke/payload.bin"; size = $Size; sha256 = $Hash; kind = "other" })
}
$commitBody = $commitObject | ConvertTo-Json -Depth 8
$c = Invoke-RestMethod "$BaseUrl/api/v1/sessions/$SessionId/commit" -Method Post -Headers $Headers -ContentType "application/json" -Body $commitBody
if (-not $c.committed) { throw "commit failed" }

Write-Host "[7/9] idempotent replay"
$c2 = Invoke-RestMethod "$BaseUrl/api/v1/sessions/$SessionId/commit" -Method Post -Headers $Headers -ContentType "application/json" -Body $commitBody
if (-not $c2.idempotent_replay) { throw "commit replay was not idempotent" }

Write-Host "[8/9] manifest + download hash"
$m = Invoke-RestMethod "$BaseUrl/api/v1/manifests/current?device_id=$Device&profile_id=$Profile" -Headers $Headers
if ($m.entries[0].sha256 -ne $Hash) { throw "manifest hash mismatch" }
$tmp = [IO.Path]::GetTempFileName()
try {
    Invoke-WebRequest "$BaseUrl/api/v1/objects/$Hash" -Headers $Headers -OutFile $tmp | Out-Null
    $downHash = Hex-Sha256 ([IO.File]::ReadAllBytes($tmp))
    if ($downHash -ne $Hash) { throw "download hash mismatch" }
} finally { Remove-Item $tmp -Force -ErrorAction SilentlyContinue }

Write-Host "[9/9] safe cleanup dry-run"
$cleanup = Invoke-RestMethod "$BaseUrl/api/v1/admin/cleanup" -Method Post -Headers $Headers -ContentType "application/json" -Body '{"dry_run":true}'
if (-not $cleanup.dry_run) { throw "cleanup dry-run flag mismatch" }
Write-Host "SMOKE OK device=$Device sha256=$Hash"
