$ErrorActionPreference='Stop'
$base='http://127.0.0.1:8080'
$ready=$false
foreach ($attempt in 1..30) {
    try {
        $sample=Invoke-RestMethod "$base/topics" -Method Post -ContentType 'application/json' -Body '[{"topic":"limits","correct":true},{"topic":"limits","correct":false}]' -TimeoutSec 4
        if ($sample[0].accuracy -eq 50) { $ready=$true; break }
    } catch {}
    Start-Sleep -Seconds 2
}
if (!$ready) { throw 'Eureka analytics route unavailable' }
Write-Output 'Discovery and analytics OK'
$health=Invoke-RestMethod "$base/api/health" -TimeoutSec 5
if ($health.status -ne 'ok') { throw 'Backend health check failed' }
Write-Output 'API gateway OK'
$targets=Invoke-RestMethod 'http://127.0.0.1:19090/api/v1/targets' -TimeoutSec 5
$targets.data.activeTargets | Select-Object scrapeUrl,health,lastError
$up=@($targets.data.activeTargets | Where-Object { $_.health -eq 'up' })
if ($up.Count -ne 3) {throw 'Expected three active Prometheus targets'}
$board=Invoke-RestMethod 'http://127.0.0.1:13000/api/dashboards/uid/study' -TimeoutSec 5
if ($board.dashboard.panels.Count -ne 4) {throw 'Grafana dashboard missing'}
$metrics=Invoke-RestMethod 'http://127.0.0.1:13000/api/datasources/proxy/uid/study-metrics/api/v1/query?query=sum%28up%29' -TimeoutSec 5
if ($metrics.data.result[0].value[1] -ne '3') {throw 'Grafana data source unavailable'}
Write-Output 'Grafana board and live metrics OK'
