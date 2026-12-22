package com.localgamegalaxy.melodiq;

import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Android 17 (API 37) needs a runtime permission to reach devices on the local network
 * (src/lib/localNetwork.ts). Older versions have no such permission and report "granted".
 */
@CapacitorPlugin(
    name = "LocalNetwork",
    permissions = @Permission(alias = LocalNetworkPlugin.ALIAS, strings = "android.permission.ACCESS_LOCAL_NETWORK")
)
public class LocalNetworkPlugin extends Plugin {

    static final String ALIAS = "localNetwork";
    private static final int FIRST_API_WITH_PERMISSION = 37;

    @PluginMethod
    public void status(PluginCall call) {
        resolveState(call);
    }

    @PluginMethod
    public void request(PluginCall call) {
        if (Build.VERSION.SDK_INT < FIRST_API_WITH_PERMISSION || getPermissionState(ALIAS) == PermissionState.GRANTED) {
            resolveState(call);
            return;
        }
        requestPermissionForAlias(ALIAS, call, "permissionResult");
    }

    @PermissionCallback
    private void permissionResult(PluginCall call) {
        resolveState(call);
    }

    private void resolveState(PluginCall call) {
        PermissionState state = Build.VERSION.SDK_INT < FIRST_API_WITH_PERMISSION
            ? PermissionState.GRANTED
            : getPermissionState(ALIAS);
        JSObject result = new JSObject();
        result.put("state", state.toString());
        call.resolve(result);
    }
}
