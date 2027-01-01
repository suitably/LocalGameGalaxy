package com.localgamegalaxy.melodiq;

import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TvDevicePlugin.class);
        registerPlugin(RoomListenerPlugin.class);
        registerPlugin(LocalNetworkPlugin.class);
        registerPlugin(SongStorePlugin.class);
        registerPlugin(SaveFilePlugin.class);
        CapturedPhotos.deleteAll(getExternalFilesDir(Environment.DIRECTORY_PICTURES));
        super.onCreate(savedInstanceState);
        // Android 15+ enforces edge-to-edge anyway. Older versions stay as they were, so that the
        // StatusBar colour and `overlaysWebView: false` (capacitor.config.ts) are not overridden.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            EdgeToEdge.enable(this);
        }
    }
}
