package com.pumpledger.app;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import java.io.File;
import java.io.FileNotFoundException;

public class CaptureProvider extends ContentProvider {
  public boolean onCreate() {
    return true;
  }

  public String getType(Uri uri) {
    return "image/jpeg";
  }

  public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
    if (!"/capture/photo.jpg".equals(uri.getPath()))
      throw new FileNotFoundException("Invalid photo path");
    File file = new File(getContext().getCacheDir(), "photo.jpg");
    return ParcelFileDescriptor.open(
        file,
        "r".equals(mode)
            ? ParcelFileDescriptor.MODE_READ_ONLY
            : ParcelFileDescriptor.MODE_READ_WRITE
                | ParcelFileDescriptor.MODE_CREATE
                | ParcelFileDescriptor.MODE_TRUNCATE);
  }

  public Cursor query(Uri u, String[] p, String s, String[] a, String sort) {
    return null;
  }

  public Uri insert(Uri u, ContentValues v) {
    throw new UnsupportedOperationException();
  }

  public int update(Uri u, ContentValues v, String s, String[] a) {
    throw new UnsupportedOperationException();
  }

  public int delete(Uri u, String s, String[] a) {
    return 0;
  }
}
