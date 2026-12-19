param([switch]$LocalOnly,[switch]$CheckEnvironment,[switch]$Diagnose,[switch]$Configure,[switch]$OpenBrowser)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding($false)
$configPath=Join-Path $PSScriptRoot 'runtime_paths.json'
$runtimePaths=if(Test-Path -LiteralPath $configPath){Get-Content -LiteralPath $configPath -Raw -Encoding UTF8 | ConvertFrom-Json}else{$null}
$pythonCandidates=@((Join-Path $PSScriptRoot '.venv\Scripts\python.exe'),$env:RUC_PYTHON,$runtimePaths.python)
$pythonCommand=Get-Command python.exe -ErrorAction SilentlyContinue
if($pythonCommand){$pythonCandidates+= $pythonCommand.Source}
$python=$null
foreach($candidate in ($pythonCandidates | Where-Object {$_} | Select-Object -Unique)){
 try {
  if(-not [System.IO.Path]::IsPathRooted($candidate)){$candidate=Join-Path $PSScriptRoot $candidate}
  if(-not [System.IO.File]::Exists($candidate)){continue}
  & $candidate -c 'import pypdf, pypdfium2, PIL' 2>$null
  if($LASTEXITCODE -eq 0){$python=$candidate;break}
 } catch {continue}
}
if(-not $python){throw '项目运行环境不可用。请双击同目录“修复运行环境.cmd”，完成后再打开智能体。无需重新配置API密钥。'}
$nodeCandidates=@((Join-Path $PSScriptRoot '.runtime\node\node.exe'),$env:RUC_NODE,$runtimePaths.node)
$nodeCommand=Get-Command node.exe -ErrorAction SilentlyContinue
if($nodeCommand){$nodeCandidates+=$nodeCommand.Source}
$node=$null
foreach($candidate in ($nodeCandidates | Where-Object {$_} | Select-Object -Unique)){
 try {if(-not [System.IO.Path]::IsPathRooted($candidate)){$candidate=Join-Path $PSScriptRoot $candidate};if([System.IO.File]::Exists($candidate)){& $candidate --version 2>$null | Out-Null;if($LASTEXITCODE -eq 0){$node=$candidate;break}}} catch {continue}
}
if(-not $node -and -not $LocalOnly){throw '未找到Node.js，DeepSeek规则工具无法运行。请安装Node.js或在runtime_paths.json配置可用路径。'}
if($node){$env:RUC_NODE=$node}
if($CheckEnvironment){Write-Host '环境检查通过：Python及PDF/OCR依赖可用；无需遍历WindowsApps或管理员权限。';Write-Host ('Python: '+$python);Write-Host ('Node: '+$node);return}
. (Join-Path $PSScriptRoot 'credential_store.ps1')
$credentialDirectory=Get-CredentialDirectory
$port=if($env:REIMBURSEMENT_PORT){[int]$env:REIMBURSEMENT_PORT}else{8765}
if($port -lt 1024 -or $port -gt 65535){throw '端口必须在1024至65535之间。'}
$url='http://127.0.0.1:'+$port
if($OpenBrowser -and -not $Configure -and -not $Diagnose){
 $health=$null
 try {$health=Invoke-RestMethod -Uri ($url+'/api/health') -TimeoutSec 2} catch {}
 if($health -and $health.status -eq 'ok' -and $health.deepseek.provider -eq 'DeepSeek官方API'){
  if(-not $health.deepseek.personalKeyRequired -and -not $LocalOnly){throw '当前是未配置对话的本机服务，请先关闭原服务窗口，再双击本启动入口。'}
  Write-Host '本机智能体已运行，正在打开现有页面。'
  Write-Host '对话请在网页“个人API”中配置并解锁；其他功能无需密钥。'
  Start-Process $url
  return
 }
}
if($LocalOnly -or (-not $Configure -and -not $Diagnose)){Remove-Item Env:DEEPSEEK_API_KEY -ErrorAction SilentlyContinue;Write-Host '无需在启动窗口输入密钥；对话请使用网页中的个人API配置。'}
else {
 if($Configure -or -not (Test-Path -LiteralPath (Join-Path $credentialDirectory 'deepseek.credential.json'))){
  Write-Host '首次配置：密钥将由Windows按当前账户加密，保存在本机AppData，不保存明文，不放入项目文件夹。'
  $secret=Read-Host '请输入DeepSeek官方API密钥（隐藏输入）' -AsSecureString
  try {
   $model=Read-Host '模型名称（回车使用deepseek-v4-pro）'
   if(-not $model.Trim()){$model='deepseek-v4-pro'}
   Save-DeepSeekCredential -Directory $credentialDirectory -Secret $secret -Model $model.Trim()
  } finally {$secret.Dispose()}
  Write-Host '加密配置已保存；尚未验证API连接。'
  if($Configure){Write-Host '以后双击“打开报销智能体.cmd”即可。若服务正在运行，更换密钥后需关闭旧服务并重新启动。';return}
 }
 $stored=Read-DeepSeekCredential -Directory $credentialDirectory
 $pointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($stored.secret)
 try {$env:DEEPSEEK_API_KEY=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)}
 finally {[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer);$stored.secret.Dispose()}
 $env:DEEPSEEK_MODEL=if($stored.model){$stored.model}else{'deepseek-v4-pro'}
 Write-Host '已读取本机加密配置，无需重新输入密钥。'
}
try {
 if($Diagnose){
  Write-Host '将发送一条虚构连接测试，可能产生API费用。'
  & $python -X utf8 (Join-Path $PSScriptRoot 'diagnose_deepseek.py')
  return
 }
 Write-Host ('智能体地址：'+$url+'；请保持此窗口打开，关闭窗口将停止服务。')
 if($OpenBrowser){
  $helper=Join-Path $PSScriptRoot 'open_when_ready.py'
  Start-Process -FilePath $python -ArgumentList @('-X','utf8',('"'+$helper+'"'),'--port',"$port") -WindowStyle Hidden
 }
 & $python -X utf8 (Join-Path $PSScriptRoot 'server.py')
 if($LASTEXITCODE -ne 0){throw '服务启动失败，请查看上述提示。'}
} finally {Remove-Item Env:DEEPSEEK_API_KEY -ErrorAction SilentlyContinue}
