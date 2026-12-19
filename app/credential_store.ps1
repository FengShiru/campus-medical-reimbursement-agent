function Get-CredentialDirectory {
 return (Join-Path $env:LOCALAPPDATA 'CampusReimbursementAgent')
}
function Save-DeepSeekCredential {
 param([string]$Directory,[Security.SecureString]$Secret,[string]$Model)
 $pointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($Secret)
 try {
  $plain=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer).Trim()
  if(-not $plain -or $plain -match '\s|\*|[^\x21-\x7e]' -or $plain -match '^(?i:Bearer) ' -or $plain.StartsWith('"') -or $plain.StartsWith("'")){throw '密钥格式异常，请输入完整密钥，不含Bearer、引号、星号或换行。'}
  $normalized=ConvertTo-SecureString -String $plain -AsPlainText -Force
  try {$encrypted=ConvertFrom-SecureString -SecureString $normalized} finally {$normalized.Dispose()}
 } finally {[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer);$plain=$null}
 if(-not (Test-Path -LiteralPath $Directory)){New-Item -ItemType Directory -Path $Directory -Force | Out-Null}
 $record=@{version=1;encryptedKey=$encrypted;model=$Model}
 $target=Join-Path $Directory 'deepseek.credential.json'
 $temporary=Join-Path $Directory ('credential-'+[Guid]::NewGuid().ToString('N')+'.tmp')
 try {$record|ConvertTo-Json|Set-Content -LiteralPath $temporary -Encoding UTF8;Move-Item -LiteralPath $temporary -Destination $target -Force}
 finally {if(Test-Path -LiteralPath $temporary){Remove-Item -LiteralPath $temporary}}
}
function Read-DeepSeekCredential {
 param([string]$Directory)
 try {
  $record=Get-Content -LiteralPath (Join-Path $Directory 'deepseek.credential.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  $secret=ConvertTo-SecureString -String $record.encryptedKey -ErrorAction Stop
  return @{secret=$secret;model=$record.model}
 } catch {throw '无法解密本机保存的密钥。请使用同一Windows账户，或运行“配置或更换密钥.cmd”重新配置。'}
}
