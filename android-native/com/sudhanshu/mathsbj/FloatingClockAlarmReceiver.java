package com.sudhanshu.mathsbj;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import androidx.core.content.ContextCompat;

public final class FloatingClockAlarmReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        if (intent == null || !FloatingClockService.ACTION_COUNTDOWN_FINISHED.equals(intent.getAction())) return;
        Intent service = new Intent(context, FloatingClockService.class)
            .setAction(FloatingClockService.ACTION_COUNTDOWN_FINISHED);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) ContextCompat.startForegroundService(context, service);
            else context.startService(service);
        } catch (RuntimeException error) {
            // If Android denies a background service start, the scheduled notification path is unavailable.
            android.util.Log.w("FloatingClockAlarmReceiver", "Unable to start countdown alert service.", error);
        }
    }
}
