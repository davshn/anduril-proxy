# Turns one of Anduril's source files (tools/anduril-anim/README.md) into the
# pet art the renderer bundles, src/renderer/src/assets/anduril/:
#   a Gemini picture -> <pose>-<theme>.png, the still (150 px tall);
#   a Flow video     -> <loop>-<theme>.webp, the animated loop (128 px tall,
#                       6 fps, 3 s, endless), at the best quality within -TargetKB.
# The flat magenta background is keyed out, the edge made binary and shrunk a
# pixel so no magenta fringe is left, and any audio dropped.
#   powershell -ExecutionPolicy Bypass -File tools/anduril-anim/encode.ps1 -Source <png|mp4> -Name trabajando -Theme claro
param(
  [Parameter(Mandatory)][string]$Source,
  [Parameter(Mandatory)][ValidateSet('base', 'parada', 'trabajando', 'necesita', 'error', 'terminado')][string]$Name,
  [Parameter(Mandatory)][ValidateSet('claro', 'oscuro')][string]$Theme,
  [int]$TargetKB = 38,
  [double]$Seconds = 3,
  [int]$Fps = 6
)
$ErrorActionPreference = 'Stop'
$FFMPEG = (Get-Command ffmpeg -ErrorAction SilentlyContinue).Source
if (-not $FFMPEG) { throw 'ffmpeg not found: winget install Gyan.FFmpeg' }
$FFPROBE = Join-Path (Split-Path $FFMPEG) 'ffprobe.exe'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$dir = Join-Path $root 'src\renderer\src\assets\anduril'
New-Item -ItemType Directory -Force $dir | Out-Null
$isVideo = [IO.Path]::GetExtension($Source) -ieq '.mp4'

$KEY = 'colorkey=0xFF00FF:0.30:0.0'
$EDGE = "erosion,lut=y='if(gt(val\,128)\,255\,0)'"
# Keyed pixels keep their magenta under a zero alpha: scaling premultiplied
# keeps that magenta out of her edge.
function Scale([int]$height) { "premultiply=inplace=1,scale=-2:${height}:flags=lanczos,unpremultiply=inplace=1" }
# A video's chroma bleeds magenta into specks the key misses; she has no
# purple, so any pixel well above green in both red and blue goes.
$PURGE = "geq=r='r(X\,Y)':g='g(X\,Y)':b='b(X\,Y)':a='if(gt(r(X\,Y)\,g(X\,Y)+24)*gt(b(X\,Y)\,g(X\,Y)+24)\,0\,alpha(X\,Y))'"

# Where she is: the union of her bounds over every frame.
$log = cmd /c "`"$FFMPEG`" -hide_banner -i `"$Source`" -an -vf format=rgba,$KEY,alphaextract,bbox=min_val=128 -f null - 2>&1"
$x0 = 1e9; $y0 = 1e9; $x1 = -1; $y1 = -1
foreach ($line in $log) {
  if ($line -match 'x1:(\d+) x2:(\d+) y1:(\d+) y2:(\d+)') {
    $x0 = [Math]::Min($x0, [int]$matches[1]); $x1 = [Math]::Max($x1, [int]$matches[2])
    $y0 = [Math]::Min($y0, [int]$matches[3]); $y1 = [Math]::Max($y1, [int]$matches[4])
  }
}
if ($x1 -lt 0) { throw "no character found in $Source (is the background flat magenta?)" }
$size = (& $FFPROBE -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 $Source) -split ','
$pad = 6
$cx = [Math]::Max(0, $x0 - $pad); $cy = [Math]::Max(0, $y0 - $pad)
$cw = [Math]::Min(2 * [int](($x1 - $cx + $pad + 1) / 2), 2 * [Math]::Floor(([int]$size[0] - $cx) / 2))
$ch = [Math]::Min(2 * [int](($y1 - $cy + $pad + 1) / 2), 2 * [Math]::Floor(([int]$size[1] - $cy) / 2))
$crop = "crop=${cw}:${ch}:${cx}:${cy}"

if (-not $isVideo) {
  $out = Join-Path $dir "$Name-$Theme.png"
  # Keyed at full size, so the shrink is a hair once scaled down.
  $fc = "[0:v]format=rgba,$KEY,$crop,split[c1][c2];[c1]alphaextract,erosion,erosion,erosion,erosion[al];" +
    "[c2][al]alphamerge,$(Scale 150),format=rgba[v]"
  & $FFMPEG -v error -y -i $Source -filter_complex $fc -map '[v]' -frames:v 1 $out
  if ($LASTEXITCODE -ne 0) { throw 'ffmpeg failed' }
  Write-Output ("{0}: {1:N1} KB" -f $out, ((Get-Item $out).Length / 1KB))
  return
}

$out = Join-Path $dir "$Name-$Theme.webp"
$tmp = Join-Path ([IO.Path]::GetTempPath()) "anduril-$PID.webp"
function Encode([int]$quality, [int]$height, [int]$fps) {
  $fc = "[0:v]trim=0:$Seconds,setpts=PTS-STARTPTS,fps=$fps,format=rgba,$KEY,$crop,$(Scale $height),$PURGE,split[c1][c2];" +
    "[c1]alphaextract,$EDGE[al];[c2][al]alphamerge,format=yuva420p[v]"
  & $FFMPEG -v error -y -i $Source -filter_complex $fc -map '[v]' -an -c:v libwebp_anim -lossless 0 -quality $quality -compression_level 6 -loop 0 $tmp
  if ($LASTEXITCODE -ne 0) { throw 'ffmpeg failed' }
  return (Get-Item $tmp).Length
}

# The best quality within the target, then smaller or fewer frames if even the
# lowest quality is too big.
$limit = $TargetKB * 1024
$best = $null
foreach ($try in @(@{ h = 128; f = $Fps }, @{ h = 116; f = $Fps }, @{ h = 116; f = $Fps - 1 })) {
  $lo = 15; $hi = 75
  while ($lo -le $hi) {
    $q = [int](($lo + $hi) / 2)
    $bytes = Encode $q $try.h $try.f
    if ($bytes -le $limit) { $best = @{ q = $q; h = $try.h; f = $try.f; size = $bytes }; Copy-Item $tmp $out -Force; $lo = $q + 1 } else { $hi = $q - 1 }
  }
  if ($best) { break }
}
Remove-Item $tmp -ErrorAction SilentlyContinue
if (-not $best) { throw "no loop within $TargetKB KB: ask Flow for less motion" }
Write-Output ("{0}: quality {1}, {2} px, {3} fps, {4:N1} KB" -f $out, $best.q, $best.h, $best.f, ($best.size / 1KB))
