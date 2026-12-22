package com.localgamegalaxy.melodiq;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TvDevicePlugin.class);
        registerPlugin(RoomListenerPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
