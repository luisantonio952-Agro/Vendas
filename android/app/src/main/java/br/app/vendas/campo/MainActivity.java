package br.app.vendas.campo;

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.ViewParent;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Em WebView antigo a tela não vai até as bordas: as faixas de cima e de baixo ficam na cor do app.
        for (ViewParent v = getBridge().getWebView().getParent(); v instanceof View; v = v.getParent()) {
            ((View) v).setBackgroundColor(Color.rgb(22, 60, 53));
        }
    }
}
