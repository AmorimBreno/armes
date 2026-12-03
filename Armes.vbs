' Abre o Armes sem janela de terminal. De dois cliques (ou use o atalho criado por Criar-atalho.cmd).
' Se faltar instalar ou compilar algo, mostra uma janela com o progresso e depois abre o app.
Option Explicit
Dim sh, fso, dir, code
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = dir

' 0 = pronto para abrir; qualquer outro valor = precisa instalar/compilar (ou o Node nao existe)
code = sh.Run("cmd /c node scripts\launch.mjs --check", 0, True)
If code <> 0 Then
  ' janela visivel, so desta vez: instala, compila e espera o fim
  code = sh.Run("cmd /c scripts\preparar.cmd", 1, True)
  If code <> 0 Then WScript.Quit 1
End If
sh.Run "cmd /c node scripts\launch.mjs", 0, False
