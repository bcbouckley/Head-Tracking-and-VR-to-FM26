# Serves this folder on http://localhost:8080 (no Python or Node needed).
# Also saves settings.json when the app sends it (PUT), so that all browser profiles share one setup.
# Run:  powershell -ExecutionPolicy Bypass -File serve.ps1
param([int]$Port = 8080)
$root = $PSScriptRoot
$listener = [System.Net.HttpListener]::new()
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Host "Serving $root at http://localhost:$Port/  (Ctrl+C to stop)"
$types = @{ '.html'='text/html'; '.js'='text/javascript'; '.mjs'='text/javascript'; '.css'='text/css'; '.json'='application/json'; '.wasm'='application/wasm'; '.png'='image/png' }
try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath.TrimStart('/'))
    if ($rel -eq '') { $rel = 'index.html' }
    if ($ctx.Request.HttpMethod -eq 'PUT') {
      # Only settings.json can be written.
      if ($rel -eq 'settings.json') {
        $reader = [IO.StreamReader]::new($ctx.Request.InputStream, [Text.Encoding]::UTF8)
        $body = $reader.ReadToEnd(); $reader.Close()
        try { $null = $body | ConvertFrom-Json; [IO.File]::WriteAllText((Join-Path $root 'settings.json'), $body, [Text.UTF8Encoding]::new($false)); $ctx.Response.StatusCode = 204 }
        catch { $ctx.Response.StatusCode = 400 }
      } else { $ctx.Response.StatusCode = 403 }
      $ctx.Response.Close(); continue
    }
    $path = [IO.Path]::GetFullPath((Join-Path $root $rel))
    if ($path.StartsWith($root) -and (Test-Path $path -PathType Leaf)) {
      $bytes = [IO.File]::ReadAllBytes($path)
      $ext = [IO.Path]::GetExtension($path).ToLower()
      $ctx.Response.ContentType = if ($types[$ext]) { $types[$ext] } else { 'application/octet-stream' }
      $ctx.Response.Headers.Add('Cache-Control', 'no-store')
      $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } else { $ctx.Response.StatusCode = 404 }
    $ctx.Response.Close()
  }
} finally { $listener.Stop() }
