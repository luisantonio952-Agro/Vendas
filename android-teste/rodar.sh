adb shell settings put global hide_error_dialogs 1  # avisos do próprio simulador tapavam o app
adb install /tmp/teste.apk
timeout 1200 node android-teste/teste.mjs /tmp/teste.apk 2>&1 | tee saida/teste.txt
# O arquivo final, sem a porta de teste, também precisa abrir.
adb uninstall br.app.vendas.campo; adb install /tmp/final.apk; adb shell am start -W -n br.app.vendas.campo/.MainActivity; sleep 8
adb exec-out screencap -p > saida/20-final.png; adb shell pidof br.app.vendas.campo | sed 's/^/final aberto, processo /' | tee -a saida/teste.txt
adb shell cat /proc/net/unix | grep webview_devtools | tee -a saida/teste.txt || true
