package com.sudhanshu.mathsbj;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.drawable.Drawable;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;

/**
 * Service-context-safe vector icons for the Floating Clock overlay.
 *
 * Every image is backed by a fixed-pixel Drawable and a fixed-size ImageView;
 * no theme attributes, font glyph fallback, or TextView compound-drawable
 * measurement is involved in rendering.
 */
public final class FloatingClockIcons {
    private FloatingClockIcons() {}

    public static ImageView createImageView(Context context, String glyph, int argb, int sizePx) {
        ImageView image = new ImageView(context);
        image.setScaleType(ImageView.ScaleType.FIT_CENTER);
        image.setAdjustViewBounds(false);
        image.setPadding(0, 0, 0, 0);
        image.setFocusable(false);
        image.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        set(image, glyph, argb, sizePx);
        return image;
    }

    public static void set(ImageView image, String glyph, int argb, int sizePx) {
        if (image == null) return;
        int safeSize = Math.max(1, sizePx);
        int opaqueColor = 0xFF000000 | (argb & 0x00FFFFFF);
        image.setScaleType(ImageView.ScaleType.FIT_CENTER);
        image.setAdjustViewBounds(false);
        Drawable current = image.getDrawable();
        if (!(current instanceof VectorIcon)
            || !((VectorIcon) current).matches(glyph, opaqueColor, safeSize)) {
            image.setImageDrawable(new VectorIcon(glyph, opaqueColor, safeSize));
        }
        ViewGroup.LayoutParams params = image.getLayoutParams();
        if (params != null && (params.width != safeSize || params.height != safeSize)) {
            params.width = safeSize;
            params.height = safeSize;
            image.setLayoutParams(params);
        }
    }

    private static final class VectorIcon extends Drawable {
        private final String glyph;
        private final int tint;
        private final int intrinsicSize;
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);

        VectorIcon(String glyph, int tint, int intrinsicSize) {
            this.glyph = glyph == null ? "" : glyph;
            this.tint = tint;
            this.intrinsicSize = intrinsicSize;
            paint.setColor(tint);
            paint.setAlpha(255);
            paint.setStrokeWidth(2.0f);
            paint.setStrokeCap(Paint.Cap.ROUND);
            paint.setStrokeJoin(Paint.Join.ROUND);
            paint.setStyle(Paint.Style.STROKE);
        }

        boolean matches(String candidateGlyph, int candidateTint, int candidateSize) {
            return glyph.equals(candidateGlyph) && tint == candidateTint && intrinsicSize == candidateSize;
        }

        @Override public int getIntrinsicWidth() { return intrinsicSize; }
        @Override public int getIntrinsicHeight() { return intrinsicSize; }

        @Override public void draw(Canvas canvas) {
            Rect bounds = getBounds();
            if (bounds.isEmpty()) return;

            int checkpoint = canvas.save();
            canvas.translate(bounds.left, bounds.top);
            canvas.scale(bounds.width() / 24f, bounds.height() / 24f);
            Path path = new Path();

            switch (glyph) {
                case "◴": // Clock
                    canvas.drawCircle(12f, 12f, 8f, paint);
                    canvas.drawLine(12f, 12f, 12f, 6.5f, paint);
                    canvas.drawLine(12f, 12f, 16.5f, 14.5f, paint);
                    break;
                case "◷": // Stopwatch
                    canvas.drawCircle(12f, 13f, 7.1f, paint);
                    canvas.drawLine(12f, 2.2f, 12f, 5f, paint);
                    canvas.drawLine(9f, 2.2f, 15f, 2.2f, paint);
                    canvas.drawLine(12f, 13f, 12f, 8.6f, paint);
                    canvas.drawLine(12f, 13f, 16f, 15f, paint);
                    break;
                case "⌛": // Hourglass
                    path.moveTo(6f, 3f); path.lineTo(18f, 3f);
                    path.moveTo(6f, 21f); path.lineTo(18f, 21f);
                    path.moveTo(7f, 4f); path.cubicTo(7f, 9f, 10f, 10f, 12f, 12f);
                    path.cubicTo(14f, 10f, 17f, 9f, 17f, 4f);
                    path.moveTo(7f, 20f); path.cubicTo(7f, 15f, 10f, 14f, 12f, 12f);
                    path.cubicTo(14f, 14f, 17f, 15f, 17f, 20f);
                    canvas.drawPath(path, paint);
                    break;
                case "⌂": // Home
                    path.moveTo(3f, 11f); path.lineTo(12f, 3f); path.lineTo(21f, 11f);
                    path.moveTo(5.5f, 9.5f); path.lineTo(5.5f, 21f);
                    path.lineTo(18.5f, 21f); path.lineTo(18.5f, 9.5f);
                    path.moveTo(10f, 21f); path.lineTo(10f, 14f);
                    path.lineTo(14f, 14f); path.lineTo(14f, 21f);
                    canvas.drawPath(path, paint);
                    break;
                case "×": // Close
                    canvas.drawLine(6f, 6f, 18f, 18f, paint);
                    canvas.drawLine(18f, 6f, 6f, 18f, paint);
                    break;
                case "▶": // Play
                    paint.setStyle(Paint.Style.FILL);
                    path.moveTo(7f, 4f); path.lineTo(19f, 12f); path.lineTo(7f, 20f); path.close();
                    canvas.drawPath(path, paint);
                    paint.setStyle(Paint.Style.STROKE);
                    break;
                case "Ⅱ": // Pause
                    paint.setStyle(Paint.Style.FILL);
                    canvas.drawRoundRect(new RectF(6f, 4f, 10f, 20f), 1.2f, 1.2f, paint);
                    canvas.drawRoundRect(new RectF(14f, 4f, 18f, 20f), 1.2f, 1.2f, paint);
                    paint.setStyle(Paint.Style.STROKE);
                    break;
                case "↺":
                case "↻": // Restart / Reset
                    canvas.drawArc(new RectF(4f, 4f, 20f, 20f),
                        "↻".equals(glyph) ? -48f : 48f,
                        "↻".equals(glyph) ? 300f : -300f, false, paint);
                    path.moveTo("↻".equals(glyph) ? 20f : 4f, 4f);
                    path.lineTo("↻".equals(glyph) ? 14f : 4f, 4f);
                    path.lineTo("↻".equals(glyph) ? 15f : 10f, 10f);
                    canvas.drawPath(path, paint);
                    break;
                case "⌖": // Magnet / edge alignment
                    path.moveTo(6f, 4f); path.lineTo(6f, 14f);
                    path.cubicTo(6f, 19f, 9f, 21f, 12f, 21f);
                    path.cubicTo(15f, 21f, 18f, 19f, 18f, 14f);
                    path.lineTo(18f, 4f);
                    path.moveTo(4f, 4f); path.lineTo(8f, 4f);
                    path.moveTo(16f, 4f); path.lineTo(20f, 4f);
                    canvas.drawPath(path, paint);
                    break;
                case "▣": // Locked
                    path.moveTo(6f, 10f); path.lineTo(18f, 10f); path.lineTo(18f, 21f);
                    path.lineTo(6f, 21f); path.close();
                    canvas.drawPath(path, paint);
                    canvas.drawArc(new RectF(8f, 3f, 16f, 14f), 180f, 180f, false, paint);
                    canvas.drawCircle(12f, 15f, 1f, paint);
                    break;
                case "▢": // Unlocked
                    path.moveTo(6f, 10f); path.lineTo(18f, 10f); path.lineTo(18f, 21f);
                    path.lineTo(6f, 21f); path.close();
                    canvas.drawPath(path, paint);
                    path.reset();
                    path.moveTo(8f, 10f); path.lineTo(8f, 7f);
                    path.cubicTo(8f, 1f, 19f, 1f, 16f, 10f);
                    canvas.drawPath(path, paint);
                    break;
                default:
                    canvas.drawCircle(12f, 12f, 8f, paint);
                    break;
            }
            canvas.restoreToCount(checkpoint);
        }

        @Override public void setAlpha(int alpha) {
            paint.setColor(tint);
            paint.setAlpha(Math.max(0, Math.min(255, alpha)));
            invalidateSelf();
        }

        @Override public void setColorFilter(ColorFilter filter) {
            paint.setColorFilter(filter);
            invalidateSelf();
        }

        @Override public int getOpacity() { return PixelFormat.TRANSLUCENT; }
    }
}
