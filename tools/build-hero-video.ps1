# Пересобирает фоновое видео первого экрана из фотографий.
# Нужен ffmpeg в PATH. Запускать из корня проекта:
#   powershell -File tools\build-hero-video.ps1

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$img = Join-Path $root "img"
$video = Join-Path $root "video"
$filter = Join-Path $PSScriptRoot "hero-filter.txt"

if (-not (Test-Path -LiteralPath $filter)) { throw "Не найден файл фильтра: $filter" }
New-Item -ItemType Directory -Force -Path $video | Out-Null

# Порядок кадров важен: фильтр в hero-filter.txt рассчитан ровно на эти пять входов.
$frames = @(
  "toast-red.jpg",
  "pour-red.jpg",
  "bottle-shelf.jpg",
  "vineyard-tasting.jpg",
  "flight-barrel.jpg"
)

$ffArgs = @("-y", "-loglevel", "error", "-stats")
foreach ($f in $frames) {
  $p = Join-Path $img $f
  if (-not (Test-Path -LiteralPath $p)) { throw "Не найден кадр: $p" }
  $ffArgs += @("-loop", "1", "-t", "6", "-i", $p)
}

$out1080 = Join-Path $video "hero.mp4"
$ffArgs += @(
  "-filter_complex_script", $filter,
  "-map", "[out]", "-an",
  "-c:v", "libx264", "-preset", "medium", "-crf", "27",
  "-movflags", "+faststart", "-pix_fmt", "yuv420p",
  $out1080
)

Write-Host "Собираю 1080p..."
& ffmpeg.exe @ffArgs
if ($LASTEXITCODE -ne 0) { throw "ffmpeg не смог собрать hero.mp4" }

Write-Host "Собираю 720p..."
$out720 = Join-Path $video "hero-720.mp4"
& ffmpeg.exe -y -loglevel error -i $out1080 -vf "scale=1280:720" -an `
  -c:v libx264 -preset medium -crf 30 -movflags +faststart -pix_fmt yuv420p $out720
if ($LASTEXITCODE -ne 0) { throw "ffmpeg не смог собрать hero-720.mp4" }

Write-Host "Сохраняю постер..."
$poster = Join-Path $video "hero-poster.jpg"
& ffmpeg.exe -y -loglevel error -ss 1 -i $out1080 -frames:v 1 -q:v 3 $poster
if ($LASTEXITCODE -ne 0) { throw "ffmpeg не смог сохранить постер" }

Write-Host ""
Write-Host "Готово:"
foreach ($f in @($out1080, $out720, $poster)) {
  $size = [math]::Round((Get-Item -LiteralPath $f).Length / 1MB, 2)
  Write-Host ("  {0,-20} {1} МБ" -f (Split-Path -Leaf $f), $size)
}

$dur = & ffprobe.exe -v error -show_entries format=duration -of csv=p=0 $out1080
Write-Host ("  длительность: {0} с" -f [math]::Round([double]$dur, 1))
