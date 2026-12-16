package id.digilunar.booth;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.pdf.PdfDocument;
import android.net.Uri;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import android.print.PrintManager;
import android.print.pdf.PrintedPdfDocument;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.FileOutputStream;
import java.io.IOException;

/**
 * Prints a photo through Android's print framework for any printer, with photobooth defaults:
 * the paper size chosen in Lunarbooth, no margins, colour, and the image filling the page (cropped, rotated to match).
 * Copies are sent as pages so the count chosen in Lunarbooth is respected.
 */
@CapacitorPlugin(name = "LunarPrint")
public class LunarPrintPlugin extends Plugin {

    @PluginMethod
    public void printImage(PluginCall call) {
        String uri = call.getString("uri");
        if (uri == null) { call.reject("uri wajib diisi"); return; }
        int copies = Math.max(1, Math.min(20, call.getInt("copies", 1)));
        String job = call.getString("jobName", "Lunarbooth");
        PrintAttributes.MediaSize media = mediaFor(call.getString("media", "4x6"));

        String path = Uri.parse(uri).getPath();
        Bitmap bitmap = BitmapFactory.decodeFile(path);
        if (bitmap == null) { call.reject("Foto tidak bisa dibaca: " + path); return; }

        getActivity().runOnUiThread(() -> {
            try {
                PrintManager pm = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                PrintAttributes attrs = new PrintAttributes.Builder()
                        .setMediaSize(media)
                        .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                        .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                        .build();
                pm.print(job, new PhotoAdapter(getContext(), bitmap, copies, job), attrs);
                call.resolve();
            } catch (Exception e) {
                call.reject("Gagal membuka layar cetak: " + e.getMessage());
            }
        });
    }

    /** Lunarbooth paper keys → Android media sizes (postcard 100x148 maps to 4x6, the size most drivers list). */
    private static PrintAttributes.MediaSize mediaFor(String key) {
        switch (key == null ? "" : key) {
            case "5x7": return new PrintAttributes.MediaSize("LUNAR_5X7", "5x7 in", 5000, 7000); // mils; Android has no built-in 5x7
            case "a6": return PrintAttributes.MediaSize.ISO_A6;
            case "a5": return PrintAttributes.MediaSize.ISO_A5;
            case "a4": return PrintAttributes.MediaSize.ISO_A4;
            default: return PrintAttributes.MediaSize.NA_INDEX_4X6;
        }
    }

    private static class PhotoAdapter extends PrintDocumentAdapter {
        private final Context context;
        private final Bitmap bitmap;
        private final int copies;
        private final String name;
        private PrintAttributes attributes;

        PhotoAdapter(Context context, Bitmap bitmap, int copies, String name) {
            this.context = context;
            this.bitmap = bitmap;
            this.copies = copies;
            this.name = name;
        }

        @Override
        public void onLayout(PrintAttributes oldAttributes, PrintAttributes newAttributes,
                             CancellationSignal cancel, LayoutResultCallback callback, Bundle extras) {
            if (cancel.isCanceled()) { callback.onLayoutCancelled(); return; }
            attributes = newAttributes;
            PrintDocumentInfo info = new PrintDocumentInfo.Builder(name + ".pdf")
                    .setContentType(PrintDocumentInfo.CONTENT_TYPE_PHOTO)
                    .setPageCount(copies)
                    .build();
            callback.onLayoutFinished(info, !newAttributes.equals(oldAttributes));
        }

        @Override
        public void onWrite(PageRange[] pages, ParcelFileDescriptor destination,
                            CancellationSignal cancel, WriteResultCallback callback) {
            PrintedPdfDocument pdf = new PrintedPdfDocument(context, attributes);
            try {
                for (int i = 0; i < copies; i++) {
                    if (cancel.isCanceled()) { callback.onWriteCancelled(); return; }
                    if (!inRange(pages, i)) continue;
                    PdfDocument.Page page = pdf.startPage(i);
                    drawCover(page.getCanvas(), new RectF(page.getInfo().getContentRect()));
                    pdf.finishPage(page);
                }
                try (FileOutputStream out = new FileOutputStream(destination.getFileDescriptor())) {
                    pdf.writeTo(out);
                }
                callback.onWriteFinished(new PageRange[]{PageRange.ALL_PAGES});
            } catch (IOException e) {
                callback.onWriteFailed(e.getMessage());
            } finally {
                pdf.close();
            }
        }

        /** Fills the page like CSS object-fit: cover, rotating 90° when the photo and page orientations differ. */
        private void drawCover(Canvas canvas, RectF box) {
            float bw = bitmap.getWidth(), bh = bitmap.getHeight();
            boolean rotate = (box.width() > box.height()) != (bw > bh);
            float iw = rotate ? bh : bw, ih = rotate ? bw : bh;
            float scale = Math.max(box.width() / iw, box.height() / ih);
            Matrix m = new Matrix();
            m.postTranslate(-bw / 2f, -bh / 2f);
            if (rotate) m.postRotate(90);
            m.postScale(scale, scale);
            m.postTranslate(box.centerX(), box.centerY());
            canvas.drawBitmap(bitmap, m, new Paint(Paint.FILTER_BITMAP_FLAG | Paint.ANTI_ALIAS_FLAG));
        }

        private static boolean inRange(PageRange[] ranges, int page) {
            for (PageRange r : ranges) {
                if (r.equals(PageRange.ALL_PAGES) || (page >= r.getStart() && page <= r.getEnd())) return true;
            }
            return false;
        }
    }
}
