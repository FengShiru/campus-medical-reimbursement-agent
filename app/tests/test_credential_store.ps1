$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
. (Join-Path $root 'credential_store.ps1')
$testDirectory=Join-Path $PSScriptRoot ('credential-test-'+[Guid]::NewGuid().ToString('N'))
$fake='unit-test-only-not-a-real-api-key'
$secret=ConvertTo-SecureString $fake -AsPlainText -Force
try {
 Save-DeepSeekCredential -Directory $testDirectory -Secret $secret -Model 'deepseek-v4-pro'
 $file=Join-Path $testDirectory 'deepseek.credential.json'
 if((Get-Content -LiteralPath $file -Raw).Contains($fake)){throw 'Plaintext must not be stored.'}
 $loaded=Read-DeepSeekCredential -Directory $testDirectory
 $pointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($loaded.secret)
 try {if([Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) -ne $fake){throw 'Round trip failed.'}}
 finally {[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer);$loaded.secret.Dispose()}
 if($loaded.model -ne 'deepseek-v4-pro'){throw 'Model persistence failed.'}
 $bad=ConvertTo-SecureString 'abc****xyz' -AsPlainText -Force
 try {$rejected=$false;try {Save-DeepSeekCredential -Directory $testDirectory -Secret $bad -Model 'test'}catch{$rejected=$true};if(-not $rejected){throw 'Masked credential accepted.'}}finally{$bad.Dispose()}
 Set-Content -LiteralPath $file -Value '{}' -Encoding UTF8
 $rejected=$false;try {Read-DeepSeekCredential -Directory $testDirectory | Out-Null}catch{$rejected=$true}
 if(-not $rejected){throw 'Corrupt credential accepted.'}
 foreach($name in @('start_deepseek.ps1','credential_store.ps1')){
  $tokens=$null;$errors=$null
  [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $root $name),[ref]$tokens,[ref]$errors)|Out-Null
  if($errors.Count){throw 'PowerShell syntax error.'}
 }
 Write-Host 'PASS: encrypted storage, DPAPI round trip, saved model, masked-key rejection, corrupt-file handling, PowerShell 5.1 syntax.'
} finally {
 $secret.Dispose()
 if((Split-Path -Parent $testDirectory) -ne $PSScriptRoot){throw 'Unexpected test directory.'}
 if(Test-Path -LiteralPath (Join-Path $testDirectory 'deepseek.credential.json')){Remove-Item -LiteralPath (Join-Path $testDirectory 'deepseek.credential.json')}
 if(Test-Path -LiteralPath $testDirectory){Remove-Item -LiteralPath $testDirectory}
}
