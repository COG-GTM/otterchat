package com.otterchat.app;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    // The web app opts in by defining window.otterchatHandleBackButton; returning true consumes the press.
    private static final String BACK_HANDLER_SCRIPT =
        "typeof window.otterchatHandleBackButton === 'function' && window.otterchatHandleBackButton() === true";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = bridge == null ? null : bridge.getWebView();

                if (webView == null) {
                    fallBack(this);
                    return;
                }

                webView.evaluateJavascript(BACK_HANDLER_SCRIPT, (result) -> {
                    if (!"true".equals(result)) {
                        fallBack(this);
                    }
                });
            }
        });
    }

    private void fallBack(OnBackPressedCallback callback) {
        callback.setEnabled(false);
        getOnBackPressedDispatcher().onBackPressed();
        callback.setEnabled(true);
    }
}
