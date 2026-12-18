package com.sudhanshu.mathsbj;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Translucent NFC unlock/register activity.
 * Privacy invariant: reads ONLY Tag.getId() bytes and hashes them locally with a random salt.
 * Never reads NDEF payloads, tag technologies, payment applications, or card contents.
 */
public final class StudyModeNfcUnlockActivity extends Activity {
    public static final String EXTRA_MODE = "mode";
    public static final String MODE_UNLOCK = "unlock";
    public static final String MODE_REGISTER = "register";
    public static final String RESULT_ACTION = "action";
    public static final String RESULT_MASKED_TAG = "maskedTagId";

    private static final int READER_FLAGS =
        NfcAdapter.FLAG_READER_NFC_A
            | NfcAdapter.FLAG_READER_NFC_B
            | NfcAdapter.FLAG_READER_NFC_F
            | NfcAdapter.FLAG_READER_NFC_V
            | NfcAdapter.FLAG_READER_NO_PLATFORM_SOUNDS;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private NfcAdapter nfcAdapter;
    private String mode = MODE_UNLOCK;
    private boolean finishedWithSuccess = false;
    private TextView statusTitleView;
    private TextView statusBodyView;
    private TextView primaryButton;
    private TextView secondaryButton;
    private Runnable pendingFinishRunnable;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        String requestedMode = getIntent() == null ? null : getIntent().getStringExtra(EXTRA_MODE);
        mode = MODE_REGISTER.equals(requestedMode) ? MODE_REGISTER : MODE_UNLOCK;
        nfcAdapter = NfcAdapter.getDefaultAdapter(this);
        setContentView(buildContentView());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String requestedMode = intent == null ? null : intent.getStringExtra(EXTRA_MODE);
        mode = MODE_REGISTER.equals(requestedMode) ? MODE_REGISTER : MODE_UNLOCK;
        finishedWithSuccess = false;
        refreshReaderState();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (!finishedWithSuccess) {
            refreshReaderState();
        }
    }

    @Override
    protected void onPause() {
        disableReader();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        disableReader();
        if (pendingFinishRunnable != null) {
            mainHandler.removeCallbacks(pendingFinishRunnable);
            pendingFinishRunnable = null;
        }
        super.onDestroy();
    }

    private void refreshReaderState() {
        disableReader();
        if (nfcAdapter == null) {
            statusTitleView.setText("NFC unavailable");
            statusBodyView.setText("This device does not support NFC. Use Math Challenge to unlock.");
            primaryButton.setText("Solve Math Challenge");
            primaryButton.setVisibility(View.VISIBLE);
            primaryButton.setOnClickListener(v -> openMathChallengeAndFinish());
            return;
        }
        if (!nfcAdapter.isEnabled()) {
            statusTitleView.setText("NFC is turned off");
            statusBodyView.setText("Turn on NFC in Android Settings, or use Math Challenge instead.");
            primaryButton.setText("Open NFC Settings");
            primaryButton.setVisibility(View.VISIBLE);
            primaryButton.setOnClickListener(v -> openNfcSettings());
            return;
        }
        boolean isRegister = MODE_REGISTER.equals(mode);
        boolean anyMode = StudyModeNfcTag.TAG_MODE_ANY.equals(StudyModeManager.getNfcTagMode(this));
        boolean hasSavedTag = StudyModeManager.hasRegisteredNfcTag(this);
        statusTitleView.setText(isRegister ? "Register NFC tag" : "Tap your NFC tag");
        if (isRegister) {
            statusBodyView.setText("Hold any NFC tag or card against the back of your phone. Only its ID is saved as a local hash.");
        } else if (anyMode) {
            statusBodyView.setText("Hold any NFC tag against the back of your phone to unlock temporarily.");
        } else if (!hasSavedTag) {
            statusBodyView.setText("No key saved yet. Your first NFC tap will register this tag as your key and unlock.");
        } else {
            statusBodyView.setText("Hold your registered NFC tag against the back of your phone to unlock.");
        }
        primaryButton.setText("Solve Math Challenge");
        primaryButton.setVisibility(isRegister ? View.GONE : View.VISIBLE);
        primaryButton.setOnClickListener(v -> openMathChallengeAndFinish());
        try {
            nfcAdapter.enableReaderMode(this, this::handleTagDiscovered, READER_FLAGS, null);
        } catch (RuntimeException unavailable) {
            statusTitleView.setText("Unable to start NFC reader");
            statusBodyView.setText("Use Math Challenge to unlock, or check NFC in Settings.");
            primaryButton.setVisibility(View.VISIBLE);
            primaryButton.setOnClickListener(v -> openMathChallengeAndFinish());
        }
    }

    private void disableReader() {
        if (nfcAdapter == null) return;
        try {
            nfcAdapter.disableReaderMode(this);
        } catch (RuntimeException ignored) {}
    }

    private void handleTagDiscovered(Tag tag) {
        if (tag == null || finishedWithSuccess) return;
        // Strictly read ONLY the tag UID bytes.
        byte[] id = tag.getId();
        String uidHex = StudyModeNfcTag.bytesToHex(id);
        mainHandler.post(() -> processTagUid(uidHex));
    }

    private void processTagUid(String uidHex) {
        if (finishedWithSuccess || isFinishing() || isDestroyed()) return;
        if (uidHex == null || uidHex.isEmpty()) {
            statusTitleView.setText("Could not read tag ID");
            statusBodyView.setText("Try holding the tag steady near the NFC sensor.");
            return;
        }
        boolean isRegister = MODE_REGISTER.equals(mode);
        boolean shouldAutoRegisterFirstTag = !isRegister
            && StudyModeNfcTag.TAG_MODE_REGISTERED.equals(StudyModeManager.getNfcTagMode(this))
            && !StudyModeManager.hasRegisteredNfcTag(this);

        if (isRegister || shouldAutoRegisterFirstTag) {
            String masked = StudyModeManager.registerNfcTag(this, uidHex);
            if (StudyModeManager.isUsageLimitLocked(this)) {
                StudyModeManager.grantUsageLimitUnlock(this, "nfc");
            }
            completeSuccess("registered", masked,
                isRegister ? "NFC tag registered" : "Key registered & unlocked",
                "Saved locally as hash " + masked + ".");
            return;
        }

        if (StudyModeManager.matchesNfcTag(this, uidHex)) {
            StudyModeManager.grantUsageLimitUnlock(this, "nfc");
            completeSuccess("unlocked", StudyModeManager.getMaskedNfcTagId(this),
                "Unlocked",
                "Blocked Apps are temporarily unlocked.");
            return;
        }

        statusTitleView.setText("Tag not recognized");
        statusBodyView.setText("This tag does not match your registered key. Try your saved tag.");
    }

    private void completeSuccess(String action, String maskedTagId, String title, String message) {
        finishedWithSuccess = true;
        disableReader();
        statusTitleView.setText(title);
        statusBodyView.setText(message);
        primaryButton.setVisibility(View.GONE);
        secondaryButton.setText("Done");
        Intent data = new Intent();
        data.putExtra(RESULT_ACTION, action);
        if (maskedTagId != null && !maskedTagId.isEmpty()) {
            data.putExtra(RESULT_MASKED_TAG, maskedTagId);
        }
        setResult(RESULT_OK, data);
        pendingFinishRunnable = () -> {
            if (!isFinishing() && !isDestroyed()) finish();
        };
        mainHandler.postDelayed(pendingFinishRunnable, 900L);
    }

    private void openNfcSettings() {
        try {
            Intent settings = new Intent(Settings.ACTION_NFC_SETTINGS);
            settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(settings);
        } catch (RuntimeException unavailable) {
            statusBodyView.setText("Open Android Settings → Connected devices → NFC.");
        }
    }

    private void openMathChallengeAndFinish() {
        Intent cancel = new Intent();
        cancel.putExtra(RESULT_ACTION, "math_challenge");
        setResult(RESULT_CANCELED, cancel);
        try {
            Intent deepLink = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("mathmaster://study-mode?unlock=1"));
            deepLink.setPackage(getPackageName());
            deepLink.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            startActivity(deepLink);
        } catch (RuntimeException ignored) {}
        finish();
    }

    private View buildContentView() {
        SharedPreferences prefs = getSharedPreferences("math_master_study_mode", MODE_PRIVATE);
        boolean light = "light".equals(prefs.getString("popupMode", "dark"));
        String theme = prefs.getString("popupTheme", "arctic-blue");
        int accent = ScreenTimeIslandPainter.accentForTheme(theme);
        int scrim = light ? Color.argb(190, 226, 234, 246) : Color.argb(214, 5, 10, 23);
        int panelFill = light ? Color.rgb(255, 255, 255) : Color.rgb(15, 25, 45);
        int border = light ? Color.rgb(218, 226, 238) : Color.rgb(48, 65, 91);
        int textColor = light ? Color.rgb(24, 35, 55) : Color.rgb(245, 248, 255);
        int secondaryText = light ? Color.rgb(91, 105, 127) : Color.rgb(165, 181, 207);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(scrim);
        root.setOnClickListener(v -> cancelAndFinish());

        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setGravity(Gravity.CENTER_HORIZONTAL);
        panel.setPadding(dp(22), dp(22), dp(22), dp(20));
        panel.setBackground(rounded(panelFill, border, dp(24)));
        panel.setElevation(dp(18));
        panel.setClickable(true);
        FrameLayout.LayoutParams panelParams = new FrameLayout.LayoutParams(
            Math.min(Math.max(dp(260), getResources().getDisplayMetrics().widthPixels - dp(48)), dp(420)),
            FrameLayout.LayoutParams.WRAP_CONTENT
        );
        panelParams.gravity = Gravity.CENTER;
        root.addView(panel, panelParams);

        TextView pill = makeText("NFC KEY", 10, accent, Typeface.BOLD);
        pill.setPadding(dp(10), dp(4), dp(10), dp(4));
        pill.setBackground(rounded(Color.argb(38, Color.red(accent), Color.green(accent), Color.blue(accent)), border, dp(20)));
        panel.addView(pill, new LinearLayout.LayoutParams(-2, -2));

        statusTitleView = makeText("Tap your NFC tag", 20, textColor, Typeface.BOLD);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(-1, -2);
        titleParams.topMargin = dp(14);
        panel.addView(statusTitleView, titleParams);

        statusBodyView = makeText("", 13, secondaryText, Typeface.NORMAL);
        statusBodyView.setLineSpacing(dp(2), 1.0f);
        LinearLayout.LayoutParams bodyParams = new LinearLayout.LayoutParams(-1, -2);
        bodyParams.topMargin = dp(8);
        panel.addView(statusBodyView, bodyParams);

        TextView privacyNote = makeText("Only the tag ID is read locally. No card or payment data is accessed.", 11, secondaryText, Typeface.NORMAL);
        LinearLayout.LayoutParams privacyParams = new LinearLayout.LayoutParams(-1, -2);
        privacyParams.topMargin = dp(12);
        panel.addView(privacyNote, privacyParams);

        primaryButton = makeText("Solve Math Challenge", 13, Color.WHITE, Typeface.BOLD);
        primaryButton.setGravity(Gravity.CENTER);
        primaryButton.setPadding(dp(16), dp(12), dp(16), dp(12));
        primaryButton.setBackground(rounded(accent, 0, dp(14)));
        primaryButton.setClickable(true);
        primaryButton.setFocusable(true);
        LinearLayout.LayoutParams primaryParams = new LinearLayout.LayoutParams(-1, -2);
        primaryParams.topMargin = dp(18);
        panel.addView(primaryButton, primaryParams);

        secondaryButton = makeText("Cancel", 13, textColor, Typeface.BOLD);
        secondaryButton.setGravity(Gravity.CENTER);
        secondaryButton.setPadding(dp(16), dp(11), dp(16), dp(11));
        secondaryButton.setBackground(rounded(Color.TRANSPARENT, border, dp(14)));
        secondaryButton.setClickable(true);
        secondaryButton.setFocusable(true);
        secondaryButton.setOnClickListener(v -> cancelAndFinish());
        LinearLayout.LayoutParams secondaryParams = new LinearLayout.LayoutParams(-1, -2);
        secondaryParams.topMargin = dp(8);
        panel.addView(secondaryButton, secondaryParams);

        return root;
    }

    private void cancelAndFinish() {
        if (!finishedWithSuccess) {
            Intent data = new Intent();
            data.putExtra(RESULT_ACTION, "cancelled");
            setResult(RESULT_CANCELED, data);
        }
        finish();
    }

    private TextView makeText(String text, float sizeSp, int color, int style) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextSize(sizeSp);
        view.setTextColor(color);
        view.setTypeface(Typeface.create("sans-serif", style));
        view.setGravity(Gravity.CENTER);
        return view;
    }

    private GradientDrawable rounded(int fill, int stroke, int radius) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(fill);
        drawable.setCornerRadius(radius);
        if (stroke != 0) drawable.setStroke(dp(1), stroke);
        return drawable;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
