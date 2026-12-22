package com.localgamegalaxy.melodiq;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;

/**
 * Keeps the app and its room listener process alive while this device hosts a room, also when the
 * app is in the background. It does nothing itself; {@link RoomListenerPlugin} starts and stops
 * it. Swiping the app away ends it (android:stopWithTask).
 */
public class RoomListenerService extends Service {

    private static final String TAG = "RoomListenerService";
    private static final String CHANNEL = "room";
    private static final int NOTIFICATION_ID = 1144;

    /**
     * startService, not startForegroundService: the latter crashes the app if the service is
     * stopped before it ran. Android refuses the call while the app is in the background; the
     * room then works as long as Android lets the app run.
     */
    static void start(Context context) {
        try {
            context.startService(new Intent(context, RoomListenerService.class));
        } catch (RuntimeException e) {
            Log.w(TAG, "not started", e);
        }
    }

    static void stop(Context context) {
        context.stopService(new Intent(context, RoomListenerService.class));
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIFICATION_ID, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
            } else {
                startForeground(NOTIFICATION_ID, notification());
            }
        } catch (RuntimeException e) {
            // e.g. ForegroundServiceStartNotAllowedException: the app just went to the background
            Log.w(TAG, "not in the foreground", e);
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private Notification notification() {
        Notification.Builder builder;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL,
                getString(R.string.room_channel),
                NotificationManager.IMPORTANCE_LOW
            );
            getSystemService(NotificationManager.class).createNotificationChannel(channel);
            builder = new Notification.Builder(this, CHANNEL);
        } else {
            builder = new Notification.Builder(this).setPriority(Notification.PRIORITY_LOW);
        }
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return builder
            .setSmallIcon(R.drawable.ic_stat_room)
            .setContentTitle(getString(R.string.room_open))
            .setContentText(getString(R.string.room_open_text))
            .setContentIntent(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE))
            .setOngoing(true)
            .build();
    }
}
