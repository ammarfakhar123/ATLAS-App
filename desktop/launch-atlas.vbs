Set WshShell = CreateObject("WScript.Shell")
Set FSO = CreateObject("Scripting.FileSystemObject")

ProjectDir = FSO.GetParentFolderName(FSO.GetParentFolderName(WScript.ScriptFullName))

' Check if localhost:5173 is already running; if not, start Vite silently in background
Dim http
On Error Resume Next
Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")
http.open "GET", "http://localhost:5173", False
http.send
isRunning = (Err.Number = 0 And http.status = 200)
Err.Clear
On Error GoTo 0

If Not isRunning Then
  WshShell.CurrentDirectory = ProjectDir
  WshShell.Run "cmd /c npm run dev", 0, False
  ' Wait up to 8 seconds for server startup
  For i = 1 To 16
    WScript.Sleep 500
    On Error Resume Next
    http.open "GET", "http://localhost:5173", False
    http.send
    If Err.Number = 0 And http.status = 200 Then Exit For
    Err.Clear
    On Error GoTo 0
  Next
End If

' Open ATLAS as a standalone native Desktop App window with its own dedicated persistent login profile
LocalAppData = WshShell.ExpandEnvironmentStrings("%LOCALAPPDATA%")
ProfileDir = LocalAppData & "\ATLAS-Desktop-Profile"

EdgePath1 = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
EdgePath2 = "C:\Program Files\Microsoft\Edge\Application\msedge.exe"
ChromePath1 = "C:\Program Files\Google\Chrome\Application\chrome.exe"
ChromePath2 = "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"

If FSO.FileExists(ChromePath1) Then
  WshShell.Run """" & ChromePath1 & """ --user-data-dir=""" & ProfileDir & """ --app=http://localhost:5173 --window-size=1280,820", 1, False
ElseIf FSO.FileExists(EdgePath1) Then
  WshShell.Run """" & EdgePath1 & """ --user-data-dir=""" & ProfileDir & """ --app=http://localhost:5173 --window-size=1280,820", 1, False
ElseIf FSO.FileExists(EdgePath2) Then
  WshShell.Run """" & EdgePath2 & """ --user-data-dir=""" & ProfileDir & """ --app=http://localhost:5173 --window-size=1280,820", 1, False
ElseIf FSO.FileExists(ChromePath2) Then
  WshShell.Run """" & ChromePath2 & """ --user-data-dir=""" & ProfileDir & """ --app=http://localhost:5173 --window-size=1280,820", 1, False
Else
  WshShell.Run "http://localhost:5173", 1, False
End If
