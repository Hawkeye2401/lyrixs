$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::InputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Runtime.WindowsRuntime

# Win32 window tracking for Spotify Frame mode
Add-Type @"
using System;
using System.Runtime.InteropServices;

public static class WinTrack {
    [StructLayout(LayoutKind.Sequential)]
    public struct RECT {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [DllImport("user32.dll")]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    public static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hWnd);
}
"@

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and
    $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Await-WinRT($WinRtTask, $ResultType) {
    if ($null -eq $WinRtTask) { return $null }
    try {
        $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
        $netTask = $asTask.Invoke($null, @($WinRtTask))
        $netTask.Wait(3000) | Out-Null
        if ($netTask.IsCompleted -and -not $netTask.IsFaulted -and -not $netTask.IsCanceled) {
            return $netTask.Result
        }
    } catch {
        return $null
    }
    return $null
}

[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime] | Out-Null
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType=WindowsRuntime] | Out-Null

$manager = Await-WinRT ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])

$lastTrackKey = ''
$cachedThumb = ''
$playerMode = 'auto'
$epoch = [DateTimeOffset]::new(1970, 1, 1, 0, 0, 0, [TimeSpan]::Zero)

# Non-blocking async stdin reader for two-way Spotify media commands
$stdinQueue = [System.Collections.Concurrent.ConcurrentQueue[string]]::new()
$readerRunspace = [runspacefactory]::CreateRunspace()
$readerRunspace.Open()
$readerRunspace.SessionStateProxy.SetVariable('q', $stdinQueue)
$readerPs = [powershell]::Create()
$readerPs.Runspace = $readerRunspace
$readerPs.AddScript({
    while ($true) {
        $line = [Console]::In.ReadLine()
        if ($null -eq $line) { break }
        if ($line.Length -gt 0) { $q.Enqueue($line) }
    }
}) | Out-Null
$readerAsync = $readerPs.BeginInvoke()

function Get-ThumbnailBase64($thumbRef) {
    if ($null -eq $thumbRef) { return '' }
    try {
        $stream = Await-WinRT ($thumbRef.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
        if ($null -eq $stream -or $stream.Size -eq 0) { return '' }
        $size = [uint32]$stream.Size
        $reader = New-Object Windows.Storage.Streams.DataReader($stream.GetInputStreamAt(0))
        $loaded = Await-WinRT ($reader.LoadAsync($size)) ([uint32])
        if ($null -eq $loaded -or $loaded -eq 0) {
            $reader.Dispose()
            $stream.Dispose()
            return ''
        }
        $bytes = New-Object byte[] $loaded
        $reader.ReadBytes($bytes)
        $mime = if ($stream.ContentType) { $stream.ContentType } else { 'image/png' }
        $reader.Dispose()
        $stream.Dispose()
        return "data:$mime;base64," + [Convert]::ToBase64String($bytes)
    } catch {
        return ''
    }
}

function Handle-Command($cmdLine, $session) {
    if ($null -eq $session -or [string]::IsNullOrWhiteSpace($cmdLine)) { return }
    try {
        $parts = $cmdLine.Trim().Split(':')
        $action = $parts[0]
        if ($action -eq 'playPause') {
            Await-WinRT ($session.TryTogglePlayPauseAsync()) ([bool]) | Out-Null
        } elseif ($action -eq 'play') {
            Await-WinRT ($session.TryPlayAsync()) ([bool]) | Out-Null
        } elseif ($action -eq 'pause') {
            Await-WinRT ($session.TryPauseAsync()) ([bool]) | Out-Null
        } elseif ($action -eq 'next') {
            Await-WinRT ($session.TrySkipNextAsync()) ([bool]) | Out-Null
        } elseif ($action -eq 'prev') {
            Await-WinRT ($session.TrySkipPreviousAsync()) ([bool]) | Out-Null
        } elseif ($action -eq 'seek' -and $parts.Length -ge 2) {
            $ms = [double]$parts[1]
            if ($ms -ge 0) {
                $ticks = [long]([Math]::Round($ms) * 10000)
                Await-WinRT ($session.TryChangePlaybackPositionAsync($ticks)) ([bool]) | Out-Null
            }
        } elseif ($action -eq 'mode' -and $parts.Length -ge 2) {
            $script:playerMode = $parts[1]
        }
    } catch {
        # ignore command failure
    }
}

while ($true) {
    try {
        $spotifyProcs = @(Get-Process -Name 'Spotify' -ErrorAction SilentlyContinue)
        $isRunning = $spotifyProcs.Count -gt 0
        $windowTitle = ''
        $windowRect = $null
        $isForeground = $false
        $isMinimized = $false

        if ($isRunning) {
            $mainProc = $spotifyProcs | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero -and $_.MainWindowTitle.Length -gt 0 } | Select-Object -First 1
            if ($mainProc) {
                $hwnd = $mainProc.MainWindowHandle
                $windowTitle = $mainProc.MainWindowTitle
                $isMinimized = [WinTrack]::IsIconic($hwnd)
                $fg = [WinTrack]::GetForegroundWindow()
                $isForeground = ($fg -eq $hwnd)
                if (-not $isMinimized -and [WinTrack]::IsWindowVisible($hwnd)) {
                    $r = New-Object WinTrack+RECT
                    if ([WinTrack]::GetWindowRect($hwnd, [ref]$r)) {
                        $rw = $r.Right - $r.Left
                        $rh = $r.Bottom - $r.Top
                        if ($rw -gt 120 -and $rh -gt 120) {
                            $windowRect = @{
                                x = $r.Left
                                y = $r.Top
                                width = $rw
                                height = $rh
                            }
                        }
                    }
                }
            }
        }

        if ($null -eq $manager) {
            $manager = Await-WinRT ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
        }

        $targetSession = $null
        if ($null -ne $manager) {
            $sessions = $manager.GetSessions()
            # 1. Prefer Spotify session first
            foreach ($s in $sessions) {
                $appId = $s.SourceAppUserModelId
                if ($appId -and $appId.ToLowerInvariant().Contains('spotify')) {
                    $pb = $s.GetPlaybackInfo()
                    if ($playerMode -eq 'spotify' -or ($pb -and $pb.PlaybackStatus.ToString() -eq 'Playing')) {
                        $targetSession = $s
                        break
                    }
                    if ($null -eq $targetSession) { $targetSession = $s }
                }
            }
            # 2. In auto mode, pick ANY playing media session (Apple Music, YouTube Music, Tidal, Chrome, Edge, VLC...)
            if ($playerMode -ne 'spotify' -and ($null -eq $targetSession -or ($targetSession.GetPlaybackInfo() -and $targetSession.GetPlaybackInfo().PlaybackStatus.ToString() -ne 'Playing'))) {
                foreach ($s in $sessions) {
                    $pb = $s.GetPlaybackInfo()
                    if ($pb -and $pb.PlaybackStatus.ToString() -eq 'Playing') {
                        $targetSession = $s
                        break
                    }
                }
                if ($null -eq $targetSession -and $sessions.Count -gt 0) {
                    $targetSession = $manager.GetCurrentSession()
                }
            }
        }

        # Drain queued playback commands
        $cmd = $null
        while ($stdinQueue.TryDequeue([ref]$cmd)) {
            Handle-Command $cmd $targetSession
        }

        if ($null -ne $targetSession) {
            $props = Await-WinRT ($targetSession.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
            $playback = $targetSession.GetPlaybackInfo()
            $timeline = $targetSession.GetTimelineProperties()

            $title = if ($props -and $props.Title) { $props.Title } else { '' }
            $artist = if ($props -and $props.Artist) { $props.Artist } else { '' }
            $album = if ($props -and $props.AlbumTitle) { $props.AlbumTitle } else { '' }
            $status = if ($playback) { $playback.PlaybackStatus.ToString() } else { 'Unknown' }

            $posMs = if ($timeline) { [Math]::Round($timeline.Position.TotalMilliseconds) } else { 0 }
            $durMs = if ($timeline) { [Math]::Round($timeline.EndTime.TotalMilliseconds) } else { 0 }
            $lastUpdatedMs = if ($timeline -and $timeline.LastUpdatedTime) {
                [Math]::Round(($timeline.LastUpdatedTime.ToUniversalTime() - $epoch).TotalMilliseconds)
            } else {
                [Math]::Round(([DateTimeOffset]::UtcNow - $epoch).TotalMilliseconds)
            }
            $nowMs = [Math]::Round(([DateTimeOffset]::UtcNow - $epoch).TotalMilliseconds)

            $trackKey = "$artist|$title|$album"
            if ($trackKey -ne $lastTrackKey) {
                $lastTrackKey = $trackKey
                $cachedThumb = if ($props -and $props.Thumbnail) { Get-ThumbnailBase64 $props.Thumbnail } else { '' }
            }

            $payload = @{
                isRunning = $isRunning
                hasSession = $true
                source = $targetSession.SourceAppUserModelId
                status = $status
                title = $title
                artist = $artist
                album = $album
                positionMs = $posMs
                durationMs = $durMs
                lastUpdatedMs = $lastUpdatedMs
                sampledAtMs = $nowMs
                windowTitle = $windowTitle
                windowRect = $windowRect
                isForeground = $isForeground
                isMinimized = $isMinimized
                thumbnail = $cachedThumb
            } | ConvertTo-Json -Compress -Depth 4

            [Console]::Out.WriteLine("STATE:$payload")
            [Console]::Out.Flush()
        } else {
            $lastTrackKey = ''
            $cachedThumb = ''
            $nowMs = [Math]::Round(([DateTimeOffset]::UtcNow - $epoch).TotalMilliseconds)
            $payload = @{
                isRunning = $isRunning
                hasSession = $false
                source = ''
                status = 'Stopped'
                title = ''
                artist = ''
                album = ''
                positionMs = 0
                durationMs = 0
                lastUpdatedMs = $nowMs
                sampledAtMs = $nowMs
                windowTitle = $windowTitle
                windowRect = $windowRect
                isForeground = $isForeground
                isMinimized = $isMinimized
                thumbnail = ''
            } | ConvertTo-Json -Compress -Depth 4

            [Console]::Out.WriteLine("STATE:$payload")
            [Console]::Out.Flush()
        }
    } catch {
        $errObj = @{
            error = $_.Exception.Message
            isRunning = $false
            hasSession = $false
            status = 'Error'
        } | ConvertTo-Json -Compress
        [Console]::Out.WriteLine("STATE:$errObj")
        [Console]::Out.Flush()
    }

    Start-Sleep -Milliseconds 750
}
