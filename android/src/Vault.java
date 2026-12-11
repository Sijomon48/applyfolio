package app.applyfolio.tracker;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import javax.crypto.*;
import javax.crypto.spec.*;
import org.json.*;

/** SQLite only sees authenticated ciphertext. The non-exportable Keystore key wraps the data key. */
final class Vault implements AutoCloseable {
    static final int MAX_BYTES = 32 * 1024 * 1024;
    private static final String ALIAS = "applyfolio.wrap.v1";
    private final SQLiteDatabase db;
    private SecretKey dataKey;

    static boolean hasLegacy(Context context) { return context.getDatabasePath("jobs.sqlite").isFile(); }

    Vault(Context context, boolean consent) throws Exception {
        File legacy = context.getDatabasePath("jobs.sqlite");
        if (legacy.exists() && !consent) throw new IllegalStateException("Migration approval required.");
        File dest = context.getDatabasePath("applyfolio-v2.sqlite");
        if (!dest.getParentFile().isDirectory() && !dest.getParentFile().mkdirs()) throw new java.io.IOException();
        boolean established = context.getSharedPreferences("storage",0).getBoolean("initialized",false);
        if(established&&!dest.isFile())throw new IllegalStateException("Established vault is missing");
        db = SQLiteDatabase.openDatabase(dest.getPath(), null, established ? SQLiteDatabase.OPEN_READWRITE : SQLiteDatabase.CREATE_IF_NECESSARY,
            damaged -> { throw new IllegalStateException("Database integrity error."); });
        try {
            db.execSQL("PRAGMA temp_store=MEMORY");
            db.execSQL("PRAGMA synchronous=FULL");
            if (db.getVersion()==0 && !established) initialize(legacy);
            if (db.getVersion()!=2) throw new IllegalStateException("Unsupported database version.");
            try(Cursor c=db.rawQuery("SELECT wrapped FROM state WHERE id=1",null)) {
                if (!c.moveToFirst()) throw new IllegalStateException();
                dataKey = new SecretKeySpec(decrypt(wrappingKey(false), c.getBlob(0), "applyfolio.key.v1"),"AES");
            }
            if (legacy.exists()) {
                // Also handles a process death between the commit and removal of the original.
                JSONObject old = legacySnapshot(legacy);
                JSONObject recovered = read();
                if (!old.toString().equals(recovered.toString())) throw new IllegalStateException("Migration verification failed.");
                if (!SQLiteDatabase.deleteDatabase(legacy)) throw new IllegalStateException("Could not retire old database.");
                context.deleteFile("pending-export");
            }
            if(!established && !context.getSharedPreferences("storage",0).edit().putBoolean("initialized",true).commit())throw new java.io.IOException();
        } catch(Exception e) { db.close(); throw e; }
    }
    private static SecretKey wrappingKey(boolean create) throws Exception {
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore"); ks.load(null);
        if(ks.containsAlias(ALIAS)) return (SecretKey)ks.getKey(ALIAS,null);
        if(!create) throw new GeneralSecurityException("Keystore key unavailable.");
        KeyGenerator gen=KeyGenerator.getInstance("AES","AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256).setRandomizedEncryptionRequired(true).build());
        return gen.generateKey();
    }
    static byte[] encrypt(SecretKey key, byte[] plain,String context) throws Exception {
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE,key);
        cipher.updateAAD(context.getBytes(StandardCharsets.UTF_8));
        byte[] enc=cipher.doFinal(plain), iv=cipher.getIV();
        if(iv.length!=12) throw new GeneralSecurityException();
        byte[] out=Arrays.copyOf(iv,12+enc.length); System.arraycopy(enc,0,out,12,enc.length); return out;
    }
    static byte[] decrypt(SecretKey key,byte[] sealed,String context) throws Exception {
        if(sealed.length<28) throw new GeneralSecurityException();
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,key,new GCMParameterSpec(128,sealed,0,12));
        cipher.updateAAD(context.getBytes(StandardCharsets.UTF_8)); return cipher.doFinal(sealed,12,sealed.length-12);
    }
    private static JSONObject legacySnapshot(File file) throws Exception {
        try(SQLiteDatabase old=SQLiteDatabase.openDatabase(file.getPath(),null,SQLiteDatabase.OPEN_READONLY,
            damaged -> {throw new IllegalStateException("Legacy database integrity error.");});
            Cursor check=old.rawQuery("PRAGMA integrity_check",null);
            Cursor rows=old.rawQuery("SELECT record FROM jobs ORDER BY rowid",null);
            Cursor rev=old.rawQuery("SELECT revision FROM metadata WHERE id=1",null)) {
            if(!check.moveToFirst()||!"ok".equals(check.getString(0))||!rev.moveToFirst()) throw new IllegalStateException();
            JSONArray jobs=new JSONArray(); while(rows.moveToNext()) jobs.put(new JSONObject(rows.getString(0)));
            return snapshot(jobs,rev.getLong(0));
        }
    }
    private void initialize(File legacy) throws Exception {
        JSONObject original=legacy.exists()?legacySnapshot(legacy):snapshot(new JSONArray(),0);
        KeyGenerator gen=KeyGenerator.getInstance("AES"); gen.init(256); dataKey=gen.generateKey();
        db.beginTransaction();
        try {
            db.execSQL("CREATE TABLE state(id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, wrapped BLOB NOT NULL, manifest BLOB)");
            db.execSQL("CREATE TABLE jobs(position INTEGER PRIMARY KEY, record BLOB NOT NULL)");
            db.execSQL("INSERT INTO state VALUES(1,?,?,NULL)",new Object[]{original.getLong("revision"),
                encrypt(wrappingKey(true),dataKey.getEncoded(),"applyfolio.key.v1")});
            replace(original.getJSONArray("applications"),original.getLong("revision"));
            if(!original.toString().equals(read().toString())) throw new GeneralSecurityException();
            db.setVersion(2); db.setTransactionSuccessful();
        } finally {db.endTransaction();}
    }
    private static JSONObject snapshot(JSONArray jobs,long revision) throws JSONException {
        return new JSONObject().put("version",1).put("revision",revision).put("applications",jobs);
    }
    private long revision() {
        try(Cursor c=db.rawQuery("SELECT revision FROM state WHERE id=1",null)){if(!c.moveToFirst())throw new IllegalStateException();return c.getLong(0);}
    }
    synchronized JSONObject read() throws Exception {
        db.beginTransactionNonExclusive();
        try {
        long rev=revision(); JSONArray records=new JSONArray();
        try(Cursor c=db.rawQuery("SELECT position,record FROM jobs ORDER BY position",null)){
            while(c.moveToNext()){
                if(c.getLong(0)!=records.length())throw new GeneralSecurityException();
                byte[] plain=decrypt(dataKey,c.getBlob(1),"record:"+rev+":"+c.getLong(0));
                records.put(new JSONObject(new String(plain,StandardCharsets.UTF_8)));
            }
        }
        try(Cursor c=db.rawQuery("SELECT manifest FROM state WHERE id=1",null)){
            if(!c.moveToFirst())throw new GeneralSecurityException();
            String count=new String(decrypt(dataKey,c.getBlob(0),"manifest:"+rev),StandardCharsets.UTF_8);
            if(!String.valueOf(records.length()).equals(count))throw new GeneralSecurityException();
        }
        JSONObject result=snapshot(records,rev);
        db.setTransactionSuccessful();
        return result;
        } finally {db.endTransaction();}
    }
    synchronized JSONObject write(JSONObject input) throws Exception {
        if(input.getInt("version")!=1) throw new JSONException("Invalid version");
        db.beginTransaction();
        try {
            long rev=revision();
            if(input.getLong("revision")!=rev) throw new IllegalStateException("Stale revision");
            replace(input.getJSONArray("applications"),rev+1);
            db.execSQL("UPDATE state SET revision=? WHERE id=1",new Object[]{rev+1});
            db.setTransactionSuccessful(); return new JSONObject().put("revision",rev+1);
        } finally {db.endTransaction();}
    }
    private void replace(JSONArray records,long rev) throws Exception {
        HashSet<String> ids=new HashSet<>();
        db.execSQL("DELETE FROM jobs");
        for(int i=0;i<records.length();i++){
            JSONObject job=records.getJSONObject(i);
            JobRules.validate(job);
            if(!ids.add(job.getString("id")))throw new JSONException("Duplicate ID");
            byte[] bytes=job.toString().getBytes(StandardCharsets.UTF_8);
            if(bytes.length>1024*1024)throw new JSONException("Record too large");
            db.execSQL("INSERT INTO jobs VALUES(?,?)",new Object[]{i,encrypt(dataKey,bytes,"record:"+rev+":"+i)});
        }
        db.execSQL("UPDATE state SET manifest=? WHERE id=1",new Object[]{
            encrypt(dataKey,String.valueOf(records.length()).getBytes(StandardCharsets.UTF_8),"manifest:"+rev)});
    }
    @Override public synchronized void close(){db.close();dataKey=null;}
}
