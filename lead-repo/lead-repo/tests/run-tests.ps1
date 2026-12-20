# run-tests.ps1 : sends every lead in test-leads.csv to the production webhook
# and records the HTTP reply. Run:  powershell -ExecutionPolicy Bypass -File .\run-tests.ps1
param(
  [string]$CsvPath = ".\test-leads.csv",
  [string]$Url = "https://only1precy012.app.n8n.cloud/webhook/leads",
  [string]$OutPath = ".\http-results.csv",
  [int]$DelaySeconds = 12
)

$secret = Read-Host "Paste your webhook secret"
if (-not $secret) { Write-Host "No secret entered. Stopping."; exit 1 }

$rows = Import-Csv -Path $CsvPath -Encoding UTF8
$results = @()
$fields = @('event_id', 'source', 'email', 'first_name', 'company_name', 'phone', 'country', 'message')

foreach ($row in $rows) {
  # Blank cells are left out of the request, so "missing field" tests work
  $payload = [ordered]@{}
  foreach ($f in $fields) {
    if ($row.$f) { $payload[$f] = $row.$f }
  }
  $json = $payload | ConvertTo-Json -Compress
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)

  $code = 0
  $body = ''
  try {
    $resp = Invoke-WebRequest -Method Post -Uri $Url -Headers @{ 'X-Webhook-Secret' = $secret } -ContentType 'application/json; charset=utf-8' -Body $bytes -UseBasicParsing
    $code = [int]$resp.StatusCode
    $body = $resp.Content
  } catch {
    if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
    if ($_.ErrorDetails) { $body = $_.ErrorDetails.Message }
  }

  $ok = if ($code -eq [int]$row.expected_http) { 'OK' } else { 'MISMATCH' }
  Write-Host ("{0}  expected {1}  got {2}  {3}" -f $row.test_id, $row.expected_http, $code, $ok)

  $results += [pscustomobject]@{
    test_id       = $row.test_id
    event_id      = $row.event_id
    expected_http = $row.expected_http
    actual_http   = $code
    reply         = $body
    sent_at_utc   = (Get-Date).ToUniversalTime().ToString('s')
  }
  Start-Sleep -Seconds $DelaySeconds
}

$results | Export-Csv -Path $OutPath -NoTypeInformation -Encoding UTF8
Write-Host "Done. HTTP replies saved to $OutPath"
