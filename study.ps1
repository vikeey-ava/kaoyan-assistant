param([string]$Admin, [switch]$Cloud)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$env:Path="$HOME\.bun\bin;$env:Path"
if ($Admin) {
    bun run --cwd packages/server database/admin.ts grant $Admin
    if ($LASTEXITCODE) { throw 'Admin account not found' }
}
if (!(Test-Path './deploy/.env.local')) {
    $secret = [guid]::NewGuid().ToString('N')
    Set-Content -Path './deploy/.env.local' -Value "STUDY_PASSWORD=$secret" -Encoding ascii
}
$secret = (Get-Content './deploy/.env.local' -Raw).Trim().Split('=')[1]
docker compose --env-file deploy/.env.local -f compose.study.yaml up -d --wait mysql
if ($LASTEXITCODE) { throw 'MySQL unavailable' }
$env:STUDY_MYSQL="mysql://study:$secret@127.0.0.1:13306/study"
docker compose --env-file deploy/.env.local -f compose.study.yaml up -d redis
if (!$LASTEXITCODE) { $env:STUDY_REDIS="redis://:$secret@127.0.0.1:16379" }
docker compose --env-file deploy/.env.local -f compose.study.yaml up -d --wait rabbitmq
if (!$LASTEXITCODE) { $env:STUDY_AMQP="amqp://study:$secret@127.0.0.1:15673" }
if ($Cloud) {
    docker compose --env-file deploy/.env.local -f compose.study.yaml up -d search
    if (!$LASTEXITCODE) { $env:STUDY_SEARCH='http://127.0.0.1:19200' }
    $maven = (Get-Command mvn.cmd -ErrorAction SilentlyContinue).Source
    if (!$maven) {
        $maven = (Get-ChildItem "$HOME/.m2/wrapper/dists" -Recurse -Filter mvn.cmd -ErrorAction SilentlyContinue | Select-Object -First 1).FullName
    }
    if (!$maven) { throw 'Install Maven to build the cloud services.' }
    & $maven -B -ntp package
    if ($LASTEXITCODE) { throw 'Cloud build failed' }
    docker compose --env-file deploy/.env.local -f compose.cloud.yaml up -d --force-recreate registry gateway analytics
    if ($LASTEXITCODE) { throw 'Cloud services unavailable' }
    docker compose --env-file deploy/.env.local -f compose.cloud.yaml up -d prometheus grafana
    if ($LASTEXITCODE) { Write-Warning 'Monitoring unavailable' }
    $ready = $false
    foreach ($attempt in 1..60) {
        try {
            $test = Invoke-RestMethod 'http://127.0.0.1:8080/topics' -Method Post -ContentType 'application/json' -Body '[{"topic":"demo","correct":true}]' -TimeoutSec 3
            if ($test[0].accuracy -eq 100) { $ready = $true; break }
        } catch {}
        Start-Sleep -Seconds 2
    }
    if (!$ready) { throw 'Gateway could not discover analytics. Inspect docker compose logs.' }
    $env:STUDY_GATEWAY = 'http://127.0.0.1:8080'
    $env:ANALYTICS_URL = $env:STUDY_GATEWAY
}
bun run dev
