package com.otterchat.app;

import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// Consumes Back only while the web app has enabled it (mobile drawer open), so the
// system Back behavior and predictive Back preview are untouched otherwise.
@CapacitorPlugin(name = "DrawerBackButton")
public class DrawerBackButtonPlugin extends Plugin {

    private final OnBackPressedCallback callback = new OnBackPressedCallback(false) {
        @Override
        public void handleOnBackPressed() {
            if (hasListeners("backButton")) {
                notifyListeners("backButton", null);
                return;
            }

            // A WebView reload drops the JS listener without disabling us; fall back to the system.
            setEnabled(false);
            getActivity().getOnBackPressedDispatcher().onBackPressed();
        }
    };

    @Override
    public void load() {
        getActivity().getOnBackPressedDispatcher().addCallback(getActivity(), callback);
    }

    @PluginMethod
    public void setEnabled(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        getActivity().runOnUiThread(() -> {
            callback.setEnabled(enabled);
            call.resolve();
        });
    }
}
