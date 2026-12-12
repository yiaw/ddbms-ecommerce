$ErrorActionPreference='Continue'
$env:PATH='Z:\Docker\DockerDesktop\resources\bin;'+$env:PATH
$docker='Z:\Docker\DockerDesktop\resources\bin\docker.exe'
$log='Z:\Muse\node-mati.log'
Set-Location 'Z:\Muse\ddbms-ecommerce'
"start=$(Get-Date -Format o)" | Out-File -Encoding utf8 $log

function Req($label,$method,$path,$body=$null){
  $tmp='Z:\Muse\response-body.json'
  $args=@('-sS','-X',$method,"http://localhost:3000$path",'-o',$tmp,'-w','%{http_code}')
  if($null -ne $body){
    $bodyFile='Z:\Muse\request-body.json'
    ($body|ConvertTo-Json -Compress) | Out-File -Encoding ascii $bodyFile
    $args+=@('-H','Content-Type: application/json','--data-binary',"@$bodyFile")
  }
  $status=& curl.exe @args
  $content=if(Test-Path $tmp){ Get-Content $tmp -Raw }else{ '' }
  "$label $status $content" | Out-File -Append -Encoding utf8 $log
  try{ return $content | ConvertFrom-Json }catch{ return $null }
}

Req 'before_health' GET '/health' | Out-Null
Req 'before_customer_shard1' GET '/customers/3' | Out-Null
Req 'before_customer_shard0' GET '/customers/7' | Out-Null
Req 'before_products' GET '/products?limit=3' | Out-Null
Req 'before_revenue' GET '/stats/revenue' | Out-Null

$key="idempotency-$(Get-Date -Format yyyyMMddHHmmss)"
$body=@{customer_id=7;product_id=11;quantity=1;idempotency_key=$key}
$first=Req 'idempotency_first' POST '/checkout' $body
$second=Req 'idempotency_second' POST '/checkout' $body
"idempotency_same_order=$($first.order_id -eq $second.order_id) same_saga=$($first.saga_id -eq $second.saga_id)" | Out-File -Append -Encoding utf8 $log

"stop_shard_1=$(Get-Date -Format o)" | Out-File -Append -Encoding utf8 $log
& $docker compose -f docker-compose.3.yml stop shard-1 *>> $log
"stop_exit=$LASTEXITCODE" | Out-File -Append -Encoding utf8 $log
Start-Sleep -Seconds 2
& $docker compose -f docker-compose.3.yml ps *>> $log

Req 'down_health' GET '/health' | Out-Null
Req 'down_customer_shard1' GET '/customers/3' | Out-Null
Req 'down_customer_shard0' GET '/customers/7' | Out-Null
Req 'down_customers_default' GET '/customers?limit=5' | Out-Null
Req 'down_customers_partial' GET '/customers?limit=5&allow_partial=true' | Out-Null
Req 'down_revenue_default' GET '/stats/revenue' | Out-Null
Req 'down_revenue_partial' GET '/stats/revenue?allow_partial=true' | Out-Null
Req 'down_products' GET '/products?limit=3' | Out-Null
Req 'down_checkout_inventory_shard1' POST '/checkout' @{customer_id=7;product_id=3;quantity=1;idempotency_key="down-inventory-$(Get-Date -Format yyyyMMddHHmmss)"} | Out-Null
Req 'down_checkout_order_shard1' POST '/checkout' @{customer_id=3;product_id=11;quantity=1;idempotency_key="down-order-$(Get-Date -Format yyyyMMddHHmmss)"} | Out-Null

"start_shard_1=$(Get-Date -Format o)" | Out-File -Append -Encoding utf8 $log
& $docker compose -f docker-compose.3.yml start shard-1 *>> $log
"start_exit=$LASTEXITCODE" | Out-File -Append -Encoding utf8 $log
for($i=0;$i -lt 24;$i++){
  Start-Sleep -Seconds 5
  try{
    $h=Invoke-RestMethod -Uri 'http://localhost:3000/health' -TimeoutSec 10
    $up=@($h.shards | Where-Object {$_.status -eq 'up'}).Count
    "recovery_check_$i up=$up" | Out-File -Append -Encoding utf8 $log
    if($up -eq 3){ break }
  }catch{
    "recovery_check_$i error=$($_.Exception.Message)" | Out-File -Append -Encoding utf8 $log
  }
}
& $docker compose -f docker-compose.3.yml ps *>> $log
Req 'after_health' GET '/health' | Out-Null
Req 'after_customer_shard1' GET '/customers/3' | Out-Null
Req 'after_revenue' GET '/stats/revenue' | Out-Null
Req 'after_checkout_inventory_shard1' POST '/checkout' @{customer_id=7;product_id=3;quantity=1;idempotency_key="after-recovery-$(Get-Date -Format yyyyMMddHHmmss)"} | Out-Null
"done=$(Get-Date -Format o)" | Out-File -Append -Encoding utf8 $log
