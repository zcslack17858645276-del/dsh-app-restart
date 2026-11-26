' Hidden launcher for restart.ps1.
'
' The host half starts this launcher through wscript.exe. wscript.exe is a GUI
' subsystem process, so it can be spawned with DETACHED_PROCESS from the DSH host
' (a console-less ELECTRON_RUN_AS_NODE process) and the helper it starts keeps
' running after the host itself exits. Spawning powershell.exe directly with
' DETACHED_PROCESS does not work: the process is created but exits immediately
' before it can run a single statement.
'
' Arguments (in order):
'   0  path to restart.ps1
'   1  Electron main process id
'   2  DSH host process id
'   3  application executable path
'   4  application working directory
'   5  helper log path
Option Explicit

Dim args
Set args = WScript.Arguments
If args.Count < 6 Then WScript.Quit 1

Dim commandLine
commandLine = "powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass" _
  & " -File " & Quote(args(0)) _
  & " -ElectronPid " & args(1) _
  & " -HostPid " & args(2) _
  & " -ExePath " & Quote(args(3)) _
  & " -WorkDir " & Quote(args(4)) _
  & " -LogPath " & Quote(args(5))

' 0 = hidden window, False = do not wait for the helper to finish.
CreateObject("WScript.Shell").Run commandLine, 0, False

Function Quote(value)
  Quote = Chr(34) & value & Chr(34)
End Function
