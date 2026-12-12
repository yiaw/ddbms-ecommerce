$ErrorActionPreference='Continue'
$env:PATH='Z:\Docker\DockerDesktop\resources\bin;'+$env:PATH
$docker='Z:\Docker\DockerDesktop\resources\bin\docker.exe'
$outDir='Z:\Muse\benchmark'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$log="$outDir\benchmark.log"
Set-Location 'Z:\Muse\ddbms-ecommerce'
"start=$(Get-Date -Format o)" | Out-File -Encoding utf8 $log
node --version *>> $log
npm --version *>> $log
& $docker version *>> $log
& $docker compose version *>> $log
npx --yes autocannon --version *>> $log

$endpoints=@(
  @{name='customer7';path='/customers/7'},
  @{name='customers';path='/customers'},
  @{name='products';path='/products'}
)

foreach($shardCount in @(1,2,3)){
  $compose="docker-compose.$shardCount.yml"
  "config_start shard=$shardCount time=$(Get-Date -Format o)" | Out-File -Append -Encoding utf8 $log
  & $docker compose -f $compose down --remove-orphans *>> $log
  & $docker compose -f $compose up --build -d *>> $log
  "compose_up_exit shard=$shardCount exit=$LASTEXITCODE" | Out-File -Append -Encoding utf8 $log
  Start-Sleep -Seconds 3
  & $docker compose -f $compose exec -T app npm run seed *>> $log
  "seed_exit shard=$shardCount exit=$LASTEXITCODE" | Out-File -Append -Encoding utf8 $log
  & $docker compose -f $compose ps *>> $log
  curl.exe -sS 'http://localhost:3000/health' *>> $log
  curl.exe -sS 'http://localhost:3000/shards/stats' *>> $log
  foreach($endpoint in $endpoints){
    $url="http://localhost:3000$($endpoint.path)"
    "warmup shard=$shardCount endpoint=$($endpoint.path)" | Out-File -Append -Encoding utf8 $log
    npx --yes autocannon -c 20 -d 5 $url *>> $log
    "warmup_exit shard=$shardCount endpoint=$($endpoint.path) exit=$LASTEXITCODE" | Out-File -Append -Encoding utf8 $log
    for($rep=1;$rep -le 3;$rep++){
      $raw="$outDir\shard$shardCount-$($endpoint.name)-rep$rep.json"
      "benchmark_start shard=$shardCount endpoint=$($endpoint.path) rep=$rep time=$(Get-Date -Format o)" | Out-File -Append -Encoding utf8 $log
      npx --yes autocannon --json -c 20 -d 15 $url | Out-File -Encoding utf8 $raw
      "benchmark_exit shard=$shardCount endpoint=$($endpoint.path) rep=$rep exit=$LASTEXITCODE raw=$raw" | Out-File -Append -Encoding utf8 $log
      Start-Sleep -Seconds 5
    }
  }
  "config_done shard=$shardCount time=$(Get-Date -Format o)" | Out-File -Append -Encoding utf8 $log
}

"restore_3_shard=$(Get-Date -Format o)" | Out-File -Append -Encoding utf8 $log
& $docker compose -f docker-compose.3.yml down --remove-orphans *>> $log
& $docker compose -f docker-compose.3.yml up --build -d *>> $log
Start-Sleep -Seconds 3
& $docker compose -f docker-compose.3.yml exec -T app npm run seed *>> $log
node scripts/smoke.js *>> $log
"restore_smoke_exit=$LASTEXITCODE" | Out-File -Append -Encoding utf8 $log
"done=$(Get-Date -Format o)" | Out-File -Append -Encoding utf8 $log
